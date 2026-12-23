import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ThreadLink",
  description: "A shared inbox for the links you send each other",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
