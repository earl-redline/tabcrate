/** @type {import('next').NextConfig} */
const nextConfig = {
  // The link preview cards read their fonts and logo from src/og at run time: ship those files with the server.
  outputFileTracingIncludes: {
    "/opengraph-image": ["./src/og/**/*"],
    "/r/[id]/opengraph-image": ["./src/og/**/*"],
  },
};

export default nextConfig;
