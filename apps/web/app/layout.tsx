import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { connection } from "next/server";
import { t } from "@/lib/messages";
import "./globals.css";

// next/font downloads the files when the app is built and serves them from this site.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: t("app.name"),
  description: t("app.description"),
  // Everything here is private or behind an invite.
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: t("app.name"), statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#FFFFFF", viewportFit: "cover" };

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The nonce of the content security policy is new for every request.
  await connection();
  return (
    <html lang="en" className={geist.variable}>
      <body className="bg-bg font-sans text-body text-ink antialiased">{children}</body>
    </html>
  );
}
