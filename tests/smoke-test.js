/**
 * Smoke Test Suite (1-10 VUs)
 * Validates API availability, auth flow, negative auth checks, and response correctness.
 */
import { sleep } from 'k6';
import {
  loadEnvironmentConfig,
  loadAllApiConfigs,
  loadTestConfig,
  buildK6Options,
} from '../utils/config-loader.js';
import { getUserForVU } from '../utils/data-loader.js';
import { runAuthenticatedFlow } from '../scenarios/website/auth/authenticated-flow.js';
import { runAuthNegativeScenario } from '../scenarios/website/auth/auth-negative.js';

const envConfig = loadEnvironmentConfig();
const apis = loadAllApiConfigs();
const testConfig = loadTestConfig();
const scenarioCfg = testConfig.scenarios.smoke;

export const options = buildK6Options('smoke', envConfig, null);

export default function () {
  const user = getUserForVU(__VU, __ITER);

  // Run negative auth validation once at the start of the smoke test
  if (__VU === 1 && __ITER === 0) {
    runAuthNegativeScenario(envConfig, Object.values(apis));
  }

  runAuthenticatedFlow(apis, envConfig, user, scenarioCfg);
  sleep((scenarioCfg.thinkTimeMinMs || 300) / 1000);
}
