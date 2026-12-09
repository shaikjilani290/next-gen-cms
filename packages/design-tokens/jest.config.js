module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.spec.ts"],
  moduleNameMapper: {
    "^@yourcms/shared-types$": "<rootDir>/../shared-types/src/index.ts"
  },
};

