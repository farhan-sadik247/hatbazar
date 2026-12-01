// npm run seed:basics
//
// Creates the fixed test accounts from the README (all fictional, PIN 1234) and gives each
// agent its opening test e-money float, and adds the catalogue if it is empty.
// Safe to run again: anything that exists is skipped.
// It writes to the database in .env.local, so only the core team runs it on the shared project.
// For the full reset with 21 days of history, use `npm run seed -- --reset` instead.
import { createClient } from "@supabase/supabase-js";
import { seedCatalogue } from "./catalogue";
import { PIN, seedPeople } from "./people";
import { ensureSuperAdmin, maskWalletId, superAdminConfig } from "../../lib/core/super-admin";

process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function main() {
  const { created, skipped, floats } = await seedPeople(client, (s) => console.log(s));
  const products = await seedCatalogue(client);
  // Optional: the super admin from .env.local (SUPERADMIN_*); see npm run superadmin.
  const superAdmin = superAdminConfig(process.env);
  if (superAdmin) console.log(`Super admin ${await ensureSuperAdmin(client, superAdmin)}: ${maskWalletId(superAdmin.walletId)}.`);
  const { data: totals } = await client.rpc("ledger_totals").single<{ total_debit: number; total_credit: number }>();
  console.log(
    `\nDone. ${created} created, ${skipped} already existed, ${floats} agent floats issued, ${products} products added. ` +
      `Ledger: debits ${totals?.total_debit} = credits ${totals?.total_credit}. Every PIN is ${PIN}.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
