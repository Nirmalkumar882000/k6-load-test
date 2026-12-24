/**
 * Login API Scenario
 * Executes login requests using unique synthetic test accounts from data/users.csv.
 */
import { group } from 'k6';
import { executeApiRequest } from '../../../utils/request-builder.js';

export function runLoginScenario(apiConfig, envConfig, user) {
  let res = null;
  group('Authentication - Login', function () {
    res = executeApiRequest(apiConfig, envConfig, user);
  });
  return res;
}
