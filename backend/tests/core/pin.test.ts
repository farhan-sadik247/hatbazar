// Reset PIN and change PIN: the core_pin_reset migration on PGlite, and the request checks.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { hashPin, pinMatches } from "@/backend/lib/core/crypto";
import { ekyc, nidFingerprint } from "@/backend/lib/core/kyc";
import { changePinBody, forgotPinBody, resetPinBody } from "@/backend/lib/core/schemas";
import { freshDb } from "../helpers/pg";

const WALLET = "01799000070";
const NID = "1990123456789";

let pg: PGlite;
let userId: string;

beforeAll(async () => {
  pg = await freshDb();
  const { salt, hash } = hashPin("1234");
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user($1, 'Reset Tester', 'customer', 'Dhaka', 'full', '****-****-6789', true,
                                 $2, $3, $4, 'match') as id`,
    [WALLET, salt, hash, nidFingerprint(NID)],
  );
  userId = rows[0].id;
});

const nidMatches = async (fp: string, id = userId) =>
  (await pg.query<{ ok: boolean }>("select public.kyc_nid_matches($1, $2) as ok", [id, fp])).rows[0].ok;

describe("NID fingerprint", () => {
  it("is the same fingerprint the mock e-KYC keeps at sign-up", () => {
    const r = ekyc(NID);
    expect(r.ok && r.fingerprint).toBe(nidFingerprint(NID));
  });

  it("never contains the NID", () => {
    expect(nidFingerprint(NID)).toMatch(/^[0-9a-f]{64}$/);
    expect(nidFingerprint(NID)).not.toContain(NID);
  });
});

describe("kyc_nid_matches", () => {
  it("says yes for the NID given at sign-up", async () => {
    expect(await nidMatches(nidFingerprint(NID))).toBe(true);
  });

  it("says no for any other NID, and for an unknown user", async () => {
    expect(await nidMatches(nidFingerprint("1990123456788"))).toBe(false);
    expect(await nidMatches(nidFingerprint(NID), "00000000-0000-0000-0000-000000000000")).toBe(false);
  });
});

describe("set_pin", () => {
  it("replaces the PIN hash: the new PIN works, the old one stops working", async () => {
    const { salt, hash } = hashPin("54321");
    await pg.query("select public.set_pin($1, $2, $3)", [userId, salt, hash]);
    const { rows } = await pg.query<{ pin_salt: string; pin_hash: string }>("select pin_salt, pin_hash from public.users where id = $1", [userId]);
    expect(pinMatches("54321", rows[0].pin_salt, rows[0].pin_hash)).toBe(true);
    expect(pinMatches("1234", rows[0].pin_salt, rows[0].pin_hash)).toBe(false);
  });

  it("clears the wallet's wrong-PIN count and any unused code, in the same step", async () => {
    await pg.query("insert into public.login_failures (wallet_id, device) values ($1, 'aaaaaaaaaaaaaaaa'), ($1, 'bbbbbbbbbbbbbbbb')", [WALLET]);
    await pg.query("insert into public.login_failures (wallet_id, device) values ('01799000071', 'aaaaaaaaaaaaaaaa')");
    await pg.query("select public.otp_issue($1, repeat('c', 64), 180, true, 3)", [userId]);

    const { salt, hash } = hashPin("1234");
    await pg.query("select public.set_pin($1, $2, $3)", [userId, salt, hash]);

    const mine = await pg.query("select 1 from public.login_failures where wallet_id = $1", [WALLET]);
    const other = await pg.query("select 1 from public.login_failures where wallet_id = '01799000071'");
    const codes = await pg.query("select 1 from public.otps where user_id = $1", [userId]);
    expect(mine.rows).toHaveLength(0);
    expect(other.rows).toHaveLength(1); // another wallet's count is untouched
    expect(codes.rows).toHaveLength(0);
  });

  it("refuses an unknown user", async () => {
    await expect(pg.query("select public.set_pin('00000000-0000-0000-0000-000000000000', 's', 'h')")).rejects.toThrow(/no_user/);
  });

  it("stores only the salt and the hash, never the PIN", async () => {
    const { rows } = await pg.query<{ pin_hash: string }>("select pin_hash from public.users where id = $1", [userId]);
    expect(rows[0].pin_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].pin_hash).not.toContain("1234");
  });

  it("is callable only by the server role", async () => {
    const { rows } = await pg.query<{ anon: boolean; server: boolean; nid_anon: boolean }>(
      `select has_function_privilege('anon', 'public.set_pin(uuid,text,text)', 'execute') as anon,
              has_function_privilege('service_role', 'public.set_pin(uuid,text,text)', 'execute') as server,
              has_function_privilege('anon', 'public.kyc_nid_matches(uuid,text)', 'execute') as nid_anon`,
    );
    expect(rows[0]).toEqual({ anon: false, server: true, nid_anon: false });
  });
});

describe("request checks", () => {
  it("forgot PIN needs a wallet id and a 10, 13 or 17-digit NID", () => {
    expect(forgotPinBody.safeParse({ wallet_id: WALLET, nid: NID }).success).toBe(true);
    expect(forgotPinBody.safeParse({ wallet_id: WALLET, nid: "12345" }).success).toBe(false);
    expect(forgotPinBody.safeParse({ wallet_id: "123", nid: NID }).success).toBe(false);
  });

  it("reset PIN needs the 6-digit code and the new PIN twice", () => {
    expect(resetPinBody.safeParse({ otp: "123456", pin: "5432", pin_confirm: "5432" }).success).toBe(true);
    const r = resetPinBody.safeParse({ otp: "123456", pin: "5432", pin_confirm: "5433" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["pin_confirm"]);
    expect(resetPinBody.safeParse({ otp: "12345", pin: "5432", pin_confirm: "5432" }).success).toBe(false);
  });

  it("change PIN needs the current PIN and a different new PIN, twice", () => {
    expect(changePinBody.safeParse({ pin: "1234", new_pin: "54321", new_pin_confirm: "54321" }).success).toBe(true);
    const same = changePinBody.safeParse({ pin: "1234", new_pin: "1234", new_pin_confirm: "1234" });
    expect(same.success).toBe(false);
    expect(same.error?.issues.map((i) => i.path[0])).toContain("new_pin");
    const mismatch = changePinBody.safeParse({ pin: "1234", new_pin: "54321", new_pin_confirm: "54320" });
    expect(mismatch.error?.issues.map((i) => i.path[0])).toContain("new_pin_confirm");
  });
});
