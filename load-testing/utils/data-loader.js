/**
 * K6 Data Loader
 * Loads synthetic user accounts from CSV and JSON payloads using SharedArray
 * so memory is shared across all virtual users.
 */
import { SharedArray } from 'k6/data';

const USERS_CSV = open(__ENV.K6_USERS_CSV || '../data/users.csv');

function parseCsv(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) {
    return [];
  }
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = line.split(',').map((v) => v.trim());
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = values[j] !== undefined ? values[j] : '';
    }
    rows.push(obj);
  }
  return rows;
}

export const testUsers = new SharedArray('testUsers', function () {
  const parsed = parseCsv(USERS_CSV);
  if (parsed.length === 0) {
    return [
      {
        username: __ENV.TEST_USERNAME || 'perf_user_0001',
        email: __ENV.TEST_EMAIL || 'perf_user_0001@kanchischool.test',
        password: __ENV.TEST_PASSWORD || 'PerfTest_Password_2026!',
        role: 'student',
        classId: 'CLASS-10A',
        studentCode: 'PERF-STU-0001',
      },
    ];
  }
  return parsed;
});

/**
 * Deterministically selects a test user for a given VU & iteration.
 * When noDuplicate=true, each CSV row is used at most once across all VUs/iterations
 * and returns null once all rows have been consumed (preventing duplicate OTP/login sends).
 */
export function getUserForVU(vuId, iteration = 0, totalVUs = 1, noDuplicate = false) {
  const stride = Math.max(1, Number(totalVUs) || 1);
  const linearIdx = Math.max(0, (vuId - 1) + iteration * stride);
  if (noDuplicate && linearIdx >= testUsers.length) {
    return null;
  }
  return testUsers[linearIdx % testUsers.length];
}
