const path = require('node:path');

const expoPkgDir = path.dirname(require.resolve('expo/package.json'));
const babelPresetExpo = require.resolve('babel-preset-expo', { paths: [expoPkgDir] });

module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/security/**/*.test.ts'],
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', { presets: [babelPresetExpo] }],
  },
};
