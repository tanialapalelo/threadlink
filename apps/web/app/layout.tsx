import type { Metadata } from "next";
import { Fraunces, Instrument_Sans } from "next/font/google";
import { t } from "@/lib/messages";
import "./globals.css";

// next/font downloads the files when the app is built and serves them from this site.
const fraunces = Fraunces({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-fraunces" });
const instrumentSans = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-instrument-sans" });

export const metadata: Metadata = {
  title: t("app.name"),
  description: t("app.description"),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${instrumentSans.variable}`}>
      <body className="bg-bg font-sans text-body text-ink antialiased">{children}</body>
    </html>
  );
}
