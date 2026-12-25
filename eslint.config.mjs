import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "data/**", ".data*/**", "drizzle/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
  ...next,
  ...ts,
  {
    rules: {
      // Photos come from private routes or the phone's own memory, which next/image cannot optimise.
      "@next/next/no-img-element": "off",
      // Signing in and out do a full load on purpose, so nothing from another account stays in memory.
      "@next/next/no-location-assign-relative-destination": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
];
export default config;
