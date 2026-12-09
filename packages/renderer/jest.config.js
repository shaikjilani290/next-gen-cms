const path = require("path");

module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.spec.ts"],
  moduleNameMapper: {
    "^@yourcms/config$": "<rootDir>/../config/src/index.ts",
    "^@yourcms/shared-types$": "<rootDir>/../shared-types/src/index.ts",
    "^@yourcms/validation$": "<rootDir>/../validation/src/index.ts",
    "^@yourcms/block-registry$": "<rootDir>/../block-registry/src/index.ts",
    "^@yourcms/design-tokens$": "<rootDir>/../design-tokens/src/index.ts",
    "^@yourcms/theme-engine$": "<rootDir>/../theme-engine/src/index.ts",
    "^@yourcms/renderer$": "<rootDir>/../renderer/src/index.ts",
    "^@yourcms/animation-engine$": "<rootDir>/../animation-engine/src/index.ts",
    "^@yourcms/plugin-sdk$": "<rootDir>/../plugin-sdk/src/index.ts",
    "^@yourcms/html-importer$": "<rootDir>/../html-importer/src/index.ts"
  },
};
