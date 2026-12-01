import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireRole } from "@/frontend/components/require-role";
import { TxnView } from "@/frontend/components/txn/txn-view";
import { Loading } from "@/frontend/components/ui/loading";

export const metadata: Metadata = { title: "Transaction" };

// RequireRole decides on the client (after GET /api/v1/me), so this segment has no instant
// server-rendered UI to validate: opt it out of instant-navigation validation (Next 16).
export const instant = false;

// W7 / W9. Any signed-in role; the API only shows a transaction to its two parties and the ops desk.
export default function TxnPage() {
  return (
    // Suspense outside the guard: on a dynamic route the guard's URL read must stream on the client.
    <Suspense fallback={<Loading label="Reading the transaction" />}>
      <RequireRole roles={["customer", "agent", "merchant", "seller", "admin"]}>
        <TxnView />
      </RequireRole>
    </Suspense>
  );
}
