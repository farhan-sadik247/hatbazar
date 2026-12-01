import type { Metadata, Viewport } from "next";
import { Anek_Bangla } from "next/font/google";
import { SiteHeader } from "@/frontend/components/site-header";
import { SiteFooter } from "@/frontend/components/site-footer";
import { SessionProvider } from "@/frontend/lib/session";
import { BottomNav } from "@/frontend/components/bottom-nav";
import "./globals.css";

// One family for Bangla and Latin. The wdth axis gives the condensed headings and money.
const anek = Anek_Bangla({
  subsets: ["bengali", "latin"],
  axes: ["wdth"],
  variable: "--font-anek",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Hatbazar: wallet, shop and bazar on test money",
    template: "%s | Hatbazar",
  },
  description:
    "Hatbazar is a fictional wallet, merchant QR, online store and escrow marketplace built for ITS 501. Test money only.",
  applicationName: "Hatbazar",
};

export const viewport: Viewport = {
  themeColor: "#2b3baa",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anek.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="absolute -left-[9999px] top-2 z-10 rounded-lg bg-ink px-4 py-2 text-white focus:left-2"
        >
          Skip to content
        </a>
        <SessionProvider>
          <SiteHeader />
          <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pb-16 pt-8">
            {children}
          </main>
          <SiteFooter />
          <BottomNav />
        </SessionProvider>
      </body>
    </html>
  );
}
