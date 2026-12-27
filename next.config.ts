import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { optimizePackageImports: ["lucide-react"] },
  headers: async () => [
    // the version is in the file name, so phones can keep it forever
    { source: "/pdf.worker-:version.min.mjs", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ],
};

export default nextConfig;
