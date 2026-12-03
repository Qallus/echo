import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ThemeProvider } from "@/components/theme";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorker } from "@/components/shell/service-worker";
import { INSTALL_SCRIPT } from "@/components/shell/install-store";
import { COMPANY } from "@/lib/company";
import "./globals.css";


export const metadata: Metadata = {
  // Makes canonical links and share images absolute (https://redial.si/...).
  metadataBase: new URL(COMPANY.site),
  title: "Redial",
  description: "Your AI phone assistant answers, screens and records your calls. Echo turns every call and meeting into transcripts, summaries and action items.",
  applicationName: "Redial",
  // iPhone and iPad: Add to Home Screen opens full screen, named Redial (icon: app/apple-icon.png).
  appleWebApp: { capable: true, title: "Redial", statusBarStyle: "default" },
  // Link previews on Facebook, LinkedIn, X, iMessage and Slack. The image is
  // app/(marketing)/opengraph-image.tsx; previews show each page's own title.
  openGraph: { siteName: "Redial", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};

// viewportFit cover: lets the sticky bars use the safe-area insets on notched phones.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: next-themes sets the class before React hydrates.
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* Catches the browser's install offer, which can come before React loads. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
