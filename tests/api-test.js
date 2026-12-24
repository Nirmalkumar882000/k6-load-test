/**
 * Individual Configurable API Test Runner
 * Executes any single API defined in config/apis/<id>.json via K6_API=<id>,
 * or the 2-step Mobile OTP flow when K6_API=mobile-otp.
 */
import { sleep } from 'k6';
import {
  loadEnvironmentConfig,
  loadApiConfig,
  loadTestConfig,
  buildK6Options,
} from '../utils/config-loader.js';
import { getUserForVU } from '../utils/data-loader.js';
import { executeApiRequest } from '../utils/request-builder.js';
import { runMobileOtpFlow } from '../scenarios/mobile/auth/mobile-otp.js';

const apiId = __ENV.K6_API || 'login';
const isMobileOtpFlow = apiId === 'mobile-otp';

const envConfig = loadEnvironmentConfig();
const apiConfig = isMobileOtpFlow ? loadApiConfig('verify-otp') : loadApiConfig(apiId);
const sendOtpCfg = isMobileOtpFlow ? loadApiConfig('send-otp') : null;
const testConfig = loadTestConfig();
const testType = __ENV.K6_TEST_TYPE || 'api';

export const options = buildK6Options(testType, envConfig, apiConfig);

export default function () {
  const user = getUserForVU(__VU, __ITER);
  if (isMobileOtpFlow) {
    runMobileOtpFlow(sendOtpCfg, apiConfig, envConfig, user, testConfig.defaults.thinkTimeMinMs || 300);
  } else {
    executeApiRequest(apiConfig, envConfig, user);
  }
  const thinkMs = testConfig.defaults.thinkTimeMinMs || 500;
  sleep(thinkMs / 1000);
}
