# Dynamic Rate Limit Detection Engine

## Overview
The Dynamic Rate Limit Detection Engine (`backend/modules/ratelimit/`) provides endpoint-specific, non-hardcoded rate-limit detection, shared VU/worker coordination, dynamic HTTP 429 cooldown handling, live UI monitoring, and SLA reporting.

## Detection Modes
1. **Automatic (`auto`)**: Inspects HTTP response headers (`RateLimit-*`, `X-RateLimit-*`, `Retry-After`, `RateLimit-Policy`, explicit `RateLimit-Scope` / `X-RateLimit-Scope`). Never invents limits from HTTP 200; marks endpoints without headers as `UNKNOWN`.
2. **Manual (`manual`)**: Uses user-configured `maxRequests`, `windowSec`, `burstLimit`, `scope` (`ip` | `user` | `api_key` | `global` | `unknown`), `safetyMarginPct`, and `maxRetries`.
3. **Hybrid (`hybrid`)**: Prefers real server-detected headers when present, falls back to user manual configuration when headers are unavailable, and otherwise reports `UNKNOWN`.

## Shared Coordination & Distributed Workers
- K6 VUs do not share JS memory. During execution, `request-builder.js` coordinates via the backend HTTP coordinator (`/api/ratelimit/acquire` and `/api/ratelimit/feedback`) when `K6_RL_COORDINATOR` is active.
- For offline/multi-node distributed K6 workers, `scheduler.partitionBudget(totalLimit, workerCount, workerIndex)` splits budgets deterministically across workers.
- **Protection vs Stress Testing**: Protected scheduling (`K6_RL_PROTECTION=true`) respects detected budgets and `Retry-After` cooldowns; disabling protection allows intentional 429 stress testing.

## Engineering Rules Enforced
- Never hardcode endpoint-specific limits (no hardcoded OTP/Login/Product limits).
- Never assume rate-limit scope unless explicitly returned by the server or configured by the user.
- Exponential backoff + jitter is used **only** on HTTP 429 when no reliable `Retry-After` header is present.
- Never rotate IPs or proxies to bypass rate limits.
