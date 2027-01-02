'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const workerService = require('../worker.service');
const { partitionCsvForWorkers } = require('../partitioner.service');
const orchestrator = require('../orchestrator.service');

test('Worker registration, verified egress IP heartbeat & execution token verification', () => {
  const created = workerService.registerOrUpdateWorker({
    workerId: 'test-wrk-1',
    workerName: 'VPS Worker 1',
    publicIp: '203.0.113.11',
    agentUrl: 'http://203.0.113.11:4100',
    maxSupportedVUs: 400,
  });

  assert.equal(created.workerId, 'test-wrk-1');
  assert.ok(created.issuedToken && created.issuedToken.startsWith('k6w_'));
  assert.equal(created.tokenHash, undefined);

  assert.ok(workerService.authenticateWorker('test-wrk-1', created.issuedToken));
  assert.equal(workerService.authenticateWorker('test-wrk-1', 'wrong-token'), null);

  const hb = workerService.recordHeartbeat('test-wrk-1', {
    verifiedEgressIp: '203.0.113.11',
    cpuUsage: 22.5,
    ramUsage: 48.0,
    cpuCores: 4,
    k6Version: 'k6 v0.54.0',
  });
  assert.equal(hb.status, 'ONLINE');
  assert.equal(hb.health, 'HEALTHY');
  assert.equal(hb.verifiedEgressIp, '203.0.113.11');

  const execTok = workerService.signExecutionToken('run-123', 'test-wrk-1');
  assert.ok(workerService.verifyExecutionToken(execTok, 'run-123', 'test-wrk-1'));
  assert.equal(workerService.verifyExecutionToken(execTok, 'run-other', 'test-wrk-1'), false);

  assert.equal(workerService.removeWorker('test-wrk-1'), true);
});

test('CSV partitioning produces non-overlapping unique slices across 10 workers (1000 VUs)', () => {
  const assignments = Array.from({ length: 10 }, (_, i) => ({
    workerId: `w-${i + 1}`,
    workerName: `worker-${i + 1}`,
    assignedVUs: 100,
  }));

  const { totalAccounts, partitions } = partitionCsvForWorkers(assignments, { noDuplicate: true });
  assert.ok(totalAccounts >= 1000);
  assert.equal(partitions.length, 10);

  const seenRows = new Set();
  for (const p of partitions) {
    assert.ok(p.rowCount >= 100);
    const dataLines = p.csvContent.trim().split('\n').slice(1);
    assert.equal(dataLines.length, p.rowCount);
    for (const line of dataLines) {
      assert.equal(seenRows.has(line), false, 'Duplicate CSV row detected across workers');
      seenRows.add(line);
    }
  }
});

test('Capacity-based allocation (400/300/300), segments & true global P95 aggregation', () => {
  const workers = [
    { workerId: 'w1', workerName: 'W1', publicIp: '198.51.100.1', verifiedEgressIp: '198.51.100.1', agentUrl: 'http://198.51.100.1:4100', maxSupportedVUs: 400 },
    { workerId: 'w2', workerName: 'W2', publicIp: '198.51.100.2', verifiedEgressIp: '198.51.100.2', agentUrl: 'http://198.51.100.2:4100', maxSupportedVUs: 300 },
    { workerId: 'w3', workerName: 'W3', publicIp: '198.51.100.3', verifiedEgressIp: '198.51.100.3', agentUrl: 'http://198.51.100.3:4100', maxSupportedVUs: 300 },
  ];
  const alloc = orchestrator.computeWorkerAssignments(workers, 1000, null, 'capacity');
  assert.equal(alloc[0].assignedVUs, 400);
  assert.equal(alloc[1].assignedVUs, 300);
  assert.equal(alloc[2].assignedVUs, 300);
  assert.equal(alloc[0].segmentSpec, '0:0.4');
  assert.equal(alloc[1].segmentSpec, '0.4:0.7');
  assert.equal(alloc[2].segmentSpec, '0.7:1');

  // Verify global P95 uses combined latency samples (NOT average of worker P95s)
  const agg = orchestrator.aggregateRunMetrics({
    configuredVUs: 1000,
    workerStates: {
      w1: {
        status: 'COMPLETED',
        verifiedEgressIp: '198.51.100.1',
        activeVUs: 0,
        totalRequests: 10,
        successfulRequests: 10,
        failedRequests: 0,
        http429: 0,
        http500: 0,
        http502: 0,
        http503: 0,
        http504: 0,
        avgMs: 100,
        p90Ms: 100,
        p95Ms: 100,
        p99Ms: 100,
        durationsSample: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
        rps: 50,
      },
      w2: {
        status: 'INCOMPLETE',
        verifiedEgressIp: '198.51.100.2',
        activeVUs: 0,
        totalRequests: 10,
        successfulRequests: 8,
        failedRequests: 2,
        http429: 2,
        http500: 0,
        http502: 0,
        http503: 0,
        http504: 0,
        avgMs: 500,
        p90Ms: 900,
        p95Ms: 1000,
        p99Ms: 1000,
        durationsSample: [200, 200, 200, 200, 200, 500, 700, 800, 900, 1000],
        rps: 25,
      },
    },
  });
  assert.equal(agg.uniqueVerifiedIps, 2);
  assert.equal(agg.incompleteSegments, 1);
  assert.equal(agg.totalRequests, 20);
  // Combined sorted 20 samples -> 95th percentile is index 18 (900ms), NOT (100+1000)/2 = 550ms
  assert.equal(agg.p95Ms, 900);
});
