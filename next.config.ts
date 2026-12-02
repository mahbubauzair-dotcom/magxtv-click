import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // standalone output is required by @opennextjs/cloudflare
  output: "standalone",
  // keep Turbopack anchored to this repo (it would otherwise pick up the
  // parent workspace's bun.lock which is outside this git repository)
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
