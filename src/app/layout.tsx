import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PASTYN — Business Intelligence",
  description:
    "PASTYN turns business data into clear problems, evidence, decisions and actionable plans.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
