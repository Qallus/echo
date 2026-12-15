import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  // Design's print PDFs: pdfkit reads its font metrics from disk at run time.
  serverExternalPackages: ["pdfkit", "svg-to-pdfkit"],
  outputFileTracingIncludes: { "/api/creative/print": ["./node_modules/pdfkit/js/data/**"] },
  // Upgraded for a security advisory with `next upgrade --agent=security`.
  experimental: { agentUpgrade: "security" },
  // /support is the support link on receipts and in Stripe; help lives on Contact.
  async redirects() {
    return [
      { source: "/support", destination: "/contact", permanent: false },
      // Recording Studio was renamed Sound Studio.
      { source: "/recording-studio", destination: "/sound-studio", permanent: true },
    ];
  },
};

export default nextConfig;
