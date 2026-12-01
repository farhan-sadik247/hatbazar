"use client";

// People (GET /api/v1/admin/users): everyone with the balance of their main account, read from
// the ledger. The ops desk opens agents, merchants, sellers and customers (POST, same mock e-KYC
// as register); admins only come from the seed.

import { useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { useApi } from "@/frontend/lib/hooks";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { humanize, tk, walletId } from "@/frontend/lib/format";
import { CITIES } from "@/frontend/lib/constants";
import { Chip, PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { Field, PinField, SelectField } from "@/frontend/components/ui/field";
import { Badge } from "@/frontend/components/ui/badge";
import { useMe } from "@/frontend/lib/session";
import { DataTable, Td, Th } from "@/frontend/components/ui/table";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

// super_admin is only ever sent to the super admin; for everyone else those rows are not in the list at all.
type Person = { wallet_id: string; name: string; role: string; city: string; tier: string; created_at: string; account: string | null; balance: number | null; super_admin?: boolean };
const ROLES = ["customer", "agent", "merchant", "seller", "admin"] as const;

export function PeopleView() {
  const [role, setRole] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<{ count: number; users: Person[] }>("/api/v1/admin/users", { role });
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  return (
    <div>
      <PageHeader
        kicker="Ops desk"
        title="People"
        lead="Everyone on the site with the balance of their main account, read from the ledger."
        actions={
          !adding ? (
            <Button onClick={() => { setAdded(null); setAdding(true); }} icon={<UserPlus aria-hidden size={18} strokeWidth={1.75} />}>
              Open an account
            </Button>
          ) : undefined
        }
      />
      {added && (
        <Notice tone="ok" className="mb-4">
          {added}
        </Notice>
      )}
      {adding && (
        <AddPerson
          onCancel={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false);
            setAdded(m);
            reload();
          }}
        />
      )}

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Role">
        <Chip on={role === null} onClick={() => setRole(null)}>
          Everyone
        </Chip>
        {ROLES.map((r) => (
          <Chip key={r} on={role === r} onClick={() => setRole(r)}>
            {r === "admin" ? "Ops desks" : `${humanize(r)}s`}
          </Chip>
        ))}
      </div>
      <ErrorNotice error={error} className="mb-4" />
      {loading && !data ? (
        <Loading label="Reading people" />
      ) : data ? (
        <DataTable className={loading ? "opacity-60" : undefined}>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th>Role</Th>
              <Th>City</Th>
              <Th>Tier</Th>
              <Th>Account</Th>
              <Th num>Balance</Th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.wallet_id}>
                <Td>
                  {u.name}
                  <span className="stretch-semi block text-xs text-ink-3">{walletId(u.wallet_id)}</span>
                </Td>
                <Td>
                  {u.role === "admin" ? "Ops desk" : humanize(u.role)}
                  {u.super_admin && (
                    <Badge tone="info" className="ml-1.5">
                      Super admin
                    </Badge>
                  )}
                </Td>
                <Td>{u.city}</Td>
                <Td>{humanize(u.tier)}</Td>
                <Td className="stretch-semi text-xs">{u.account ?? "–"}</Td>
                <Td num>{u.balance === null ? "–" : tk(u.balance)}</Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : null}
    </div>
  );
}

function AddPerson({ onCancel, onDone }: { onCancel: () => void; onDone: (m: string) => void }) {
  // Only the super admin may open ops desk accounts (the API refuses anyone else with 403).
  const canOpenOpsDesk = useMe().super_admin === true;
  const [f, setF] = useState({ wallet_id: "", name: "", role: "agent", city: "Dhaka", nid: "" });
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { data } = await api<{ user: { wallet_id: string; name: string; role: string; tier: string } }>("/api/v1/admin/users", { body: { ...f, pin } });
      onDone(`${data.user.name} (${data.user.role === "admin" ? "ops desk" : humanize(data.user.role).toLowerCase()}, ${data.user.tier} tier) can now sign in with ${data.user.wallet_id}.`);
    } catch (err) {
      setError(asFailure(err));
      setPin("");
      setPending(false);
    }
  }

  const e = error?.fields ?? {};
  return (
    <Panel title="Open an account" className="mb-5">
      <form onSubmit={save} noValidate className="grid gap-4">
        <ErrorNotice error={error} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Role" value={f.role} onChange={(x) => set("role")(x.target.value)} options={[...["agent", "merchant", "seller", "customer"].map((r) => ({ value: r, label: humanize(r) })), ...(canOpenOpsDesk ? [{ value: "admin", label: "Ops desk (admin)" }] : [])]} error={e.role} />
          <Field label="Wallet id" hint="11 digits, starts with 013–019" inputMode="numeric" value={f.wallet_id} onChange={(x) => set("wallet_id")(x.target.value.replace(/\D/g, "").slice(0, 11))} error={e.wallet_id} />
          <Field label="Name" hint="A trading name for agents, shops and sellers" value={f.name} onChange={(x) => set("name")(x.target.value.slice(0, 80))} error={e.name} />
          <SelectField label="City" value={f.city} onChange={(x) => set("city")(x.target.value)} options={CITIES.map((c) => ({ value: c, label: c }))} error={e.city} />
          <Field label="NID (invented)" hint="Never a real NID; only a masked form is kept" inputMode="numeric" value={f.nid} onChange={(x) => set("nid")(x.target.value.replace(/\D/g, "").slice(0, 17))} error={e.nid} />
          <PinField label="First PIN" hint="4 or 5 digits; give it to the person" value={pin} onChange={setPin} error={e.pin} autoComplete="new-password" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" pending={pending}>
            Open the account
          </Button>
          <Button variant="quiet" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
