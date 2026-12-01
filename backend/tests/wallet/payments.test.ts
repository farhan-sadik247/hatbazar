import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { entryError } from "@/backend/lib/core/ledger-rules";
import { feeFor, quote } from "@/backend/lib/wallet/fees";
import { channelFor, displayName, entriesFor, parseCounterparty, txnFields, type Party } from "@/backend/lib/wallet/postings";
import { freshDb } from "../helpers/pg";

const customer: Party = { id: "c1", wallet_id: "01711000001", role: "customer", city: "Dhaka", name: "Farzana" };
const friend: Party = { id: "c2", wallet_id: "01711000002", role: "customer", city: "Chattogram", name: "Tanvir" };
const agent: Party = { id: "a1", wallet_id: "01811000001", role: "agent", city: "Dhaka", name: "Mirpur" };
const shop: Party = { id: "m1", wallet_id: "01911000001", role: "merchant", city: "Dhaka", name: "Tong Cha" };

describe("fees (proposed values, decision D1)", () => {
  it("send is Tk 5 flat", () => {
    expect(quote("send", 500)).toEqual({ amount: 500, fee: 5, total: 505 });
  });

  it("cash-out is 1% with a Tk 10 minimum", () => {
    expect(feeFor("cash_out", 500)).toBe(10); // 1% = 5, minimum 10
    expect(feeFor("cash_out", 2000)).toBe(20);
    expect(feeFor("cash_out", 1050)).toBe(11); // 10.5 rounds to 11
  });

  it("paying a shop and cash-in are free", () => {
    expect(feeFor("merchant_pay", 120)).toBe(0);
    expect(feeFor("cash_in", 2000)).toBe(0);
  });
});

describe("postings: debits equal credits for every payment type", () => {
  it("send Tk 500: sender -505, receiver +500, fee +5", () => {
    const e = entriesFor("send", customer, friend, 500, 5);
    expect(e).toEqual([
      { account: "W-01711000001", debit: 505, credit: 0 },
      { account: "W-01711000002", debit: 0, credit: 500 },
      { account: "SYS-FEE", debit: 0, credit: 5 },
    ]);
    expect(entryError(e)).toBeNull();
  });

  it("cash-out Tk 1000 at an agent: customer -1010, agent float +1000, fee +10", () => {
    const e = entriesFor("cash_out", customer, agent, 1000, 10);
    expect(e.map((x) => [x.account, x.debit, x.credit])).toEqual([
      ["W-01711000001", 1010, 0],
      ["A-01811000001", 0, 1000],
      ["SYS-FEE", 0, 10],
    ]);
    expect(entryError(e)).toBeNull();
  });

  it("pay a shop: customer -120, shop's unsettled takings +120", () => {
    const e = entriesFor("merchant_pay", customer, shop, 120, 0);
    expect(e.map((x) => [x.account, x.debit, x.credit])).toEqual([
      ["W-01711000001", 120, 0],
      ["MU-01911000001", 0, 120],
    ]);
  });

  it("cash-in Tk 2000 by an agent: agent float -2000, customer +2000", () => {
    const e = entriesFor("cash_in", agent, customer, 2000, 0);
    expect(e.map((x) => [x.account, x.debit, x.credit])).toEqual([
      ["A-01811000001", 2000, 0],
      ["W-01711000001", 0, 2000],
    ]);
  });
});

describe("transaction fields for the export", () => {
  it("channels: send keeps app/web, shop payments are qr, agent visits are agent", () => {
    expect(channelFor("send", "app")).toBe("app");
    expect(channelFor("send", "web")).toBe("web");
    expect(channelFor("merchant_pay", "app")).toBe("qr");
    expect(channelFor("cash_out", "app")).toBe("agent");
    expect(channelFor("cash_in", "web")).toBe("agent");
  });

  it("shop payments belong to the merchant product line and carry the shop code", () => {
    expect(txnFields("merchant_pay", customer, shop, "web")).toMatchObject({
      product_line: "merchant",
      merchant_code: "M-01911000001",
      city: "Dhaka",
    });
  });

  it("cash-in is filed under the customer's city, not the agent's", () => {
    expect(txnFields("cash_in", agent, friend, "web").city).toBe("Chattogram");
  });
});

describe("names shown on a quote", () => {
  it("masks a person's surname, so quotes cannot build a directory", () => {
    expect(displayName("Tanvir Hasan", "customer")).toBe("Tanvir H.");
    expect(displayName("Md. Farhan Sadik", "customer")).toBe("Md. S.");
    expect(displayName("Rokeya", "customer")).toBe("Rokeya");
  });

  it("keeps shop and agent trading names in full (they are on the sign)", () => {
    expect(displayName("Tong Cha Corner", "merchant")).toBe("Tong Cha Corner");
    expect(displayName("Hatbazar Point Mirpur", "agent")).toBe("Hatbazar Point Mirpur");
  });
});

describe("counterparty ids", () => {
  it("accepts plain wallet ids and M-/A- codes", () => {
    expect(parseCounterparty("01711000002")).toBe("01711000002");
    expect(parseCounterparty("m-01911000001")).toBe("01911000001");
    expect(parseCounterparty(" A-01811000001 ")).toBe("01811000001");
  });

  it("refuses anything else", () => {
    expect(parseCounterparty("12345")).toBeNull();
    expect(parseCounterparty("X-01711000002")).toBeNull();
  });
});

describe("claim_quote (database)", () => {
  let pg: PGlite;
  let userId: string;
  let otherId: string;

  beforeAll(async () => {
    pg = await freshDb();
    const reg = async (w: string) =>
      (
        await pg.query<{ id: string }>(
          `select public.register_user($1, 'Test Person', 'customer', 'Dhaka', 'full', null, true,
                                       'salt', 'hash', repeat('a', 64), 'match') as id`,
          [w],
        )
      ).rows[0].id;
    userId = await reg("01711000001");
    otherId = await reg("01711000002");
  });

  const newQuote = async (expiresIn = "5 minutes") =>
    (
      await pg.query<{ id: string }>(
        `insert into public.payment_quotes (user_id, type, counterparty_id, amount, fee, total, channel, expires_at)
         values ($1, 'send', $2, 500, 5, 505, 'web', now() + $3::interval) returning id`,
        [userId, otherId, expiresIn],
      )
    ).rows[0].id;

  const claim = async (quoteId: string, user = userId) =>
    (await pg.query("select * from public.claim_quote($1, $2)", [quoteId, user])).rows;

  it("can be used once only", async () => {
    const id = await newQuote();
    expect(await claim(id)).toHaveLength(1);
    expect(await claim(id)).toHaveLength(0);
  });

  it("cannot be used by someone else", async () => {
    const id = await newQuote();
    expect(await claim(id, otherId)).toHaveLength(0);
    expect(await claim(id)).toHaveLength(1);
  });

  it("cannot be used after it expires", async () => {
    const id = await newQuote("-1 second");
    expect(await claim(id)).toHaveLength(0);
  });

  it("lookup_gate counts every lookup, so unknown ids cannot be stepped through", async () => {
    const gate = async () =>
      (await pg.query<{ ok: boolean }>("select public.lookup_gate($1, 10, 3) as ok", [userId])).rows[0].ok;
    // Each call is one lookup attempt, whether the id turns out to exist or not.
    expect(await gate()).toBe(true);
    expect(await gate()).toBe(true);
    expect(await gate()).toBe(true);
    expect(await gate()).toBe(false);
    // Another account has its own allowance.
    const other = (await pg.query<{ ok: boolean }>("select public.lookup_gate($1, 10, 3) as ok", [otherId])).rows[0].ok;
    expect(other).toBe(true);
  });
});
