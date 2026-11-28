import type { Metadata, Viewport } from "next";
import "./globals.css";

// Every page reads cookies or the database: render per request (also keeps
// `next build` independent of a database).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Crusher Life", template: "%s | Crusher Life" },
  description: "Crusher parts on the shelf, priced in the open. Machines sold and repaired. Failures engineered out.",
  icons: { icon: "/brand/mark.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0b0d10",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-carbon text-ice">{children}</body>
    </html>
  );
}
