'use strict';

/**
 * Builds the dictionary apply_crew_snapshot expects.
 * Not a playable game and not a simulation tick.
 *
 * founding-crew evaluate reports remainingPoints and size.
 * This projector renames them to pointsRemaining and crewSize.
 * members, when present, are { archetype, count } lines only.
 * Missing numbers are omitted so the shell keeps an em dash.
 */

function readNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
}

function readMembers(raw) {
  if (!Array.isArray(raw)) return undefined;
  const members = [];
  for (let i = 0; i < raw.length; i += 1) {
    const line = raw[i];
    if (!line || typeof line !== 'object') continue;
    if (typeof line.archetype !== 'string' || line.archetype.trim() === '') continue;
    if (!Number.isInteger(line.count) || line.count < 0) continue;
    members.push({ archetype: line.archetype, count: line.count });
  }
  return members.length > 0 ? members : undefined;
}

/**
 * @param {object | null | undefined} foundingEvaluateResult
 * @returns {{ pointsRemaining?: number, crewSize?: number, members?: Array<{ archetype: string, count: number }> }}
 */
function projectCrewSnapshot(foundingEvaluateResult) {
  const source = foundingEvaluateResult && typeof foundingEvaluateResult === 'object'
    ? foundingEvaluateResult
    : {};
  const snapshot = {};
  const points = readNumber(
    source.remainingPoints !== undefined ? source.remainingPoints : source.pointsRemaining,
  );
  if (points !== undefined) snapshot.pointsRemaining = points;
  const size = readNumber(source.size !== undefined ? source.size : source.crewSize);
  if (size !== undefined) snapshot.crewSize = size;
  const members = readMembers(source.members);
  if (members) snapshot.members = members;
  return snapshot;
}

module.exports = {
  projectCrewSnapshot,
};
