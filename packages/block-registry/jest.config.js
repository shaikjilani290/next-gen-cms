module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.spec.ts"],
  moduleNameMapper: {
    "^@yourcms/config$": "<rootDir>/../config/src/index.ts",
    "^@yourcms/shared-types$": "<rootDir>/../shared-types/src/index.ts",
    "^@yourcms/validation$": "<rootDir>/../validation/src/index.ts"
  },
};

