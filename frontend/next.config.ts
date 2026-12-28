import type { NextConfig } from "next";

// Set by scripts/phone.sh. The phone can't reach the API directly, because the
// API only listens on this computer. Instead the frontend passes /backend/*
// on to it, so the API and database stay closed to the network.
const phoneMode = process.env.NEXT_PUBLIC_PHONE_MODE === "1";

const nextConfig: NextConfig = phoneMode
  ? {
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
    }
  : {};

export default nextConfig;
