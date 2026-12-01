// A fresh Postgres (PGlite, in WebAssembly) with every migration applied, like the live project.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = join(process.cwd(), "backend", "supabase", "migrations");

export async function freshDb(): Promise<PGlite> {
  const pg = new PGlite();
  // Roles that exist on every Supabase project.
  await pg.exec(`create role anon; create role authenticated; create role service_role;`);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  return pg;
}
