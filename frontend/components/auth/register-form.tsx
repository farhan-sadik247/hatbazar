"use client";

// Register: opens a customer wallet with mock e-KYC (POST /api/v1/auth/register).
// The server checks every field and returns all mistakes at once; each goes under its input.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { CITIES, safeNext } from "@/frontend/lib/constants";
import { walletId as fmtWallet } from "@/frontend/lib/format";
import type { Me } from "@/frontend/lib/session";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { CheckField, Field, PinField, SelectField } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { Panel } from "@/frontend/components/ui/layout";

type Form = { wallet_id: string; name: string; city: string; nid: string };

export function RegisterForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [form, setForm] = useState<Form>({ wallet_id: "", name: "", city: "Dhaka", nid: "" });
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [opened, setOpened] = useState<Me | null>(null);

  const set = (k: keyof Form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { data } = await api<{ user: Me }>("/api/v1/auth/register", {
        body: { ...form, pin, pin_confirm: pinConfirm, consent },
      });
      setOpened(data.user);
    } catch (err) {
      setError(asFailure(err));
    } finally {
      // Keep everything the user typed except the PINs (DESIGN.md §6).
      setPin("");
      setPinConfirm("");
      setPending(false);
    }
  }

  if (opened) {
    const login = `/login?wallet=${opened.wallet_id}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
    return (
      <div className="max-w-xl">
        <Notice tone="ok" title="Wallet opened">
          {opened.name}, wallet {fmtWallet(opened.wallet_id)}, {opened.city}.
        </Notice>
        <Panel className="mt-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
            <dt className="text-ink-3">Tier</dt>
            <dd className="font-semibold">{opened.tier === "full" ? "Full" : "Basic"}</dd>
            <dt className="text-ink-3">ID on file</dt>
            <dd className="stretch-semi font-semibold tracking-[0.04em]">{opened.masked_id ?? "–"}</dd>
          </dl>
          {opened.tier !== "full" && <p className="mt-3 text-sm text-ink-2">The e-KYC check was a partial match, so this wallet has the basic tier and lower sending limits.</p>}
        </Panel>
        <div className="mt-5">
          <LinkButton href={login}>Sign in to your wallet</LinkButton>
        </div>
      </div>
    );
  }

  const f = error?.fields ?? {};

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,30rem)_minmax(0,22rem)] lg:justify-between">
      <section aria-labelledby="register-title">
        <p className="mb-1 text-sm font-semibold text-ink-3">Hatbazar · HatPay</p>
        <h1 id="register-title" className="text-5xl font-bold">
          Open a wallet
        </h1>
        <p className="mt-2 text-ink-2">A customer wallet on test money. The ID check is a mock: use an invented NID.</p>

        <ErrorNotice error={error} className="mt-5" />

        <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
          <Field
            label="Wallet id"
            hint="Your mobile number: 11 digits, starts with 013–019"
            inputMode="numeric"
            autoComplete="tel-national"
            value={form.wallet_id}
            onChange={(e) => set("wallet_id")(e.target.value.replace(/\D/g, "").slice(0, 11))}
            error={f.wallet_id}
          />
          <Field label="Full name" hint="3 to 80 letters" autoComplete="name" value={form.name} onChange={(e) => set("name")(e.target.value)} error={f.name} maxLength={80} />
          <SelectField label="City" value={form.city} onChange={(e) => set("city")(e.target.value)} options={CITIES.map((c) => ({ value: c, label: c }))} error={f.city} />
          <Field
            label="NID (invented)"
            hint="10, 13 or 17 digits. Never a real NID. Only a masked form is ever shown."
            inputMode="numeric"
            autoComplete="off"
            value={form.nid}
            onChange={(e) => set("nid")(e.target.value.replace(/\D/g, "").slice(0, 17))}
            error={f.nid}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <PinField label="Choose a PIN" hint="4 or 5 digits" value={pin} onChange={setPin} error={f.pin} autoComplete="new-password" />
            <PinField label="Repeat the PIN" value={pinConfirm} onChange={setPinConfirm} error={f.pin_confirm} autoComplete="new-password" />
          </div>
          <CheckField
            label="I agree that Hatbazar checks this invented NID with the mock e-KYC service and keeps only a masked form of it."
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            error={f.consent}
          />
          <Button type="submit" pending={pending} icon={<ShieldCheck aria-hidden size={18} strokeWidth={1.75} />}>
            Open my wallet
          </Button>
          <p className="text-sm text-ink-2">
            Already have a wallet? <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>Sign in</Link>
          </p>
        </form>
      </section>

      <aside className="h-fit rounded-[18px] border border-line bg-surface p-5 text-sm text-ink-2">
        <h2 className="text-[19px] font-semibold text-ink">How the mock ID check works</h2>
        <ul className="mt-3 grid gap-2">
          <li>
            Any invented NID → <b className="text-ink">full tier</b>.
          </li>
          <li>
            Ending in <b className="stretch-semi text-ink">00</b> → partial match, <b className="text-ink">basic tier</b> (lower limits).
          </li>
          <li>
            Ending in <b className="stretch-semi text-ink">13</b> → refused by the sanction check; no wallet opens.
          </li>
        </ul>
        <p className="mt-3">Agents, shops, Bazar sellers and the ops desk are opened by the ops desk, not here.</p>
      </aside>
    </div>
  );
}
