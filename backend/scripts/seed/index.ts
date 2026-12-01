// npm run seed -- --reset
//
// WIPES all test data in the database from .env.local and rebuilds it:
//   1. the fixed test accounts (backend/scripts/seed/people.ts) and each agent's opening float,
//   2. 21 days of history ending yesterday, replayed in time order through wallet_payment() and
//      settle_merchant() (the same database functions the API uses), so the real rules decide every row:
//      Group 1 payments (backend/scripts/seed/wallet.ts), Group 2 settlements (backend/scripts/seed/merchant.ts),
//      Group 3 Store orders (backend/scripts/seed/store.ts), Group 4 Bazar orders (backend/scripts/seed/bazar.ts),
//   3. the ops desk reviewing some holds (release / reject).
// A fixed random seed makes every reset produce the same rows ("comes back exactly as before").
// Core team only on the shared project. Without --reset it only explains what it would do.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { feeFor, type PaymentType } from "../../lib/wallet/fees";
import { entriesFor, txnFields, type Party } from "../../lib/wallet/postings";
import { WALLET_LIMITS } from "../../lib/wallet/rules";
import { settleAllShops, settleMerchant } from "../../lib/merchant/settlement";
import { bazarEvents } from "./bazar";
import { seedCatalogue } from "./catalogue";
import { merchantEvents } from "./merchant";
import { PEOPLE, seedPeople } from "./people";
import { ensureSuperAdmin, superAdminConfig } from "../../lib/core/super-admin";
import { storeEvents } from "./store";
import { walletEvents } from "./wallet";

export type SeedEvent = { at: Date; label: string; run: () => Promise<unknown> };

export type SeedContext = {
  days: number;
  rnd: () => number;
  pick: <T>(a: T[]) => T;
  between: (lo: number, hi: number, step?: number) => number;
  chance: (p: number) => boolean;
  /** Bangladesh time on history day `day` (0 = the oldest day). */
  at: (day: number, hour: number, minute?: number) => Date;
  city: (walletId: string) => string;
  pay: (type: PaymentType, from: string, to: string, amount: number, when: Date, device?: string) => Promise<unknown>;
  device: (walletId: string, device: string, firstSeen: Date) => Promise<unknown>;
  /** Settle one shop in full (its own "Settle now"), or every shop (null: the evening job). */
  settle: (merchantWallet: string | null, when: Date) => Promise<unknown>;
  /** Groups 3 + 4 (backend/scripts/seed/orders.ts): the database client, ids, catalogue, a counter. */
  client: SupabaseClient;
  userId: (walletId: string) => string;
  address: (walletId: string) => string;
  products: { id: number; store: "shop" | "market"; name: string; seller: string | null; price: number }[];
  count: (key: string) => void;
};

const DAYS = 21;
const CONFIRM = "reset hatbazar test data";

// ---------- deterministic randomness ----------
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261129);
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const between = (lo: number, hi: number, step = 1) => lo + step * Math.floor(rnd() * (Math.floor((hi - lo) / step) + 1));
const chance = (p: number) => rnd() < p;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const idRnd = mulberry32(5_102_026);
const nextId = () => Array.from({ length: 8 }, () => ALPHA[Math.floor(idRnd() * ALPHA.length)]).join("");

// ---------- dates: 21 Bangladesh days ending yesterday ----------
const todayDhaka = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
const [Y, M, D] = todayDhaka.split("-").map(Number);
const dayStartUtc = (day: number) => Date.UTC(Y, M - 1, D - DAYS + day) - 6 * 3600_000;
const at = (day: number, hour: number, minute = 0) => new Date(dayStartUtc(day) + (hour * 60 + minute) * 60_000);

async function main() {
  process.loadEnvFile(".env.local");
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");

  if (!process.argv.includes("--reset")) {
    console.log(`This WIPES every user, transaction, ledger line and audit line in ${new URL(url).host}`);
    console.log("and rebuilds the test data with 21 days of history. Run it as:  npm run seed -- --reset");
    return;
  }

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const started = Date.now();
  console.log(`Resetting test data in ${new URL(url).host} …`);
  const { error: resetErr } = await client.rpc("seed_reset", { p_confirm: CONFIRM });
  if (resetErr) throw new Error(resetErr.message);

  // 1. People, devices and opening float (the day before the history starts).
  await seedPeople(client, () => {}, at(-1, 9).toISOString());
  // The super admin is not a test person: it comes back from .env.local (SUPERADMIN_*) if set.
  const superAdmin = superAdminConfig(process.env);
  if (superAdmin) {
    await ensureSuperAdmin(client, superAdmin);
    console.log("  super admin restored from .env.local");
  }
  const products = await seedCatalogue(client);
  // Seed only: the warehouse and the sellers start with enough stock for 21 days of orders. The gur
  // ("only 3 left") and the mosquito net (sold out) stay as they are, for Postman folder 8.
  const { data: catalogue, error: cerr } = await client
    .from("products")
    .select("id, store, name, price, stock, seller:users!products_seller_id_fkey(wallet_id)")
    .order("id")
    .returns<{ id: number; store: "shop" | "market"; name: string; price: number; stock: number; seller: { wallet_id: string } | null }[]>();
  if (cerr) throw new Error(cerr.message);
  for (const c of catalogue.filter((c) => !["Khejur gur", "Mosquito net, double bed"].includes(c.name))) {
    const { error } = await client.from("products").update({ stock: c.stock + 300 }).eq("id", c.id);
    if (error) throw new Error(error.message);
  }
  const { data: users, error: uerr } = await client.from("users").select("id, wallet_id, role, city, name");
  if (uerr) throw new Error(uerr.message);
  const byWallet = new Map<string, Party>(users.map((u) => [u.wallet_id, u as Party]));
  const deviceOf = (w: string) => `seed-${w}`;
  const { error: derr } = await client
    .from("devices")
    .insert(users.map((u) => ({ user_id: u.id, device: deviceOf(u.wallet_id), first_seen: at(-1, 8).toISOString() })));
  if (derr) throw new Error(derr.message);

  // 2. The history.
  const outcomes: Record<string, number> = {};
  const AREAS: Record<string, string> = {
    Dhaka: "House 12, Road 3, Mirpur 10, Dhaka",
    Chattogram: "Agrabad C/A, Road 4, Chattogram",
    Sylhet: "Zindabazar Point, Sylhet 3100",
    Khulna: "Sonadanga R/A, Khulna",
    Rajshahi: "Shaheb Bazar, Rajshahi",
    Rangpur: "Station Road, Rangpur",
  };
  const ctx: SeedContext = {
    days: DAYS,
    rnd,
    pick,
    between,
    chance,
    at,
    city: (w) => byWallet.get(w)?.city ?? "Dhaka",
    device: async (w, device, firstSeen) => {
      const { error } = await client
        .from("devices")
        .insert({ user_id: byWallet.get(w)!.id, device, first_seen: firstSeen.toISOString() });
      if (error) throw new Error(error.message);
    },
    pay: async (type, fromW, toW, amount, when, device) => {
      const from = byWallet.get(fromW)!;
      const to = byWallet.get(toW)!;
      const fee = feeFor(type, amount);
      const fields = txnFields(type, from, to, chance(0.6) ? "app" : "web");
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data, error } = await client.rpc("wallet_payment", {
          p_txn: {
            id: nextId(),
            ...fields,
            txn_type: type,
            from_user: from.id,
            to_user: to.id,
            amount,
            fee,
            device: device ?? deviceOf(fromW),
            provider_ref: "HPSEED" + nextId(),
            created_at: when.toISOString(),
          },
          p_entries: entriesFor(type, from, to, amount, fee).filter((e) => e.debit + e.credit > 0),
          p_attempt: { actor: fromW, action: `${type}_attempt`, detail: `Tk ${amount} + fee Tk ${fee} to ${toW} via ${fields.channel}` },
          p_limits: WALLET_LIMITS,
        });
        if (error) {
          if (error.code === "23505") continue; // id taken: next one
          throw new Error(`${type} ${fromW}->${toW} Tk ${amount}: ${error.message}`);
        }
        const key = `${type} ${data.status}${data.rule ? ` (${data.rule})` : ""}`;
        outcomes[key] = (outcomes[key] ?? 0) + 1;
        return data;
      }
      throw new Error("no free transaction id");
    },
    settle: async (merchantWallet, when) => {
      const createdAt = when.toISOString();
      if (merchantWallet === null) {
        const r = await settleAllShops(client, "system", createdAt);
        outcomes["settlement success (evening job)"] = (outcomes["settlement success (evening job)"] ?? 0) + r.shops;
        return r;
      }
      const r = await settleMerchant(client, merchantWallet, { amount: null, actor: merchantWallet, channel: chance(0.5) ? "app" : "web", createdAt });
      const key = r.status === "success" ? "settlement success (settle now)" : "settlement refused (nothing to settle)";
      outcomes[key] = (outcomes[key] ?? 0) + 1;
      return r;
    },
    client,
    userId: (w) => {
      const u = byWallet.get(w);
      if (!u) throw new Error(`no seed user ${w}`);
      return u.id;
    },
    address: (w) => AREAS[byWallet.get(w)?.city ?? "Dhaka"] ?? AREAS.Dhaka,
    products: catalogue.map((c) => ({ id: c.id, store: c.store, name: c.name, seller: c.seller?.wallet_id ?? null, price: c.price })),
    count: (key) => {
      outcomes[key] = (outcomes[key] ?? 0) + 1;
    },
  };

  const events = [...walletEvents(ctx), ...merchantEvents(ctx), ...storeEvents(ctx), ...bazarEvents(ctx)]
    .filter((e) => e.at.getTime() < Date.now() - 60_000)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.label.localeCompare(b.label));
  let done = 0;
  for (const e of events) {
    await e.run();
    if (++done % 50 === 0) console.log(`  … ${done}/${events.length} events`);
  }

  // 3. The ops desk reviews some wallet holds (oldest first): release two, reject one, leave the rest.
  //    (Shop holds are decided inside their own scenarios, store.ts and bazar.ts.)
  const { data: holds, error: herr } = await client
    .from("transactions")
    .select("id, rule_name")
    .eq("status", "held")
    .is("order_id", null)
    .order("created_at");
  if (herr) throw new Error(herr.message);
  const decisions: string[] = [];
  for (const [i, h] of holds.slice(0, 3).entries()) {
    const { error } =
      i < 2
        ? await client.rpc("release_hold", { p_txn_id: h.id, p_actor: "01511000001" })
        : await client.rpc("reject_hold", { p_txn_id: h.id, p_actor: "01511000001", p_note: "seed: looks like a stolen phone" });
    decisions.push(`${i < 2 ? "released" : "rejected"} ${h.id} (${h.rule_name})${error ? ` FAILED: ${error.message}` : ""}`);
  }

  // Summary.
  const { count } = await client.from("transactions").select("id", { count: "exact", head: true }).neq("txn_type", "float_issue");
  const { data: totals } = await client.rpc("ledger_totals").single<{ total_debit: number; total_credit: number }>();
  console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)} s. ${PEOPLE.length} people, ${products} products, ${events.length} events → ${count} exportable transactions.`);
  for (const [k, n] of Object.entries(outcomes).sort()) console.log(`  ${k.padEnd(42)} ${n}`);
  for (const d of decisions) console.log(`  ops desk ${d}`);
  console.log(
    `Ledger: debits ${totals?.total_debit} = credits ${totals?.total_credit} (${totals?.total_debit === totals?.total_credit ? "balanced" : "NOT BALANCED"}).`,
  );
  console.log("Next: npm run export (writes backend/exports/transactions.csv and the data dictionary).");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
