const { pathsToModuleNameMapper } = require('ts-jest');
const { compilerOptions } = require('../tsconfig.base.json');

module.exports = {
  rootDir: '..',
  testMatch: ['<rootDir>/tests/instagram.provider.spec.ts'],
  moduleNameMapper: pathsToModuleNameMapper(compilerOptions.paths, {
    prefix: '<rootDir>/',
  }),
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      { tsconfig: { ...compilerOptions, isolatedModules: true } },
    ],
  },
};
