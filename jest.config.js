const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    collectCoverage: true,
    coverageReporters: ['text', 'lcov', 'json'],
    modulePathIgnorePatterns: ['<rootDir>/.localdevserver']
};