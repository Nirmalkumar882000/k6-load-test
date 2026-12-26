/**
 * Stress Test Suite
 * Gradually pushes concurrency beyond 1,000 VUs up to configured safety limits
 * to identify system bottlenecks.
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
const scenarioCfg = testConfig.scenarios.stress;

const baseOptions = buildK6Options('stress', envConfig, null);
if (scenarioCfg.abortOnErrorRatePercent) {
  const abortRate = (scenarioCfg.abortOnErrorRatePercent / 100).toFixed(4);
  baseOptions.thresholds.http_req_failed = [
    { threshold: `rate<${abortRate}`, abortOnFail: true, delayAbortEval: '30s' },
  ];
}
export const options = baseOptions;

export default function () {
  const user = getUserForVU(__VU, __ITER);
  runAuthenticatedFlow(apis, envConfig, user, scenarioCfg);
  sleep((scenarioCfg.thinkTimeMinMs || 500) / 1000);
}
