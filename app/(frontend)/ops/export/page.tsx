import type { Metadata } from "next";
import { ExportView } from "@/frontend/components/ops/export-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "Export" };

export default function Page() {
  return <ExportView />;
}
