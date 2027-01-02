'use strict';

const fs = require('fs');
const path = require('path');
const { ROOT_DIR } = require('./storage.service');

const DEFAULT_CSV_PATH = path.join(ROOT_DIR, 'load-testing', 'data', 'users.csv');

function loadUsersCsv(customPath) {
  const filePath = customPath || DEFAULT_CSV_PATH;
  if (!fs.existsSync(filePath)) {
    throw new Error(`Test data CSV not found: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) {
    throw new Error('users.csv must contain a header row and at least 1 test account.');
  }
  return {
    header: lines[0],
    rows: lines.slice(1),
  };
}

/**
 * Partitions unique CSV rows across workers proportionally to their assigned VUs.
 * Guarantees zero overlap between workers.
 */
function partitionCsvForWorkers(workerAssignments, options = {}) {
  const { noDuplicate = true, customCsvPath = null } = options;
  const { header, rows } = loadUsersCsv(customCsvPath);
  const totalAccounts = rows.length;
  const totalAssignedVUs = workerAssignments.reduce((s, a) => s + Math.max(0, Number(a.assignedVUs) || 0), 0);

  if (totalAssignedVUs <= 0) {
    throw new Error('Total assigned VUs must be greater than 0.');
  }
  if (noDuplicate && totalAccounts < totalAssignedVUs) {
    throw new Error(
      `Insufficient unique test accounts in users.csv: need at least ${totalAssignedVUs} accounts for ${totalAssignedVUs} VUs, found ${totalAccounts}.`
    );
  }

  const partitions = [];
  let cursor = 0;

  for (let i = 0; i < workerAssignments.length; i++) {
    const a = workerAssignments[i];
    const isLast = i === workerAssignments.length - 1;
    const share = isLast
      ? Math.max(0, totalAccounts - cursor)
      : Math.max(a.assignedVUs, Math.floor((totalAccounts * a.assignedVUs) / totalAssignedVUs));

    let sliceRows = [];
    let startRow = cursor;
    let endRow = cursor;

    if (cursor < totalAccounts && share > 0) {
      endRow = Math.min(totalAccounts, cursor + share);
      sliceRows = rows.slice(startRow, endRow);
      cursor = endRow;
    } else if (!noDuplicate && totalAccounts > 0) {
      const wrappedStart = (i * a.assignedVUs) % totalAccounts;
      for (let k = 0; k < Math.max(1, a.assignedVUs); k++) {
        sliceRows.push(rows[(wrappedStart + k) % totalAccounts]);
      }
      startRow = wrappedStart;
      endRow = wrappedStart + sliceRows.length;
    }

    if (noDuplicate && sliceRows.length < a.assignedVUs) {
      throw new Error(
        `CSV allocation failed for worker ${a.workerName}: assigned ${a.assignedVUs} VUs but only ${sliceRows.length} unique rows available.`
      );
    }

    partitions.push({
      workerId: a.workerId,
      workerName: a.workerName,
      assignedVUs: a.assignedVUs,
      startRow,
      endRow,
      rowCount: sliceRows.length,
      csvContent: [header, ...sliceRows].join('\n') + '\n',
    });
  }

  return {
    totalAccounts,
    partitions,
  };
}

module.exports = {
  loadUsersCsv,
  partitionCsvForWorkers,
};
