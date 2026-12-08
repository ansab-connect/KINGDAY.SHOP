import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Dev only: lets a second signed-in session (e.g. a test technician) run on
  // 127.0.0.1:3000 alongside the admin on localhost:3000.
  allowedDevOrigins: ["127.0.0.1"],
  // BEST FIT on its own subdomain (bestfit.kingday.in): the host shows the /best-fit pages.
  async rewrites() {
    const host = process.env.NEXT_PUBLIC_BESTFIT_HOST || "bestfit.kingday.in";
    const has = [{ type: "host" as const, value: host }];
    return {
      beforeFiles: [
        { source: "/", destination: "/best-fit", has },
        { source: "/service-centre", destination: "/best-fit/service-centre", has },
        { source: "/contact", destination: "/best-fit/contact", has },
      ],
    };
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // The service worker must always be re-checked so updates reach phones quickly.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  images: {
    // In local development, images load straight from Supabase. Some ISP networks
    // (NAT64/IPv6) make Supabase resolve to addresses the dev optimizer treats as
    // private and refuses. Production uses Cloudflare Images instead.
    unoptimized: process.env.NODE_ENV === "development",
    // Vercel Hobby allows 5,000 image transformations a month, and every distinct
    // (photo, width, format, quality) counts once. Fewer choices = far fewer transformations:
    // WebP only (uploads are already WebP), one quality, and widths no larger than the
    // 1600 px originals. Small thumbnails all share the 128 px size.
    formats: ["image/webp"],
    qualities: [75],
    deviceSizes: [640, 828, 1080, 1600],
    imageSizes: [128, 256, 384],
    // Uploaded photos get new random file names, so a cached copy never goes stale.
    minimumCacheTTL: 2678400, // 31 days
    remotePatterns: [
      // Supabase Storage public buckets (Phase 4)
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

// Makes Cloudflare bindings available during `next dev`.
initOpenNextCloudflareForDev();
