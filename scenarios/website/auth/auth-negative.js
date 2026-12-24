/**
 * Negative Authentication Scenario
 * Validates invalid credentials and unauthorized access rejection (401/403).
 */
import { group } from 'k6';
import { testInvalidCredentials, testUnauthorizedAccess } from '../../../utils/auth.js';

export function runAuthNegativeScenario(envConfig, protectedApis) {
  group('Authentication - Negative Tests', function () {
    testInvalidCredentials(envConfig);
    for (const api of protectedApis) {
      if (api.authRequired) {
        testUnauthorizedAccess(envConfig, api);
      }
    }
  });
}
