import type { Metadata } from "next";
import Script from "next/script";
import { Caveat, Geist, Geist_Mono, Press_Start_2P } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "@/lib/config";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
// The landing page's retro dialogue box, name tag, and button only.
const pixel = Press_Start_2P({ variable: "--font-pixel", weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  // Makes canonical, Open Graph and share-image URLs absolute.
  metadataBase: new URL(SITE_URL),
  title: "Unnepo — Apply in minutes. Then actually hear back.",
  description: "A free Chrome extension that fills internship and job applications, then finds the right people at each company and writes each one a short, tailored email.",
};

// Trybe attribution pixel (custom domain track.unnepo.com).
const TRYBE_PIXEL = `(function(w,d,p,s,u,pl,at){
  w._trybe = w._trybe || { pixelCode: p, storeId: s, platform: pl, autoTracking: at, customDomain: "track.unnepo.com", serviceUrl: "https://prod-trybe-platform-6mi3j.ondigitalocean.app/attribution" };
  var script = d.createElement('script');
  script.src = u + '/pixel.js';
  script.async = true;
  script.setAttribute('data-pixel-code', p);
  script.setAttribute('data-store-id', s);
  script.setAttribute('data-platform', pl);
  script.setAttribute('data-auto-tracking', at);
  d.head.appendChild(script);
})(window, document, "px_94ed9208eb4e", "29af5ccd-5ca1-4b09-b368-bcbf9ac7647c", "https://track.unnepo.com", "CUSTOM", "false");`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${caveat.variable} ${pixel.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg text-ink">
        {children}
        <Script id="trybe-pixel" strategy="afterInteractive">{TRYBE_PIXEL}</Script>
      </body>
    </html>
  );
}
