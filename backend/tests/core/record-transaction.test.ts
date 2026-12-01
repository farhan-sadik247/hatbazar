// record_transaction() from core_record_transaction.sql, on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D } from "@/backend/lib/core/ledger-rules";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
let agentId: string;

const record = (txn: Record<string, unknown>, entries: unknown, audit: unknown[]) =>
  pg.query("select public.record_transaction($1::jsonb, $2::jsonb, $3::jsonb)", [
    JSON.stringify(txn),
    entries === null ? null : JSON.stringify(entries),
    JSON.stringify(audit),
  ]);

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);

const base = { product_line: "wallet", channel: "agent", city: "Dhaka" };

beforeAll(async () => {
  pg = await freshDb();
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user('01811000001', 'Hatbazar Point Mirpur', 'agent', 'Dhaka', 'full', null, true,
                                 'salt', 'hash', repeat('a', 64), 'match') as id`,
  );
  agentId = rows[0].id;
  await pg.query(
    `select public.register_user('01711000001', 'Farzana Akter', 'customer', 'Dhaka', 'full', null, true,
                                 'salt', 'hash', repeat('b', 64), 'match')`,
  );
});

describe("record_transaction", () => {
  it("records a successful float issue: row, balanced entries and audit line together", async () => {
    await record(
      { ...base, id: "FLTAAAAA", txn_type: "float_issue", to_user: agentId, amount: 500000, status: "success" },
      [D("SYS-ISSUE", 500000), C("A-01811000001", 500000)],
      [{ actor: "seed", action: "float_issued", detail: "Tk 500000 to agent" }],
    );
    expect(await balance("A-01811000001")).toBe(500000);
    const audit = await pg.query("select action from public.audit_log where txn_id = 'FLTAAAAA'");
    expect(audit.rows).toEqual([{ action: "float_issued" }]);
  });

  it("keeps nothing if the posting fails (no row, no audit line, no money)", async () => {
    await expect(
      record(
        { ...base, id: "BRKEAAAA", txn_type: "cash_in", amount: 999999, status: "success" },
        [D("A-01811000001", 999999), C("W-01711000001", 999999)], // more than the float
        [{ actor: "01811000001", action: "cash_in_posted" }],
      ),
    ).rejects.toThrow(/insufficient:A-01811000001/);
    const row = await pg.query("select 1 from public.transactions where id = 'BRKEAAAA'");
    const audit = await pg.query("select 1 from public.audit_log where txn_id = 'BRKEAAAA'");
    expect(row.rows).toHaveLength(0);
    expect(audit.rows).toHaveLength(0);
    expect(await balance("A-01811000001")).toBe(500000);
  });

  it("stores a held transaction's entries without posting them", async () => {
    await record(
      { ...base, id: "HQLDAAAA", txn_type: "cash_out", amount: 9000, status: "held", rule_name: "cashout_after_cashin" },
      [D("W-01711000001", 9090), C("A-01811000001", 9000), C("SYS-FEE", 90)],
      [{ actor: "01711000001", action: "hold_placed", rule: "cashout_after_cashin" }],
    );
    const { rows } = await pg.query<{ pending: unknown }>("select pending from public.transactions where id = 'HQLDAAAA'");
    expect(rows[0].pending).toHaveLength(3);
    const lines = await pg.query("select 1 from public.ledger_entries where txn_id = 'HQLDAAAA'");
    expect(lines.rows).toHaveLength(0);
  });

  it("records a refused transaction with no entries", async () => {
    await record(
      { ...base, id: "FAXLAAAA", txn_type: "send", channel: "web", amount: 50000, status: "failed", rule_name: "daily_send_limit", reason: "over the limit" },
      null,
      [{ actor: "01711000001", action: "send_refused", rule: "daily_send_limit" }],
    );
    const lines = await pg.query("select 1 from public.ledger_entries where txn_id = 'FAXLAAAA'");
    expect(lines.rows).toHaveLength(0);
  });

  it("refuses success or held without entries", async () => {
    await expect(
      record({ ...base, id: "NQENAAAA", txn_type: "cash_in", amount: 10, status: "success" }, null, []),
    ).rejects.toThrow(/needs its ledger entries/);
  });

  it("refuses a duplicate id (the API retries with a new one)", async () => {
    await expect(
      record(
        { ...base, id: "FLTAAAAA", txn_type: "float_issue", amount: 1, status: "success" },
        [D("SYS-ISSUE", 1), C("A-01811000001", 1)],
        [],
      ),
    ).rejects.toThrow(/duplicate key|transactions_pkey/);
  });

  it("is callable only by the server role", async () => {
    const { rows } = await pg.query<{ anon: boolean; server: boolean }>(
      `select has_function_privilege('anon', 'public.record_transaction(jsonb,jsonb,jsonb)', 'execute') as anon,
              has_function_privilege('service_role', 'public.record_transaction(jsonb,jsonb,jsonb)', 'execute') as server`,
    );
    expect(rows[0]).toEqual({ anon: false, server: true });
  });
});
