import baseConfig from "./jest.config.mjs";

/** @type {import("jest").Config} */
const config = {
  ...baseConfig,
  setupFiles: ["<rootDir>/tests/cache/setup-env.ts"],
  testMatch: ["<rootDir>/tests/cache/**/*.test.ts"],
  testPathIgnorePatterns: ["/node_modules/"],
};

export default config;
