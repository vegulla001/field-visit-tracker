module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: { target: 'ES2022', module: 'CommonJS', strict: true, esModuleInterop: true, types: ['jest', 'node'], noUncheckedIndexedAccess: true } }]
  },
  clearMocks: true
};
