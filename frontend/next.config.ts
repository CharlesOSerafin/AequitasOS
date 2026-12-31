import type { NextConfig } from "next";

// Where the API runs, as seen from this server. Browsers never contact it
// directly: they call /backend/* here, and this server passes the call on.
const backendUrl = process.env.BACKEND_URL || "http://127.0.0.1:8000";
const isProduction = process.env.NODE_ENV === "production";

// Only run code from this site, and only send data to this site. The login is
// in a cookie that scripts can't read, and this keeps out scripts that might
// act as the user anyway. Next.js needs 'unsafe-inline' for its own inline
// bootstrap scripts, and the dev server needs 'unsafe-eval' for hot reloading.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isProduction ? "" : " ws:"}`,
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

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Don't add an AGENTS.md file to the project on `npm run dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Where these pages were before, for bookmarks and open tabs.
  async redirects() {
    return [
      { source: "/dashboard", destination: "/today", permanent: false },
      { source: "/workouts", destination: "/log", permanent: false },
      { source: "/goals", destination: "/progress", permanent: false },
    ];
  },
  // The API's list routes end in a slash. Keep it, or every call redirects.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/backend/:path*/", destination: `${backendUrl}/:path*/` },
      { source: "/backend/:path*", destination: `${backendUrl}/:path*` },
    ];
  },
};

export default nextConfig;
