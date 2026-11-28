import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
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
      <body className="flex min-h-dvh flex-col bg-carbon text-ice">
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-cobalt focus:px-3 focus:py-2">
          Skip to content
        </a>
        <SiteHeader />
        <div id="content" className="flex-1">
          {children}
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
