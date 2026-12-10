import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return ["/login", "/cuidado-compartido", "/cuidadores"].map((source) => ({
      source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }));
  },
};

export default nextConfig;
