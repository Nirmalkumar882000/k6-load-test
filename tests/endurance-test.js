/**
 * Endurance (Soak) Test Suite
 * Maintains sustained load over an extended duration to detect memory leaks,
 * PostgreSQL connection leaks, and gradual performance degradation.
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

const envConfig = loadEnvironmentConfig();
const apis = loadAllApiConfigs();
const testConfig = loadTestConfig();
const scenarioCfg = testConfig.scenarios.endurance;

export const options = buildK6Options('endurance', envConfig, null);

export default function () {
  const user = getUserForVU(__VU, __ITER);
  runAuthenticatedFlow(apis, envConfig, user, scenarioCfg);
  sleep((scenarioCfg.thinkTimeMinMs || 1000) / 1000);
}
