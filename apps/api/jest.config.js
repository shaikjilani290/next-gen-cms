module.exports = {
  rootDir: "src",
  testEnvironment: "node",
  testMatch: ["**/*.spec.ts"],
  transform: {
    "^.+\.ts$": ["ts-jest", { tsconfig: "<rootDir>/../tsconfig.json" }],
  },
  moduleNameMapper: {
    "^@yourcms/config$": "<rootDir>/../../../packages/config/src/index.ts",
    "^@yourcms/shared-types$": "<rootDir>/../../../packages/shared-types/src/index.ts",
    "^@yourcms/validation$": "<rootDir>/../../../packages/validation/src/index.ts",
    "^@yourcms/renderer$": "<rootDir>/../../../packages/renderer/src/index.ts",
    "^@yourcms/block-registry$": "<rootDir>/../../../packages/block-registry/src/index.ts",
    "^@yourcms/theme-engine$": "<rootDir>/../../../packages/theme-engine/src/index.ts",
    "^@yourcms/plugin-sdk$": "<rootDir>/../../../packages/plugin-sdk/src/index.ts",
    "^@yourcms/html-importer$": "<rootDir>/../../../packages/html-importer/src/index.ts",
    "^@yourcms/animation-engine$": "<rootDir>/../../../packages/animation-engine/src/index.ts",
    "^@yourcms/design-tokens$": "<rootDir>/../../../packages/design-tokens/src/index.ts"
  },
  testTimeout: 30000,
};
