"use client";

// Change PIN while signed in: the current PIN, then the new one twice. Shared by every profile page.
// A wrong current PIN counts toward the same wrong-PIN limits as sign-in. PINs are cleared after sending.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { api, asFailure, type ApiFailure } from "@/frontend/lib/api";
import { Panel } from "@/frontend/components/ui/layout";
import { Button } from "@/frontend/components/ui/button";
import { PinField } from "@/frontend/components/ui/field";
import { ErrorNotice, Notice } from "@/frontend/components/ui/notice";

export function ChangePinForm() {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPinConfirm, setNewPinConfirm] = useState("");
  const [error, setError] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await api("/api/v1/me/pin", { body: { pin, new_pin: newPin, new_pin_confirm: newPinConfirm } });
      setDone(true);
      setOpen(false);
    } catch (err) {
      setError(asFailure(err));
    } finally {
      // The PIN is never kept after it is sent (DESIGN.md §6).
      setPin("");
      setNewPin("");
      setNewPinConfirm("");
      setPending(false);
    }
  }

  // Field-level problems go under their fields; anything else (such as too many tries) at the top.
  const fieldError = error && Object.keys(error.fields).length > 0;

  return (
    <Panel title="PIN" className="mt-5">
      {done && (
        <Notice tone="ok" className="mb-4">
          PIN changed. Use the new PIN from now on, to sign in and to pay.
        </Notice>
      )}
      {!open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px] text-ink-2">Your PIN signs you in and confirms every payment.</p>
          <Button
            variant="quiet"
            size="sm"
            icon={<KeyRound aria-hidden size={16} strokeWidth={1.75} />}
            onClick={() => {
              setOpen(true);
              setDone(false);
              setError(null);
            }}
          >
            Change PIN
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          {!fieldError && <ErrorNotice error={error} />}
          <PinField autoFocus label="Current PIN" value={pin} onChange={setPin} error={error?.fields.pin} autoComplete="current-password" required />
          <PinField label="New PIN" hint="4 or 5 digits, different from the current one." value={newPin} onChange={setNewPin} error={error?.fields.new_pin} autoComplete="new-password" required />
          <PinField label="New PIN again" value={newPinConfirm} onChange={setNewPinConfirm} error={error?.fields.new_pin_confirm} autoComplete="new-password" required />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" pending={pending} disabled={pin.length < 4 || newPin.length < 4 || newPinConfirm.length < 4}>
              Save new PIN
            </Button>
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setError(null);
                setPin("");
                setNewPin("");
                setNewPinConfirm("");
              }}
            >
              Cancel
            </Button>
          </div>
          <p className="text-[13px] text-ink-3">
            Forgot the current PIN? Sign out and use <Link href="/login/forgot-pin">Forgot your PIN?</Link> on the sign-in page.
          </p>
        </form>
      )}
    </Panel>
  );
}
