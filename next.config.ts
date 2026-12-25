import type { NextConfig } from "next";
import { execSync } from "node:child_process";

const dev = process.env.NODE_ENV !== "production";

function buildId(): string {
  try {
    const sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    return `${sha}-${Date.now().toString(36)}`;
  } catch {
    return Date.now().toString(36);
  }
}
// The config is loaded more than once during a build, so keep the first answer.
const id = (process.env.EXTRANOD_BUILD_ID ??= buildId());

const csp = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // A private link is as good as a key, so keep it out of the log.
  logging: { incomingRequests: { ignore: [/\/a\//] } },
  serverExternalPackages: ["better-sqlite3", "sharp"],
  // Lets a phone on the same network load the development build.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  generateBuildId: async () => id,
  env: { NEXT_PUBLIC_BUILD_ID: id },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
      {
        source: "/a/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};
export default config;
