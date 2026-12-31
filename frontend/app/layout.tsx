import type { Metadata, Viewport } from "next";
import { NAME, TAGLINE } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: NAME,
  description: `${NAME}: ${TAGLINE}`,
};

// Lets pages run behind the iPhone's home bar. What sits at the bottom adds
// safe-area-inset-bottom to stay clear of it.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
