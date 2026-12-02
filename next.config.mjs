/** @type {import("next").NextConfig} */
const config = {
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
