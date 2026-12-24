/**
 * K6 Response Validators
 * Validates HTTP status codes, JSON structure, required fields, and body content.
 */

export function getNestedField(obj, dotPath) {
  if (!obj || typeof obj !== 'object' || !dotPath) return undefined;
  const parts = dotPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

export function validateApiResponse(res, apiConfig, checkFn) {
  const expectedStatuses = Array.isArray(apiConfig.expectedStatus)
    ? apiConfig.expectedStatus
    : [apiConfig.expectedStatus || 200];

  const checks = {};
  const labelPrefix = apiConfig.name || apiConfig.id || 'API';

  checks[`${labelPrefix}: status is ${expectedStatuses.join('|')}`] = (r) =>
    expectedStatuses.includes(r.status);

  const validation = apiConfig.validation || {};
  let parsedBody = null;

  if (validation.jsonOnly || (validation.requiredFields && validation.requiredFields.length > 0)) {
    checks[`${labelPrefix}: valid JSON response`] = (r) => {
      try {
        parsedBody = r.json();
        return parsedBody !== null && typeof parsedBody === 'object';
      } catch (_) {
        return false;
      }
    };
  }

  if (validation.requiredFields && validation.requiredFields.length > 0) {
    checks[`${labelPrefix}: has required fields`] = (r) => {
      try {
        const body = parsedBody || r.json();
        const primaryOk = validation.requiredFields.every(
          (field) => getNestedField(body, field) !== undefined
        );
        if (primaryOk) return true;
        if (validation.altRequiredFields && validation.altRequiredFields.length > 0) {
          return validation.altRequiredFields.some(
            (field) => getNestedField(body, field) !== undefined
          );
        }
        return false;
      } catch (_) {
        return false;
      }
    };
  }

  if (validation.bodyContains) {
    checks[`${labelPrefix}: body contains expected text`] = (r) =>
      typeof r.body === 'string' && r.body.includes(validation.bodyContains);
  }

  return checkFn(res, checks);
}
