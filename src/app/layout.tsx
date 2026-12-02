import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const monaSans = localFont({
  src: "./fonts/mona-sans-var.woff2",
  variable: "--font-mona",
  display: "swap",
});

const SITE_URL = "https://www.magxtv.click";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "MAGXTV — Live Sports Broadcast, Schedule & Auto Match Alerts",
    template: "%s — MAGXTV",
  },
  description:
    "Live sports broadcast and match coverage. Follow live scores, browse the full schedule and get automatic alerts on your devices 30 minutes before kickoff and the moment a match goes live.",
  applicationName: "MAGXTV",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MAGXTV",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "MAGXTV.CLICK",
    title: "MAGXTV — Live Sports Broadcast & Auto Match Alerts",
    description:
      "Real matches, live action every moment. Automatic push alerts 30 minutes before kickoff and the moment your match goes live.",
    url: SITE_URL,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0a0e12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${monaSans.variable} min-h-screen bg-background font-sans text-foreground antialiased`}>
        {children}
      </body>
    </html>
  );
}
