import type { Metadata } from "next";
import { AppInstall } from "@/frontend/components/app-install";

export const metadata: Metadata = { title: "Install the app" };

// Public: anyone can install the app, signed in or not.
export default function InstallPage() {
  return <AppInstall />;
}
