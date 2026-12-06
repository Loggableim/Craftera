'use strict';

// Read only: a receipt describes the current checkpoint, not a prior timeline.
const { COMPONENT } = require('./defense');

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function lookup(state, { stockId, requestId, waveId, inputHash }) {
  const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  if ((requestId !== undefined && !validId(requestId)) || (waveId !== undefined && !validId(waveId))
      || (inputHash !== undefined && (waveId === undefined || typeof inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(inputHash)))
      || (requestId === undefined && waveId === undefined)) {
    fail('invalid-defense-receipt', 'Valid request or wave identifiers and a canonical input hash are required.');
  }
  const entity = state?.entities?.[stockId];
  if (!entity || !state?.inventories?.[stockId]) fail('invalid-stock', 'Bunker stock is missing.');
  const starts = entity.components?.desktopDefenseStarts ?? {};
  const ledger = entity.components?.[COMPONENT];
  if (!starts || typeof starts !== 'object' || Array.isArray(starts)
      || (ledger !== undefined && (!ledger || ledger.version !== 1 || !Array.isArray(ledger.raids)))) {
    fail('invalid-defense-ledger', 'Saved defense state is invalid.');
  }
  const startedWave = requestId !== undefined && Object.hasOwn(starts, requestId) ? starts[requestId] : undefined;
  const start = validId(startedWave) && (waveId === undefined || startedWave === waveId)
    ? { requestId, waveId: startedWave } : null;
  const rows = waveId === undefined ? [] : (ledger?.raids ?? []).filter(row => row?.waveId === waveId);
  if (rows.length > 1) fail('invalid-defense-ledger', 'Saved defense wave is ambiguous.');
  const linked = requestId === undefined || start !== null;
  const result = linked && rows.length === 1 ? rows[0].result : null;
  const finish = result && inputHash !== undefined && result.inputHash === inputHash
    && result.waveId === waveId && result.reason !== 'unanswered'
    ? { waveId, inputHash, result: structuredClone(result) } : null;
  const unanswered = result && result.reason === 'unanswered' && result.waveId === waveId
    ? { waveId, result: structuredClone(result) } : null;
  return { start, finish, unanswered };
}

module.exports = { lookup };
