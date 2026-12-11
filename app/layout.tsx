import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Evidence Desk — Conversation reconstruction", description: "Private conversation reconstruction and verification." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
