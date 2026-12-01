// npm run superadmin
//
// Creates the super admin from .env.local, or updates its name, city and PIN when it exists:
//   SUPERADMIN_WALLET_ID   11-digit mobile number (required)
//   SUPERADMIN_PIN         4 or 5 digits (required)
//   SUPERADMIN_NAME        optional, default "Super Admin"
//   SUPERADMIN_CITY        optional, default Dhaka
// The values are never printed (the number is shown masked) and never written to the repository.
// It writes to the database in .env.local, so only the project manager runs it.
import { createClient } from "@supabase/supabase-js";
import { ensureSuperAdmin, maskWalletId, superAdminConfig } from "../lib/core/super-admin";

process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

async function main() {
  const cfg = superAdminConfig(process.env);
  if (!cfg) {
    console.error("Set SUPERADMIN_WALLET_ID and SUPERADMIN_PIN in .env.local first (see .env.example).");
    process.exit(1);
  }
  const client = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await ensureSuperAdmin(client, cfg);
  console.log(`Super admin ${result}: ${maskWalletId(cfg.walletId)} (${cfg.name}, ${cfg.city}). Sign in with that number and the PIN from .env.local.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
