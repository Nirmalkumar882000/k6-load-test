/**
 * Authenticated End-to-End User Flow Scenario
 * Simulates a realistic user session: authenticate (or reuse valid token),
 * then browse Students, Attendance, and Results with realistic think time.
 */
import { group, sleep } from 'k6';
import { executeApiRequest } from '../../../utils/request-builder.js';
import { getOrRefreshToken } from '../../../utils/auth.js';

function randomThink(minMs, maxMs) {
  const min = minMs || 500;
  const max = maxMs || 1500;
  const ms = min + Math.random() * Math.max(0, max - min);
  sleep(ms / 1000);
}

export function runAuthenticatedFlow(apis, envConfig, user, thinkConfig = {}) {
  group('Authenticated User Journey', function () {
    // Ensure VU has a valid session token (reused for read-only APIs)
    const token = getOrRefreshToken(envConfig, user, true);
    if (!token) {
      return;
    }

    if (apis.students) {
      executeApiRequest(apis.students, envConfig, user);
      randomThink(thinkConfig.thinkTimeMinMs, thinkConfig.thinkTimeMaxMs);
    }

    if (apis.attendance) {
      executeApiRequest(apis.attendance, envConfig, user, {
        queryParams: {
          classId: user.classId || 'CLASS-10A',
        },
      });
      randomThink(thinkConfig.thinkTimeMinMs, thinkConfig.thinkTimeMaxMs);
    }

    if (apis.results) {
      executeApiRequest(apis.results, envConfig, user);
    }
  });
}
