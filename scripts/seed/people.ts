// The fixed, fictional test accounts (README "Test accounts"). Every PIN is 1234.
// Used by `npm run seed:basics` (create what is missing) and `npm run seed` (full reset + history).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { City } from "../../lib/core/config";
import { ApiError } from "../../lib/core/errors";
import { createUser, issueFloat, type Role } from "../../lib/core/users";

export const PIN = "1234";
export const OPENING_FLOAT = 500_000;

export type Person = { wallet_id: string; name: string; role: Role; city: City; basic?: boolean };

export const PEOPLE: Person[] = [
  { wallet_id: "01511000001", name: "Ops Desk", role: "admin", city: "Dhaka" },

  { wallet_id: "01811000001", name: "Hatbazar Point Mirpur", role: "agent", city: "Dhaka" },
  { wallet_id: "01811000002", name: "Hatbazar Point Agrabad", role: "agent", city: "Chattogram" },
  { wallet_id: "01811000003", name: "Hatbazar Point Zindabazar", role: "agent", city: "Sylhet" },
  { wallet_id: "01811000004", name: "Hatbazar Point Sonadanga", role: "agent", city: "Khulna" },
  { wallet_id: "01811000005", name: "Hatbazar Point Shaheb Bazar", role: "agent", city: "Rajshahi" },

  { wallet_id: "01911000001", name: "Tong Cha Corner", role: "merchant", city: "Dhaka" },
  { wallet_id: "01911000002", name: "Pahartoli Fruit Stall", role: "merchant", city: "Chattogram" },
  { wallet_id: "01911000003", name: "Bandar Bazar Pharmacy", role: "merchant", city: "Sylhet" },
  { wallet_id: "01911000004", name: "Boi Bari Book Corner", role: "merchant", city: "Khulna" },

  { wallet_id: "01611000001", name: "Tangail Taant Ghar", role: "seller", city: "Dhaka" },
  { wallet_id: "01611000002", name: "Rangpur Shotoronji House", role: "seller", city: "Rangpur" },
  { wallet_id: "01611000003", name: "Rajshahi Aam Bagan", role: "seller", city: "Rajshahi" },
  { wallet_id: "01611000004", name: "Khulna Golpata Crafts", role: "seller", city: "Khulna" },

  { wallet_id: "01711000001", name: "Farzana Akter", role: "customer", city: "Dhaka" },
  { wallet_id: "01711000002", name: "Tanvir Hasan", role: "customer", city: "Chattogram" },
  { wallet_id: "01711000003", name: "Nusrat Jahan", role: "customer", city: "Sylhet" },
  { wallet_id: "01711000004", name: "Imran Hossain", role: "customer", city: "Khulna", basic: true },
  { wallet_id: "01711000005", name: "Sadia Islam", role: "customer", city: "Dhaka" },
  { wallet_id: "01711000006", name: "Arif Rahman", role: "customer", city: "Sylhet" },
  { wallet_id: "01711000007", name: "Rakib Chowdhury", role: "customer", city: "Dhaka" },
  { wallet_id: "01711000008", name: "Mitu Begum", role: "customer", city: "Chattogram" },
  { wallet_id: "01711000009", name: "Tahsin Ahmed", role: "customer", city: "Rajshahi" },
  { wallet_id: "01711000010", name: "Lamia Haque", role: "customer", city: "Chattogram" },
  { wallet_id: "01711000011", name: "Shakil Ahmed", role: "customer", city: "Dhaka" },
  { wallet_id: "01711000012", name: "Ruma Khatun", role: "customer", city: "Rangpur" },
];

/** An invented 13-digit NID. Ends in 00 for the basic tier; never ends in 13 (the sanction rule). */
export function inventedNid(p: Person): string {
  let nid = "1990" + p.wallet_id.slice(2); // 4 + 9 = 13 digits
  if (p.basic) nid = nid.slice(0, -2) + "00";
  else if (nid.endsWith("13") || nid.endsWith("00")) nid = nid.slice(0, -2) + "47";
  return nid;
}

/**
 * Creates every person that does not exist yet and gives each agent its opening float once.
 * `floatAt` (seed only) records the float on that date. Returns counts for the log.
 */
export async function seedPeople(client: SupabaseClient, log: (s: string) => void, floatAt?: string) {
  let created = 0;
  let skipped = 0;
  for (const p of PEOPLE) {
    try {
      await createUser(client, { wallet_id: p.wallet_id, name: p.name, role: p.role, city: p.city, nid: inventedNid(p), pin: PIN }, "seed");
      created++;
      log(`  created  ${p.role.padEnd(8)} ${p.wallet_id}  ${p.name}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "wallet_taken") {
        skipped++;
        continue;
      }
      throw err;
    }
  }

  let floats = 0;
  for (const p of PEOPLE.filter((x) => x.role === "agent")) {
    const { data: agent, error } = await client.from("users").select("id").eq("wallet_id", p.wallet_id).single();
    if (error) throw new Error(error.message);
    const { count } = await client
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("txn_type", "float_issue")
      .eq("to_user", agent.id);
    if ((count ?? 0) > 0) continue;
    const r = await issueFloat(client, p.wallet_id, OPENING_FLOAT, "seed", floatAt);
    floats++;
    log(`  float    Tk ${OPENING_FLOAT.toLocaleString("en-IN")} to ${p.wallet_id}  (txn ${r.txn_id})`);
  }
  return { created, skipped, floats };
}
