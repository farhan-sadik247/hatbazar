"use client";

// Forgot PIN, signed out: wallet id + the NID given at sign-up, then the one-time code and the
// new PIN (twice). The server holds the reset in progress in the session cookie, as it does for
// sign-in; this screen only draws the steps. The PIN and the code are never kept after sending.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { useSession } from "@/frontend/lib/session";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Field, PinField } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { MockSms } from "@/frontend/components/ui/mock-sms";
import { Steps } from "@/frontend/components/ui/steps";
import { Countdown } from "./login-flow";

type ForgotAnswer = { status: "otp_required"; expires_in: number; mock_sms?: { otp: string; note: string } };
type ResetAnswer = { status: "pin_reset"; wallet_id: string };

const STEPS = ["Wallet and NID", "Code and new PIN", "PIN reset"];

export function ResetPinFlow() {
  const params = useSearchParams();
  const { me, refresh } = useSession();

  const [step, setStep] = useState<"id" | "code" | "done">("id");
  const [wallet, setWallet] = useState(params.get("wallet")?.replace(/\D/g, "").slice(0, 11) ?? "");
  const [nid, setNid] = useState("");
  const [otp, setOtp] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [sms, setSms] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function startOver(message: string) {
    setStep("id");
    setOtp("");
    setSms(null);
    setExpiresAt(null);
    setInfo(message);
  }

  async function submitId(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending(true);
    try {
      const { data } = await api<ForgotAnswer>("/api/v1/auth/forgot-pin", { body: { wallet_id: wallet, nid } });
      setSms(data.mock_sms?.otp ?? null);
      setExpiresAt(Date.now() + data.expires_in * 1000);
      setOtp("");
      setStep("code");
      // Starting a reset signs this browser out, so the header must stop showing the old account.
      if (me) void refresh();
    } catch (err) {
      setError(asFailure(err));
    } finally {
      setPending(false);
    }
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending(true);
    try {
      await api<ResetAnswer>("/api/v1/auth/reset-pin", { body: { otp, pin, pin_confirm: pinConfirm } });
      setStep("done");
    } catch (err) {
      const f = asFailure(err);
      if (f.code === "otp_expired" || f.code === "no_reset_in_progress") startOver(f.message);
      else setError(f);
      setOtp("");
    } finally {
      // The PIN is never kept after it is sent (DESIGN.md §6).
      setPin("");
      setPinConfirm("");
      setPending(false);
    }
  }

  const otpError = error?.code === "otp_invalid" ? error.message : error?.fields.otp;
  const topError = error?.code === "otp_invalid" ? null : error;

  return (
    <section aria-labelledby="reset-title" className="max-w-md">
      <p className="mb-1 text-sm font-semibold text-ink-3">Hatbazar · HatPay</p>
      <h1 id="reset-title" className="text-5xl font-bold">
        {step === "done" ? "PIN reset" : "Reset your PIN"}
      </h1>
      <p className="mt-2 text-ink-2">
        {step === "id"
          ? "Prove it is your wallet with the NID you gave when you opened it. A one-time code comes next."
          : step === "code"
            ? `We sent a 6-digit code to ${wallet}. Enter it with your new PIN.`
            : "Your new PIN works now. The old one no longer does."}
      </p>

      <div className="mt-6">
        <Steps current={step === "id" ? 0 : step === "code" ? 1 : 2} labels={STEPS} />
      </div>

      {step === "id" && me && (
        <Notice tone="info" className="mb-4">
          You are signed in as {me.name}. Resetting signs you out. If you know your PIN, change it from your profile instead.
        </Notice>
      )}
      {info && <Notice tone="info" className="mb-4">{info}</Notice>}
      <ErrorNotice error={topError} className="mb-4" />

      {step === "id" && (
        <form onSubmit={submitId} noValidate className="grid gap-4">
          <Field
            label="Wallet id"
            hint="11 digits, starts with 01"
            inputMode="numeric"
            autoComplete="username"
            value={wallet}
            onChange={(e) => setWallet(e.target.value.replace(/\D/g, "").slice(0, 11))}
            error={error?.fields.wallet_id}
            required
          />
          <Field
            label="NID"
            hint="The invented NID you gave when the wallet was opened: 10, 13 or 17 digits."
            inputMode="numeric"
            autoComplete="off"
            value={nid}
            onChange={(e) => setNid(e.target.value.replace(/\D/g, "").slice(0, 17))}
            error={error?.fields.nid}
            required
          />
          <Button type="submit" pending={pending} disabled={wallet.length !== 11 || nid.length < 10} icon={<ShieldCheck aria-hidden size={18} strokeWidth={1.75} />}>
            Continue
          </Button>
          <p className="text-sm text-ink-2">
            Remembered it? <Link href={wallet.length === 11 ? `/login?wallet=${wallet}` : "/login"}>Sign in</Link>
          </p>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={submitReset} noValidate className="grid gap-4">
          {sms && <MockSms code={sms} to={wallet} />}
          <Field
            autoFocus
            label="One-time code"
            inputMode="numeric"
            autoComplete="one-time-code"
            big
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            error={otpError}
            hint={<Countdown until={expiresAt} />}
            className="[&_input]:tracking-[0.3em]"
          />
          <PinField label="New PIN" hint="4 or 5 digits. Never shared, never shown." value={pin} onChange={setPin} error={error?.fields.pin} autoComplete="new-password" required />
          <PinField label="New PIN again" value={pinConfirm} onChange={setPinConfirm} error={error?.fields.pin_confirm} autoComplete="new-password" required />
          <Button type="submit" pending={pending} disabled={otp.length !== 6 || pin.length < 4 || pinConfirm.length < 4} icon={<KeyRound aria-hidden size={18} strokeWidth={1.75} />}>
            Reset PIN
          </Button>
          <Button variant="quiet" size="sm" onClick={() => startOver("Enter your wallet id and NID again.")} disabled={pending}>
            Start again
          </Button>
        </form>
      )}

      {step === "done" && (
        <div className="grid gap-4">
          <Notice tone="ok">Sign in with your wallet id and the new PIN.</Notice>
          <LinkButton href={`/login?wallet=${wallet}`} icon={<KeyRound aria-hidden size={18} strokeWidth={1.75} />}>
            Sign in
          </LinkButton>
        </div>
      )}
    </section>
  );
}
