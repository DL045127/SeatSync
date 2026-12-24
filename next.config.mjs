/** @type {import("next").NextConfig} */
const config = {
  async headers() {
    return ["/", "/create", "/sign-in", "/my-trips", "/trips/:tripId"].map(source => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }));
  },
  logging: { incomingRequests: false },
  outputFileTracingExcludes: {
    "/*": ["./.groupride-local/**/*"],
  },
  outputFileTracingIncludes: {
    "/api/trips/**/match/{preview,participants}": [
      "./src/matching/**/*.ts",
      "./node_modules/highs/package.json",
      "./node_modules/highs/LICENSE",
      "./node_modules/highs/build/**/*",
    ],
  },
};

export default config;
