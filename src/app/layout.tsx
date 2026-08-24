import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SolveX — Problem Processing System",
  description:
    "Give SolveX a real problem. It classifies it, plans the work, generates competing hypotheses, gathers evidence, tests solutions and returns an actionable plan.",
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
