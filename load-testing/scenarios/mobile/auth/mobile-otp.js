/**
 * Mobile OTP Login Flow Scenario
 * Executes Step 1 (Send OTP) followed by Step 2 (Verify OTP / Login)
 * using the configured mobile number, OTP, and languageCode.
 */
import { group, sleep } from 'k6';
import { executeApiRequest } from '../../../utils/request-builder.js';

export function runMobileOtpFlow(sendOtpCfg, verifyOtpCfg, envConfig, user, thinkMs = 300) {
  let verifyRes = null;
  group('Mobile OTP Authentication Flow', function () {
    const sendRes = executeApiRequest(sendOtpCfg, envConfig, user);
    sleep(thinkMs / 1000);

    // If dev server returns an OTP in the JSON body, use it; otherwise use configured TEST_OTP
    let otpOverride = null;
    try {
      const body = sendRes.json();
      const devOtp = (body && body.otp) || (body && body.data && body.data.otp);
      if (devOtp) otpOverride = String(devOtp);
    } catch (_) {}

    const overrides = otpOverride
      ? { payload: Object.assign({}, verifyOtpCfg.payload, { otp: otpOverride }) }
      : {};
    verifyRes = executeApiRequest(verifyOtpCfg, envConfig, user, overrides);
  });
  return verifyRes;
}
