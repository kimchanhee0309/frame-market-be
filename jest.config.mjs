/** @type {import("jest").Config} */
const config = {
  testEnvironment: "node",

  setupFiles: ["<rootDir>/tests/setup-env.ts"],

  testMatch: ["<rootDir>/tests/**/*.test.ts"],

  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/tests/cache/"],
  extensionsToTreatAsEsm: [".ts"],

  injectGlobals: false,

  clearMocks: true,

  testTimeout: 10000,

  transform: {
    "^.+\\.ts$": [
      "@swc/jest",
      {
        swcrc: false,
        jsc: {
          target: "es2022",
          parser: {
            syntax: "typescript",
          },
        },
        module: {
          type: "es6",
        },
      },
    ],
  },

  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
};

export default config;
