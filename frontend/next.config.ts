import type { NextConfig } from "next";

const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
const isProduction = process.env.NODE_ENV === "production";

// The login token lives in localStorage, so the main defense against a
// script stealing it is not running untrusted scripts at all. This policy
// only allows code from this site and network calls to this site and the API.
// Next.js needs 'unsafe-inline' for its own inline bootstrap scripts, and
// the dev server additionally needs 'unsafe-eval' for hot reloading.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${new URL(apiUrl).origin}${isProduction ? "" : " ws:"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
];

// Set by scripts/phone.sh. The phone can't reach the API directly, because the
// API only listens on this computer. Instead the frontend passes /backend/*
// on to it, so the API and database stay closed to the network.
const phoneMode = process.env.NEXT_PUBLIC_PHONE_MODE === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  ...(phoneMode && {
    // The API's list routes end in a slash. Keep it, or every call redirects.
    skipTrailingSlashRedirect: true,
    async rewrites() {
      return [
        {
          source: "/backend/:path*/",
          destination: "http://127.0.0.1:8000/:path*/",
        },
        {
          source: "/backend/:path*",
          destination: "http://127.0.0.1:8000/:path*",
        },
      ];
    },
  }),
};

export default nextConfig;
