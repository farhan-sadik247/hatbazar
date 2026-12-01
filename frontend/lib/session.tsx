"use client";

// Who is signed in, for every screen. Read once from GET /api/v1/me and shared through
// context, so the header and the page agree. The server still checks the role on every call.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiFailure } from "./api";

export type Role = "customer" | "agent" | "merchant" | "seller" | "admin";

export type Me = {
  wallet_id: string;
  name: string;
  role: Role;
  city: string;
  tier: string;
  masked_id: string | null;
  /** True only for the super admin (an ops desk that can open ops desk accounts). */
  super_admin?: boolean;
};

type SessionState = {
  me: Me | null;
  status: "loading" | "signed-in" | "signed-out";
  /** True after the person pressed Sign out (not an expired session): no ?next= back to the page. */
  leftOnPurpose: boolean;
  /** Read /me again (after sign-in). */
  refresh: () => Promise<Me | null>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

/** Where each role lands after sign-in (docs/productisation.md §15.1). */
export function homeFor(role: string | null | undefined): string {
  switch (role) {
    case "customer":
      return "/wallet";
    case "agent":
      return "/agent";
    case "merchant":
      return "/merchant";
    case "seller":
      return "/seller";
    case "admin":
      return "/ops";
    default:
      return "/";
  }
}

/** "Super admin" for the super admin, otherwise the role's label. */
export function accountLabel(me: Pick<Me, "role" | "super_admin">): string {
  return me.super_admin ? "Super admin" : ROLE_LABEL[me.role];
}

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  agent: "Agent",
  merchant: "Merchant",
  seller: "Bazar seller",
  admin: "Ops desk",
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<SessionState["status"]>("loading");
  const [leftOnPurpose, setLeftOnPurpose] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api<{ user: Me }>("/api/v1/me");
      setMe(data.user);
      setStatus("signed-in");
      setLeftOnPurpose(false);
      return data.user;
    } catch (err) {
      // 401 is the normal "nobody signed in"; anything else we also treat as signed out.
      if (!(err instanceof ApiFailure) || err.status !== 401) console.warn("Could not read /api/v1/me", err);
      setMe(null);
      setStatus("signed-out");
      return null;
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setLeftOnPurpose(true);
      setMe(null);
      setStatus("signed-out");
    }
  }, []);

  useEffect(() => {
    // Initial read of the session on mount; refresh sets state when the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  return <SessionContext.Provider value={{ me, status, leftOnPurpose, refresh, signOut }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside <SessionProvider> (app/layout.tsx).");
  return s;
}

/** The signed-in user inside <RequireRole>; throws if used outside one. */
export function useMe(): Me {
  const { me } = useSession();
  if (!me) throw new Error("useMe must be used inside <RequireRole>.");
  return me;
}
