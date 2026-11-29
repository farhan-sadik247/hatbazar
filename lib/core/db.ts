import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The one way server code talks to Supabase. Uses the secret (service_role) key,
// so it must never be imported into a client component ("server-only" enforces this).
let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local (see .env.example).",
    );
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
