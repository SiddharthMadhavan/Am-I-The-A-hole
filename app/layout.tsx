import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Wright’s Office", description: "Read your conversation in Wright’s office and bring the verified messages to court." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><head><link rel="preload" href="/assets/pc/fonts/ShipporiMincho-SemiBold.ttf" as="font" type="font/ttf" crossOrigin="anonymous"/></head><body>{children}</body></html>;
}
