import type { Metadata } from "next";
import { PeopleView } from "@/frontend/components/ops/people-view";

// Guarded by RequireRole on the client (see the layout): nothing instant to validate on the server.
export const instant = false;
export const metadata: Metadata = { title: "People" };

export default function Page() {
  return <PeopleView />;
}
