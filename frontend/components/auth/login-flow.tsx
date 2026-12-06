"use client";

// W1 + W2: sign in with the PIN on its own step, then the one-time code (DESIGN.md §4).
// The server holds the half-finished sign-in in the session cookie; this screen only
// keeps what is needed to draw the two steps. The code is never stored anywhere.

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, RotateCcw } from "lucide-react";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { accountLabel, homeFor, useSession, type Me } from "@/frontend/lib/session";
import { safeNext } from "@/frontend/lib/constants";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Field, PinField } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";
import { MockSms } from "@/frontend/components/ui/mock-sms";
import { Steps } from "@/frontend/components/ui/steps";
import { Loading } from "@/frontend/components/ui/loading";
import { TestAccounts } from "./test-accounts";

type LoginAnswer = { status: "otp_required"; expires_in: number; mock_sms?: { otp: string; note: string } };
type VerifyAnswer = { status: "signed_in"; user: Me };

const STEPS = ["Wallet and PIN", "One-time code", "Signed in"];

export function LoginFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { me, status, refresh, signOut } = useSession();

  const [step, setStep] = useState<"pin" | "code">("pin");
  const [wallet, setWallet] = useState(params.get("wallet")?.replace(/\D/g, "").slice(0, 11) ?? "");
  const [pin, setPin] = useState("");
  const [otp, setOtp] = useState("");
  const [sms, setSms] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState<"login" | "verify" | "resend" | null>(null);
  const [done, setDone] = useState(false);
  function startOver(message: string) {
    setStep("pin");
    setOtp("");
    setSms(null);
    setExpiresAt(null);
    setInfo(message);
  }

  function gotCode(a: LoginAnswer) {
    setSms(a.mock_sms?.otp ?? null);
    setExpiresAt(Date.now() + a.expires_in * 1000);
    setOtp("");
  }

  async function submitPin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending("login");
    try {
      const { data } = await api<LoginAnswer>("/api/v1/auth/login", { body: { wallet_id: wallet, pin } });
      gotCode(data);
      setStep("code");
    } catch (err) {
      setError(asFailure(err));
    } finally {
      // The PIN is never kept after it is sent (DESIGN.md §6: forms keep input, except PIN fields).
      setPin("");
      setPending(null);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending("verify");
    try {
      const { data } = await api<VerifyAnswer>("/api/v1/auth/verify-otp", { body: { otp } });
      setDone(true);
      await refresh();
      router.replace(next ?? homeFor(data.user.role));
    } catch (err) {
      const f = asFailure(err);
      if (f.code === "otp_expired" || f.code === "no_login_in_progress") startOver(f.message);
      else setError(f);
      setOtp("");
      setPending(null);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    setPending("resend");
    try {
      const { data } = await api<LoginAnswer>("/api/v1/auth/resend-otp", { method: "POST" });
      gotCode(data);
      setInfo("A new code is on its way. Earlier codes no longer work.");
    } catch (err) {
      const f = asFailure(err);
      if (f.code === "too_many_codes" || f.code === "no_login_in_progress") startOver(f.message);
      else setError(f);
    } finally {
      setPending(null);
    }
  }

  // Already signed in (and not in the middle of this flow): offer the way in or out.
  if (status === "loading") return <Loading label="Checking who is signed in" />;
  if (me && !done && step === "pin") {
    return (
      <div className="max-w-xl">
        <Notice tone="info" title={`You are signed in as ${me.name}`}>
          {accountLabel(me)}, wallet {me.wallet_id}.
        </Notice>
        <div className="mt-4 flex flex-wrap gap-2">
          <LinkButton href={next ?? homeFor(me.role)}>Go to your page</LinkButton>
          <Button variant="quiet" onClick={() => void signOut()}>
            Sign out and use another wallet
          </Button>
        </div>
      </div>
    );
  }

  // A wrong code is shown under the code field; everything else at the top (field details under each field).
  const otpError = error?.code === "otp_invalid" ? error.message : error?.fields.otp;
  const topError = error?.code === "otp_invalid" ? null : error;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,28rem)_minmax(0,24rem)] lg:justify-between">
      <section aria-labelledby="signin-title">
        <p className="mb-1 text-sm font-semibold text-ink-3">Hatbazar · HatPay</p>
        <h1 id="signin-title" className="text-5xl font-bold">
          {step === "pin" ? "Sign in" : "Enter the code"}
        </h1>
        <p className="mt-2 text-ink-2">
          {step === "pin" ? "Your wallet id and PIN first. A one-time code comes next." : `We sent a 6-digit code to ${wallet}. It works once and lasts 3 minutes.`}
        </p>

        <div className="mt-6">
          <Steps current={step === "pin" ? 0 : 1} labels={STEPS} />
        </div>

        {info && <Notice tone="info" className="mb-4">{info}</Notice>}
        <ErrorNotice error={topError} className="mb-4" />

        {step === "pin" ? (
          <form onSubmit={submitPin} noValidate className="grid gap-4">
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
            <PinField label="PIN" hint="4 or 5 digits. Never shared, never shown." value={pin} onChange={setPin} error={error?.fields.pin} autoComplete="current-password" required />
            <Button type="submit" pending={pending === "login"} disabled={wallet.length !== 11 || pin.length < 4} icon={<KeyRound aria-hidden size={18} strokeWidth={1.75} />}>
              Continue
            </Button>
            <p className="text-sm text-ink-2">
              <Link href={wallet.length === 11 ? `/login/forgot-pin?wallet=${wallet}` : "/login/forgot-pin"}>Forgot your PIN?</Link>
            </p>
            <p className="text-sm text-ink-2">
              New to HatPay? <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"}>Open a wallet</Link>
            </p>
          </form>
        ) : (
          <form onSubmit={submitCode} noValidate className="grid gap-4">
            {sms && <MockSms code={sms} to={wallet} />}
            <Field
              // The code step replaces the PIN step, so focus moves to the one field there is.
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
            <Button type="submit" pending={pending === "verify" || done} disabled={otp.length !== 6 || pending === "resend"}>
              Sign in
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button variant="quiet" size="sm" onClick={resend} pending={pending === "resend"} disabled={pending === "verify"} icon={<RotateCcw aria-hidden size={16} strokeWidth={1.75} />}>
                Send a new code
              </Button>
              <Button variant="quiet" size="sm" onClick={() => startOver("Enter your wallet id and PIN again.")} disabled={pending !== null}>
                Use a different wallet
              </Button>
            </div>
          </form>
        )}
      </section>

      {step === "pin" && (
        <TestAccounts
          onPick={(id) => {
            setWallet(id);
            setError(null);
          }}
        />
      )}
    </div>
  );
}

/** "Expires in 2:41", counting down from the server's expires_in. Display only. Also used by Forgot PIN. */
export function Countdown({ until }: { until: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!until) return null;
  const left = Math.max(0, Math.round((until - now) / 1000));
  if (left === 0) return <>The code has expired. Send a new code.</>;
  return (
    <>
      Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </>
  );
}
