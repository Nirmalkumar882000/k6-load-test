// Request body and "extract variables" text for each login step.
// A project stores its own in profile.bodies. When it has none, Fleet Mate uses the values its API
// needs, and every other project starts from a neutral template that the user edits in Projects.

const j = (obj) => JSON.stringify(obj, null, 2);

export const BODY_STEPS = [
  { key: 'otpRequest', label: 'Send OTP', loginType: 'otp' },
  { key: 'otpVerify', label: 'Verify OTP', loginType: 'otp' },
  { key: 'emailLogin', label: 'Email & password login', loginType: 'email' },
  { key: 'protected', label: 'Protected request (leave empty for a GET)', loginType: 'both' },
  { key: 'refresh', label: 'Refresh token (optional)', loginType: 'both' },
];

const FLEETMATE = {
  otpRequest: {
    payload: j({ channel: 'sms', phone: '{{csv.mobile}}' }),
    extract: j({ challengeId: 'data.challengeId' }),
  },
  otpVerify: {
    payload: j({ challengeId: '{{challengeId}}', code: '{{csv.otp}}', platform: 'unknown' }),
    extract: j({ authToken: 'data.accessToken', refreshToken: 'data.refreshToken' }),
  },
  emailLogin: {
    payload: j({ email: '{{csv.email}}', password: '{{csv.password}}' }),
    extract: j({ authToken: 'data.accessToken', refreshToken: 'data.refreshToken' }),
  },
  protected: { payload: '', extract: '' },
  refresh: {
    payload: j({ refreshToken: '{{refreshToken}}', platform: 'unknown' }),
    extract: j({ authToken: 'data.accessToken', refreshToken: 'data.refreshToken' }),
  },
};

const GENERIC = {
  otpRequest: { payload: j({ phone: '{{csv.mobile}}' }), extract: '{}' },
  otpVerify: {
    payload: j({ phone: '{{csv.mobile}}', otp: '{{csv.otp}}' }),
    extract: j({ authToken: 'data.token' }),
  },
  emailLogin: {
    payload: j({ email: '{{csv.email}}', password: '{{csv.password}}' }),
    extract: j({ authToken: 'data.token' }),
  },
  protected: { payload: '', extract: '' },
  refresh: {
    payload: j({ refreshToken: '{{refreshToken}}' }),
    extract: j({ authToken: 'data.token' }),
  },
};

export const isFleetMate = (profile) => Boolean(profile && profile.id === 'fleetmate');

export function defaultBodies(profile) {
  return isFleetMate(profile) ? FLEETMATE : GENERIC;
}

// The saved text when the project has it, otherwise the default for that project.
export function bodiesFor(profile) {
  const base = defaultBodies(profile);
  const saved = (profile && profile.bodies) || {};
  const out = {};
  for (const { key } of BODY_STEPS) {
    const s = saved[key] || {};
    out[key] = {
      payload: typeof s.payload === 'string' ? s.payload : base[key].payload,
      extract: typeof s.extract === 'string' ? s.extract : base[key].extract,
    };
  }
  return out;
}
