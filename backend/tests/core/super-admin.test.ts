// Super admin: the setup checks (never echo the number or PIN) and, on PGlite, the flag and the
// masking that keeps the super admin's wallet id out of the audit log and order history.
// Every number here is fictional.
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { maskWalletId, superAdminConfig } from "@/backend/lib/core/super-admin";
import { freshDb } from "../helpers/pg";

const SUPER = "01799000555";
const OPS = "01599000001";
const BUYER = "01799000777";

describe("superAdminConfig (environment only, never in code)", () => {
  it("is optional: no wallet id means no super admin", () => {
    expect(superAdminConfig({})).toBeNull();
    expect(superAdminConfig({ SUPERADMIN_WALLET_ID: "  " })).toBeNull();
  });

  it("reads the values with defaults for name and city", () => {
    expect(superAdminConfig({ SUPERADMIN_WALLET_ID: SUPER, SUPERADMIN_PIN: "4321" })).toEqual({ walletId: SUPER, pin: "4321", name: "Super Admin", city: "Dhaka" });
    expect(superAdminConfig({ SUPERADMIN_WALLET_ID: SUPER, SUPERADMIN_PIN: "43210", SUPERADMIN_NAME: "Project Manager", SUPERADMIN_CITY: "Sylhet" })).toMatchObject({ name: "Project Manager", city: "Sylhet" });
  });

  it("refuses bad values without ever repeating them", () => {
    const cases: Record<string, string>[] = [
      { SUPERADMIN_WALLET_ID: "0171234", SUPERADMIN_PIN: "4321" },
      { SUPERADMIN_WALLET_ID: SUPER, SUPERADMIN_PIN: "98765432" },
      { SUPERADMIN_WALLET_ID: SUPER, SUPERADMIN_PIN: "4321", SUPERADMIN_CITY: "Gotham" },
    ];
    for (const env of cases) {
      let message = "";
      try {
        superAdminConfig(env);
      } catch (err) {
        message = (err as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain(env.SUPERADMIN_WALLET_ID);
      expect(message).not.toContain(env.SUPERADMIN_PIN);
    }
  });

  it("masks the number for console output", () => {
    expect(maskWalletId(SUPER)).toBe("017••••••55");
    expect(maskWalletId(SUPER)).not.toContain("99000");
  });
});

describe("super admin in the database", () => {
  let pg: PGlite;
  let superId: string;
  let buyerId: string;

  const register = async (wallet: string, role: string) =>
    (
      await pg.query<{ id: string }>(
        `select public.register_user($1, 'Test Person', $2, 'Dhaka', 'full', '****-****-6789', true, 'salt', 'hash', md5($1) || md5($1), 'match') as id`,
        [wallet, role],
      )
    ).rows[0].id;

  beforeAll(async () => {
    pg = await freshDb();
    superId = await register(SUPER, "admin");
    await register(OPS, "admin");
    buyerId = await register(BUYER, "customer");
    await pg.query("update public.users set super_admin = true where id = $1", [superId]);
  });

  it("only an admin can carry the flag", async () => {
    await expect(pg.query("update public.users set super_admin = true where id = $1", [buyerId])).rejects.toThrow(/users_super_admin_is_admin/);
  });

  it("masks the super admin's number in audit lines, as actor and inside the detail", async () => {
    await pg.query(`insert into public.audit_log (actor, action, detail) values ($1, 'login_ok', $2)`, [SUPER, `wallet ${SUPER} signed in`]);
    const { rows } = await pg.query<{ actor: string; detail: string }>(`select actor, detail from public.audit_log where action = 'login_ok' order by id desc limit 1`);
    expect(rows[0]).toEqual({ actor: "super-admin", detail: "wallet super-admin signed in" });
  });

  it("leaves everyone else's audit lines as they are", async () => {
    await pg.query(`insert into public.audit_log (actor, action, detail) values ($1, 'kyc_viewed', $2)`, [OPS, `viewed by ${OPS}`]);
    const { rows } = await pg.query<{ actor: string; detail: string }>(`select actor, detail from public.audit_log where action = 'kyc_viewed' order by id desc limit 1`);
    expect(rows[0]).toEqual({ actor: OPS, detail: `viewed by ${OPS}` });
  });

  it("masks it in order history, including when a database function looks the actor up itself", async () => {
    const { rows: o } = await pg.query<{ id: number }>(
      `insert into public.orders (store, buyer_id, subtotal, delivery, total, method, status, city, address, channel)
       values ('shop', $1, 500, 60, 560, 'mfs', 'pending_payment', 'Dhaka', 'House 1, Road 2, Mirpur', 'web') returning id`,
      [buyerId],
    );
    // cancel_order reads the actor's wallet id from public.users by id: the trigger must still catch it.
    await pg.query(`select public.cancel_order($1, $2, 'admin', $3)`, [o[0].id, superId, `asked by ${SUPER}`]);
    const ev = await pg.query<{ actor: string; note: string }>(`select actor, note from public.order_events where order_id = $1 and status = 'cancelled'`, [o[0].id]);
    expect(ev.rows).toEqual([{ actor: "super-admin", note: "asked by super-admin" }]);
    const au = await pg.query<{ n: number }>(`select count(*)::int as n from public.audit_log where actor = $1 or detail like '%' || $1 || '%'`, [SUPER]);
    expect(au.rows[0].n).toBe(0);
  });
});
