"use client";

// /app: how to put Hatbazar on a phone's home screen (docs/STACK.md §7). A QR of this page for
// opening it on the phone, the Install button where the browser offers one, and the steps for
// Android and iPhone. It also says how this tab is recorded (channel app or web), because that is
// what the export's channel column will show for payments made here.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, MonitorSmartphone, Share, SquarePlus } from "lucide-react";
import { currentChannel, isStandalone, useInstallPrompt, type Channel } from "@/frontend/lib/pwa";
import { PageHeader, Panel } from "@/frontend/components/ui/layout";
import { Button, LinkButton } from "@/frontend/components/ui/button";
import { Notice } from "@/frontend/components/ui/notice";
import { Skeleton } from "@/frontend/components/ui/loading";

// Browser-only values (none on the server render): read through useSyncExternalStore.
const noSubscribe = () => () => {};
function useBrowserValue<T>(read: () => T, onServer: T): T {
  return useSyncExternalStore(noSubscribe, read, () => onServer);
}

export function AppInstall() {
  const [qr, setQr] = useState<string | null>(null);
  const link = useBrowserValue(() => `${location.origin}/app`, "");
  const channel = useBrowserValue<Channel | null>(currentChannel, null);
  const installed = useBrowserValue(isStandalone, false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const { canInstall, install } = useInstallPrompt();

  useEffect(() => {
    if (!link) return;
    // qrcode is only needed here, so it loads with this page.
    import("qrcode")
      .then((QR) => QR.toString(link, { type: "svg", margin: 1, color: { dark: "#15172e", light: "#ffffff" }, errorCorrectionLevel: "M" }))
      .then((svg) => setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => setQr(null));
  }, [link]);

  return (
    <div>
      <PageHeader
        kicker="HatPay on your phone"
        title="Install the app"
        lead="Hatbazar installs from the browser: no app store. It opens full screen from your home screen, and payments made there are recorded as the app."
      />

      {installed ? (
        <Notice tone="ok" title="You are using the installed app" className="mb-6 max-w-2xl">
          Payments from here are recorded with channel app.
        </Notice>
      ) : (
        canInstall && (
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <Button
              icon={<Download aria-hidden size={18} strokeWidth={1.75} />}
              onClick={async () => {
                const r = await install();
                setOutcome(r === "accepted" ? "Installed. Open Hatbazar from your home screen or app list." : r === "dismissed" ? "Not installed. You can install it any time from here." : null);
              }}
            >
              Install Hatbazar
            </Button>
            <span className="text-sm text-ink-3">Your browser offers it directly.</span>
          </div>
        )
      )}
      {outcome && (
        <Notice tone="info" className="mb-6 max-w-2xl">
          {outcome}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <Panel>
          <p className="font-semibold">Open this page on your phone</p>
          <p className="mt-1 text-sm text-ink-2">Scan with the phone&apos;s camera, then follow the steps for your phone.</p>
          <div className="mx-auto mt-4 aspect-square w-full max-w-56 theme-light rounded-field border border-line bg-white p-2">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URI made on this page
              <img src={qr} alt={`QR code for ${link}`} className="size-full" />
            ) : (
              <Skeleton className="size-full" />
            )}
          </div>
          <p className="stretch-semi mt-3 break-all text-center text-[13px] text-ink-3">{link || " "}</p>
        </Panel>

        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Android (Chrome)">
            <ol className="grid list-decimal gap-2 pl-5 text-[15px]">
              <li>Open this page in Chrome.</li>
              <li>
                Tap <b>Install Hatbazar</b> above, or the menu <span aria-label="three dots">⋮</span> and then <b>Install app</b> (sometimes <b>Add to Home screen</b>).
              </li>
              <li>Open Hatbazar from your home screen or app list.</li>
            </ol>
          </Panel>
          <Panel title="iPhone (Safari)">
            <ol className="grid list-decimal gap-2 pl-5 text-[15px]">
              <li>Open this page in Safari.</li>
              <li className="flex-wrap">
                Tap <Share aria-label="Share" size={16} strokeWidth={1.75} className="mx-0.5 inline -translate-y-px" /> <b>Share</b>, then{" "}
                <SquarePlus aria-label="Add" size={16} strokeWidth={1.75} className="mx-0.5 inline -translate-y-px" /> <b>Add to Home Screen</b>.
              </li>
              <li>Tap <b>Add</b>, then open Hatbazar from your home screen.</li>
            </ol>
          </Panel>
          <Panel className="md:col-span-2">
            <div className="flex flex-wrap items-start gap-3">
              <MonitorSmartphone aria-hidden size={22} strokeWidth={1.75} className="mt-0.5 text-neel" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">How this tab is recorded</p>
                <p className="text-sm text-ink-2">
                  {channel === null
                    ? "Checking…"
                    : channel === "app"
                      ? "As the app: payments from here carry channel app in the export."
                      : "As the website: payments from this browser tab carry channel web in the export. From the installed app they carry app."}
                </p>
              </div>
              <LinkButton href="/wallet" variant="quiet" size="sm">
                Go to your wallet
              </LinkButton>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
