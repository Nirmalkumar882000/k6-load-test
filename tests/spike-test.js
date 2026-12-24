/**
 * Spike Test Suite
 * Simulates a sudden traffic surge (50 -> 1,000 VUs) and validates recovery.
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
const scenarioCfg = testConfig.scenarios.spike;

export const options = buildK6Options('spike', envConfig, null);

export default function () {
  const user = getUserForVU(__VU, __ITER);
  runAuthenticatedFlow(apis, envConfig, user, scenarioCfg);
  sleep((scenarioCfg.thinkTimeMinMs || 300) / 1000);
}
