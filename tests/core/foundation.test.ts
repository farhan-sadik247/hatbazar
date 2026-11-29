// Runs the real core migration on PGlite (Postgres in WebAssembly, no Docker)
// and checks the rules the brief marks as gates: debits = credits, no overspend,
// append-only ledger and audit log, and the browser roles locked out.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { C, D, describeLedgerError, entryError } from "@/lib/core/ledger-rules";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

let pg: PGlite;

async function addUser(walletId: string, role = "customer") {
  const { rows } = await pg.query<{ id: string }>(
    `insert into public.users (wallet_id, name, role, city, pin_salt, pin_hash)
     values ($1, 'Test Person', $2, 'Dhaka', 'salt', 'hash') returning id`,
    [walletId, role],
  );
  return rows[0].id;
}

async function addTxn(id: string) {
  await pg.query(
    `insert into public.transactions (id, product_line, txn_type, amount, channel, city, status)
     values ($1, 'wallet', 'send', 1, 'web', 'Dhaka', 'success')`,
    [id],
  );
}

const post = (id: string, entries: unknown) =>
  pg.query("select public.post_transaction($1, $2::jsonb)", [id, JSON.stringify(entries)]);

const balance = async (code: string) =>
  Number((await pg.query<{ balance: string }>("select balance from public.balances where code = $1", [code])).rows[0].balance);

beforeAll(async () => {
  pg = new PGlite();
  // Roles that exist on every Supabase project.
  await pg.exec(`create role anon; create role authenticated; create role service_role;`);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  const a = await addUser("01811000001", "agent");
  const c1 = await addUser("01711000001");
  const c2 = await addUser("01711000002");
  await pg.query(
    `insert into public.accounts (code, owner_id, kind, name) values
       ('A-01811000001', $1, 'agent_float', 'Agent float'),
       ('W-01711000001', $2, 'customer_wallet', 'Wallet one'),
       ('W-01711000002', $3, 'customer_wallet', 'Wallet two')`,
    [a, c1, c2],
  );
  await addTxn("FLTAAAAA");
  await post("FLTAAAAA", [D("SYS-ISSUE", 500000), C("A-01811000001", 500000)]);
  await addTxn("CASHAAAA");
  await post("CASHAAAA", [D("A-01811000001", 2000), C("W-01711000001", 2000)]);
});

describe("post_transaction", () => {
  it("posts a send that balances (505 = 500 + 5)", async () => {
    await addTxn("SENDAAAA");
    await post("SENDAAAA", [D("W-01711000001", 505), C("W-01711000002", 500), C("SYS-FEE", 5)]);
    expect(await balance("W-01711000001")).toBe(1495);
    expect(await balance("W-01711000002")).toBe(500);
    expect(await balance("SYS-FEE")).toBe(5);
  });

  it("refuses entries that do not balance", async () => {
    await addTxn("BADBAAAA");
    await expect(post("BADBAAAA", [D("W-01711000001", 100), C("W-01711000002", 90)])).rejects.toThrow(/unbalanced/);
  });

  it("refuses a wallet going below zero and moves nothing", async () => {
    await addTxn("XVERAAAA");
    const before = await balance("W-01711000002");
    await expect(post("XVERAAAA", [D("W-01711000002", 5000), C("W-01711000001", 5000)])).rejects.toThrow(
      /insufficient:W-01711000002/,
    );
    expect(await balance("W-01711000002")).toBe(before);
  });

  it("posts each transaction id only once (no double posting)", async () => {
    await addTxn("TWCEAAAA");
    const entries = [D("W-01711000001", 100), C("W-01711000002", 100)];
    await post("TWCEAAAA", entries);
    const before = await balance("W-01711000002");
    await expect(post("TWCEAAAA", entries)).rejects.toThrow(/already posted: TWCEAAAA/);
    expect(await balance("W-01711000002")).toBe(before);
  });

  it("refuses an id with no transaction row", async () => {
    await expect(post("NQRQWAAA", [D("W-01711000001", 10), C("W-01711000002", 10)])).rejects.toThrow(
      /no transaction NQRQWAAA/,
    );
  });

  it("refuses to post a failed transaction", async () => {
    await pg.query(
      `insert into public.transactions (id, product_line, txn_type, amount, channel, city, status)
       values ('FAXLAAAA', 'wallet', 'send', 10, 'web', 'Dhaka', 'failed')`,
    );
    await expect(post("FAXLAAAA", [D("W-01711000001", 10), C("W-01711000002", 10)])).rejects.toThrow(/is failed/);
  });

  it("lets issuance go negative (it is the source of test e-money)", async () => {
    expect(await balance("SYS-ISSUE")).toBe(-500000);
  });

  it("refuses unknown accounts and negative amounts", async () => {
    await addTxn("UNKNAAAA");
    await expect(post("UNKNAAAA", [D("W-01799999999", 10), C("SYS-FEE", 10)])).rejects.toThrow();
    await expect(post("UNKNAAAA", [{ account: "SYS-FEE", debit: -5, credit: 0 }])).rejects.toThrow(/bad entry/);
  });
});

describe("append-only", () => {
  it("refuses UPDATE and DELETE on ledger_entries", async () => {
    await expect(pg.query("update public.ledger_entries set debit = 1")).rejects.toThrow(/append-only/);
    await expect(pg.query("delete from public.ledger_entries")).rejects.toThrow(/append-only/);
  });

  it("refuses UPDATE and DELETE on audit_log", async () => {
    await pg.query(`insert into public.audit_log (actor, action, detail) values ('system', 'test_event', 'x')`);
    await expect(pg.query("update public.audit_log set detail = 'y'")).rejects.toThrow(/append-only/);
    await expect(pg.query("delete from public.audit_log")).rejects.toThrow(/append-only/);
  });
});

describe("table rules", () => {
  it("rejects a hold without a rule name", async () => {
    await expect(
      pg.query(
        `insert into public.transactions (id, product_line, txn_type, amount, channel, city, status)
         values ('HQLDAAAA', 'wallet', 'send', 10, 'web', 'Dhaka', 'held')`,
      ),
    ).rejects.toThrow();
  });

  it("rejects transaction ids with 0, O, 1 or I", async () => {
    await expect(addTxn("O0I1AAAA")).rejects.toThrow();
  });
});

describe("access", () => {
  it("gives the browser roles no access to money tables", async () => {
    const { rows } = await pg.query<{ ok: boolean }>(
      `select has_table_privilege('anon', 'public.ledger_entries', 'select')
           or has_table_privilege('authenticated', 'public.transactions', 'insert') as ok`,
    );
    expect(rows[0].ok).toBe(false);
  });

  it("lets only the server role call post_transaction", async () => {
    const { rows } = await pg.query<{ anon: boolean; server: boolean }>(
      `select has_function_privilege('anon', 'public.post_transaction(text, jsonb)', 'execute') as anon,
              has_function_privilege('service_role', 'public.post_transaction(text, jsonb)', 'execute') as server`,
    );
    expect(rows[0]).toEqual({ anon: false, server: true });
  });

  it("keeps the KYC vault out of reach of the browser roles", async () => {
    const { rows } = await pg.query<{ ok: boolean }>(
      `select has_schema_privilege('anon', 'kyc', 'usage') or has_schema_privilege('authenticated', 'kyc', 'usage') as ok`,
    );
    expect(rows[0].ok).toBe(false);
  });
});

describe("ledger-rules helpers", () => {
  it("spots unbalanced and fractional entries before they reach the database", () => {
    expect(entryError([D("W-1", 505), C("W-2", 500), C("SYS-FEE", 5)])).toBeNull();
    expect(entryError([D("W-1", 10), C("W-2", 9)])).toMatch(/unbalanced/);
    expect(entryError([D("W-1", 1.5), C("W-2", 1.5)])).toMatch(/whole/);
  });

  it("explains database errors in plain words", () => {
    expect(describeLedgerError("insufficient:W-01711000001")).toMatch(/Not enough balance/);
  });
});
