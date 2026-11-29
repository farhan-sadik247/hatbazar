// register_user() and ledger_totals() from the core_auth migration, on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDb } from "../helpers/pg";

let pg: PGlite;

const register = (wallet: string, role = "customer") =>
  pg.query<{ id: string }>(
    `select public.register_user($1, 'Test Person', $2, 'Dhaka', 'full', '****-****-6789', true,
                                 'salt', 'hash', repeat('a', 64), 'match') as id`,
    [wallet, role],
  );

beforeAll(async () => {
  pg = await freshDb();
});

describe("register_user", () => {
  it("creates the user, the W- wallet account and the KYC record together", async () => {
    const { rows } = await register("01799000001");
    const id = rows[0].id;
    const acct = await pg.query("select kind from public.accounts where code = 'W-01799000001'");
    const kyc = await pg.query("select match_result from kyc.kyc_checks where user_id = $1", [id]);
    expect(acct.rows).toEqual([{ kind: "customer_wallet" }]);
    expect(kyc.rows).toEqual([{ match_result: "match" }]);
  });

  it("refuses a wallet id that is already taken", async () => {
    await expect(register("01799000001")).rejects.toThrow(/wallet_taken/);
  });

  it("creates the right accounts per role", async () => {
    await register("01899000001", "agent");
    await register("01999000001", "merchant");
    await register("01699000001", "seller");
    const { rows } = await pg.query<{ code: string }>(
      `select code from public.accounts where code like '%99000001' and code not like 'W-%' order by code`,
    );
    expect(rows.map((r) => r.code)).toEqual(["A-01899000001", "MS-01999000001", "MU-01999000001", "S-01699000001"]);
  });

  it("rolls everything back when one part fails (no half-registered user)", async () => {
    await expect(
      pg.query(
        `select public.register_user('01799000002', 'Test Person', 'customer', 'Dhaka', 'full', null, true,
                                     'salt', 'hash', 'fp', 'not-a-valid-match')`,
      ),
    ).rejects.toThrow();
    const { rows } = await pg.query("select 1 from public.users where wallet_id = '01799000002'");
    expect(rows).toHaveLength(0);
  });

  it("is callable only by the server role", async () => {
    const sig = "public.register_user(text,text,text,text,text,text,boolean,text,text,text,text)";
    const { rows } = await pg.query<{ anon: boolean; server: boolean }>(
      `select has_function_privilege('anon', '${sig}', 'execute') as anon,
              has_function_privilege('service_role', '${sig}', 'execute') as server`,
    );
    expect(rows[0]).toEqual({ anon: false, server: true });
  });
});

describe("ledger_totals", () => {
  it("reports equal totals and the account count", async () => {
    const { rows } = await pg.query<{ total_debit: number; total_credit: number; accounts: number }>(
      "select * from public.ledger_totals()",
    );
    expect(Number(rows[0].total_debit)).toBe(Number(rows[0].total_credit));
    expect(Number(rows[0].accounts)).toBeGreaterThanOrEqual(8);
  });
});
