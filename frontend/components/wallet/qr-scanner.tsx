"use client";

// The in-app scanner on "Pay a shop" (DESIGN.md Q1: "Scanning fills the shop code; typing is
// the fallback when the camera is not allowed"). It only reads the shop code and the optional
// amount from the QR (frontend/lib/qr-scan.ts) and hands them to the form; the person still
// gets the server's fee and total, then the PIN screen.
//
// Decoding: the browser's own BarcodeDetector where it reads QR codes (Chrome on Android,
// macOS), otherwise jsQR, loaded only when the scanner opens. Frames never leave the phone.
// The camera stops as soon as a shop QR is read, on close, and when the page is left.

import { useEffect, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { parseShopQr, type ShopQr } from "@/frontend/lib/qr-scan";
import { Button } from "@/frontend/components/ui/button";
import { Notice } from "@/frontend/components/ui/notice";

type Status = "starting" | "scanning" | "denied" | "no_camera" | "insecure" | "failed";

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type DetectorClass = { new (opts: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

/** Reads one frame; returns the QR's text or null. */
type Reader = (video: HTMLVideoElement) => Promise<string | null>;

const EVERY_MS = 150;
const MAX_SIDE = 720; // frames are scaled down before jsQR reads them: quicker on phones

async function makeReader(): Promise<Reader> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      if ((await Native.getSupportedFormats()).includes("qr_code")) {
        const detector = new Native({ formats: ["qr_code"] });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
      }
    } catch {
      // Present but unusable (some desktop builds): fall through to jsQR.
    }
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!ctx || !w || !h) return null;
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  };
}

function cameraProblem(err: unknown): Status {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_camera";
  return "failed";
}

const PROBLEM: Record<Exclude<Status, "starting" | "scanning">, { title: string; text: string }> = {
  denied: { title: "Camera not allowed", text: "Allow the camera for this site in the browser settings, or type the shop code below." },
  no_camera: { title: "No camera found", text: "Type the shop code from the QR card below." },
  insecure: { title: "The camera needs a secure link", text: "Open Hatbazar over https (or on this computer at localhost) to scan. Type the shop code below." },
  failed: { title: "The camera did not start", text: "It may be in use by another app. Type the shop code below." },
};

export function QrScanner({ onScan, onClose }: { onScan: (qr: ShopQr) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [status, setStatus] = useState<Status>("starting");
  const [notShop, setNotShop] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setStatus("insecure");
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoRef.current;
        if (!video) return stop();
        video.srcObject = s;
        await video.play();
        const read = await makeReader();
        if (stopped) return;
        setStatus("scanning");

        const tick = async () => {
          if (stopped) return;
          let text: string | null = null;
          try {
            text = await read(video);
          } catch {
            // A frame that could not be read: try the next one.
          }
          if (stopped) return;
          if (text) {
            const qr = parseShopQr(text);
            if (qr) {
              stop();
              onScanRef.current(qr);
              return;
            }
            setNotShop(true);
          }
          timer = setTimeout(tick, EVERY_MS);
        };
        tick();
      } catch (err) {
        if (stopped) return;
        stop();
        setStatus(cameraProblem(err));
      }
    }

    start();
    return stop;
  }, []);

  if (status !== "starting" && status !== "scanning") {
    const p = PROBLEM[status];
    return (
      <div className="grid gap-2">
        <Notice tone="error" title={p.title}>
          {p.text}
        </Notice>
        <Button variant="quiet" size="sm" className="justify-self-start" onClick={onClose}>
          Close the scanner
        </Button>
      </div>
    );
  }

  return (
    <section aria-label="Scan the shop's QR" className="grid gap-3">
      <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-card bg-ink-fill">
        <video ref={videoRef} muted playsInline aria-hidden className="h-full w-full object-cover" />
        {/* Corner marks: where to hold the QR. */}
        <div aria-hidden className="pointer-events-none absolute inset-[14%]">
          <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-lg border-l-4 border-t-4 border-white" />
          <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-lg border-r-4 border-t-4 border-white" />
          <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-lg border-b-4 border-l-4 border-white" />
          <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-lg border-b-4 border-r-4 border-white" />
        </div>
        {status === "starting" && <p className="absolute inset-x-0 bottom-4 text-center text-sm font-medium text-white">Starting the camera…</p>}
      </div>
      <p role="status" className="flex items-center justify-center gap-1.5 text-center text-sm text-ink-2">
        <ScanLine aria-hidden size={16} strokeWidth={1.75} />
        {notShop ? "That QR is not a HatPay shop. Point at the shop's QR card." : "Point the camera at the shop's QR card."}
      </p>
      <Button variant="quiet" size="sm" className="justify-self-center" onClick={onClose} icon={<X aria-hidden size={16} strokeWidth={1.75} />}>
        Type the code instead
      </Button>
    </section>
  );
}
