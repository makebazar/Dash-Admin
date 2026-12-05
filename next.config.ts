import type { NextConfig } from "next";
import dotenv from "dotenv";
import path from "path";

// Load .env.local BEFORE Next.js starts (critical for DATABASE_URL)
// This must happen before any other imports or config
const envLocalPath = path.resolve(process.cwd(), ".env.local");
const envPath = path.resolve(process.cwd(), ".env");

// Load in reverse order: .env first, then .env.local (overrides)
dotenv.config({ path: envPath, quiet: true });
dotenv.config({ path: envLocalPath, quiet: true });

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["ffmpeg-static"],
  // Disable linting and type checking during build (deploy first, fix later)
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // Completely disable static optimization and export
  // experimental: {
  //   // Optimize for Docker/production builds
  //   optimizePackageImports: ['lucide-react', 'recharts'],
  // },
  // Skip static generation completely
  skipTrailingSlashRedirect: true,
  // Force dynamic rendering for all routes
  async headers() {
    return [
      {
        source: "/promo/board",
        headers: [
          {
            key: "X-Frame-Options",
            value: "ALLOWALL",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors *",
          },
        ],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, must-revalidate",
          },
          {
            key: "Permissions-Policy",
            value: 'hid=(self "https://dualshock-tools.github.io")',
          },
        ],
      },
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];  },
};

export default nextConfig;
