// Security fixes from core_auth_hardening.sql, run on PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDb } from "../helpers/pg";

let pg: PGlite;
let userId: string;

const MAX_TRIES = 3;
const MAX_SENDS = 3;

const issue = async (hash: string, fresh: boolean, ttl = 180) =>
  (
    await pg.query<{ r: string }>("select public.otp_issue($1, $2, $3, $4, $5) as r", [
      userId,
      hash,
      ttl,
      fresh,
      MAX_SENDS,
    ])
  ).rows[0].r;

const attempt = async (hash: string) =>
  (
    await pg.query<{ status: string; tries_left: number }>("select * from public.otp_attempt($1, $2, $3)", [
      userId,
      hash,
      MAX_TRIES,
    ])
  ).rows[0];

const gate = async (wallet: string, device: string, deviceMax = 5, walletMax = 5, ceiling = 20) =>
  (
    await pg.query<{ allowed: boolean; reason: string | null; reservation_id: number | null }>(
      "select * from public.pin_gate($1, $2, 15, $3, $4, $5)",
      [wallet, device, deviceMax, walletMax, ceiling],
    )
  ).rows[0];

beforeAll(async () => {
  pg = await freshDb();
  const { rows } = await pg.query<{ id: string }>(
    `select public.register_user('01799000001', 'Test Person', 'customer', 'Dhaka', 'full', null, true,
                                 'salt', 'hash', repeat('a', 64), 'match') as id`,
  );
  userId = rows[0].id;
});

describe("one-time code: resend does not reset tries (finding 1)", () => {
  it("keeps the wrong-code count across a resend", async () => {
    expect(await issue("code-1", true)).toBe("ok");
    expect(await attempt("wrong")).toEqual({ status: "invalid", tries_left: 2 });
    expect(await issue("code-2", false)).toBe("ok"); // resend
    expect(await attempt("wrong")).toEqual({ status: "invalid", tries_left: 1 });
    expect(await attempt("wrong")).toEqual({ status: "locked", tries_left: 0 });
    // locked deletes the code: nothing left to guess, and nothing to resend
    expect(await attempt("code-2")).toEqual({ status: "missing", tries_left: 0 });
    expect(await issue("code-3", false)).toBe("no_login");
  });

  it("caps resends; after the cap the PIN is needed again", async () => {
    expect(await issue("a", true)).toBe("ok"); // send 1
    expect(await issue("b", false)).toBe("ok"); // send 2
    expect(await issue("c", false)).toBe("ok"); // send 3
    expect(await issue("d", false)).toBe("too_many_sends");
    expect(await issue("e", false)).toBe("no_login");
  });

  it("a fresh sign-in (correct PIN) starts tries and sends again", async () => {
    expect(await issue("x", true)).toBe("ok");
    expect(await attempt("wrong")).toEqual({ status: "invalid", tries_left: 2 });
    expect(await issue("y", true)).toBe("ok");
    expect(await attempt("wrong")).toEqual({ status: "invalid", tries_left: 2 });
  });
});

describe("one-time code: atomic check (finding 2)", () => {
  it("accepts the right code once, then it is gone", async () => {
    await issue("right", true);
    expect(await attempt("right")).toEqual({ status: "ok", tries_left: 0 });
    expect(await attempt("right")).toEqual({ status: "missing", tries_left: 0 });
  });

  it("refuses an expired code and deletes it", async () => {
    await issue("late", true, -1);
    expect(await attempt("late")).toEqual({ status: "expired", tries_left: 0 });
    expect(await attempt("late")).toEqual({ status: "missing", tries_left: 0 });
  });

  it("counts parallel wrong guesses one by one", async () => {
    await issue("p", true);
    const results = await Promise.all([attempt("w1"), attempt("w2"), attempt("w3"), attempt("w4")]);
    const statuses = results.map((r) => r.status).sort();
    // never more than MAX_TRIES guesses are accepted as "invalid then locked"
    expect(statuses.filter((s) => s === "invalid")).toHaveLength(2);
    expect(statuses).toContain("locked");
  });
});

describe("wrong-PIN counting (finding 3)", () => {
  it("blocks one device after its cap", async () => {
    for (let i = 0; i < 5; i++) expect((await gate("01799000050", "attacker")).allowed).toBe(true);
    expect(await gate("01799000050", "attacker")).toMatchObject({ allowed: false, reason: "device" });
  });

  it("changing the device cookie does not give more guesses: the main cap counts all devices", async () => {
    const wallet = "01799000070";
    for (let i = 1; i <= 5; i++) expect((await gate(wallet, `fresh-cookie-${i}`)).allowed).toBe(true);
    expect(await gate(wallet, "fresh-cookie-6")).toMatchObject({ allowed: false, reason: "wallet" });
  });

  it("a stranger cannot lock the owner out: the owner's known device still gets in", async () => {
    const wallet = "01799000001";
    await pg.query("insert into public.devices (user_id, device) values ($1, 'owner-phone')", [userId]);
    for (const d of ["s1", "s2", "s3", "s4", "s5"]) expect((await gate(wallet, d)).allowed).toBe(true);
    expect(await gate(wallet, "s6")).toMatchObject({ allowed: false, reason: "wallet" });
    expect((await gate(wallet, "owner-phone")).allowed).toBe(true);
  });

  it("the absolute ceiling blocks every device, even the owner's", async () => {
    const wallet = "01799000001";
    // owner-phone already has 1 failure and strangers 5 (previous test); fill up to the ceiling of 8 here
    expect((await gate(wallet, "owner-phone", 5, 5, 8)).allowed).toBe(true);
    expect((await gate(wallet, "owner-phone", 5, 5, 8)).allowed).toBe(true);
    expect(await gate(wallet, "owner-phone", 5, 5, 8)).toMatchObject({ allowed: false, reason: "ceiling" });
  });

  it("a correct PIN removes its reservation, so it does not count as a failure", async () => {
    const g = await gate("01799000060", "dev");
    await pg.query("select public.pin_ok($1)", [g.reservation_id]);
    const { rows } = await pg.query("select 1 from public.login_failures where wallet_id = '01799000060'");
    expect(rows).toHaveLength(0);
  });

  it("only the server role can call the new functions", async () => {
    const { rows } = await pg.query<{ ok: boolean }>(
      `select has_function_privilege('anon', 'public.pin_gate(text,text,integer,integer,integer,integer)', 'execute')
           or has_function_privilege('anon', 'public.otp_attempt(uuid,text,integer)', 'execute')
           or has_table_privilege('anon', 'public.login_failures', 'select') as ok`,
    );
    expect(rows[0].ok).toBe(false);
  });
});
