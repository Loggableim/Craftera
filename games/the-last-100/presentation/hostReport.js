'use strict';

/**
 * Maps a Slice A host run report onto presentation dictionaries.
 * Not a playable game and not a Godot session.
 *
 * The host report exports gold totals, a crew summary, and infrastructure
 * flags. It does not export food, water, oxygen, or power stocks, and it
 * does not export the infrastructure edge list. Those stay omitted.
 * A graph or a founding evaluate object is projected only when the report
 * actually carries one.
 */

const { projectCrewSnapshot } = require('./crewSnapshot');
const { projectHudSnapshot } = require('./hudSnapshot');
const { projectNetworkOverlay } = require('./networkOverlay');

const SUPPLY_KEYS = ['food', 'water', 'oxygen', 'power'];

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readInteger(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  return undefined;
}

function readReportedGold(gold, gaps) {
  if (typeof gold === 'number') return readInteger(gold);
  if (!isObject(gold)) return undefined;
  const remaining = readInteger(gold.remaining);
  const kernel = readInteger(gold.kernel);
  if (remaining !== undefined && kernel !== undefined && remaining !== kernel) {
    gaps.push('host gold.remaining and gold.kernel differ; HUD uses remaining');
  }
  if (remaining !== undefined) return remaining;
  if (kernel !== undefined) return kernel;
  return readInteger(gold.gold);
}

function copySupplies(resources) {
  const copy = {};
  if (!isObject(resources)) return copy;
  for (let i = 0; i < SUPPLY_KEYS.length; i += 1) {
    const key = SUPPLY_KEYS[i];
    if (resources[key] !== undefined) copy[key] = resources[key];
  }
  if (resources.air !== undefined) copy.air = resources.air;
  if (resources.gold !== undefined) copy.gold = resources.gold;
  return copy;
}

function collectAlerts(source) {
  if (Array.isArray(source.alerts)) return source.alerts;
  const infra = source.infrastructure;
  if (isObject(infra) && infra.downstreamDark === true) {
    return [{ text: 'room.ventilation power dark', severity: 'critical' }];
  }
  return undefined;
}

function findGraph(source) {
  const infra = isObject(source.infrastructure) ? source.infrastructure : null;
  if (infra && isObject(infra.graph) && Array.isArray(infra.graph.edges)) return infra.graph;
  if (isObject(source.graph) && Array.isArray(source.graph.edges)) return source.graph;
  if (infra && Array.isArray(infra.edges)) return infra;
  return null;
}

function findFounding(source) {
  const named = [source.foundingEvaluate, source.crewEvaluate, source.founding];
  for (let i = 0; i < named.length; i += 1) {
    const candidate = named[i];
    if (isObject(candidate) && (
      candidate.remainingPoints !== undefined
      || candidate.size !== undefined
      || candidate.members !== undefined
      || candidate.pointsRemaining !== undefined
      || candidate.crewSize !== undefined
    )) {
      return candidate;
    }
  }
  if (isObject(source.crew) && (
    source.crew.remainingPoints !== undefined
    || source.crew.size !== undefined
    || source.crew.members !== undefined
  )) {
    return source.crew;
  }
  return null;
}

/**
 * @param {object | null | undefined} report
 * @returns {{
 *   playable: false,
 *   godot: false,
 *   gaps: string[],
 *   hud: { input: object, snapshot: object },
 *   overlay: { input: object, snapshot: object } | null,
 *   crew: { input: object, snapshot: object } | null,
 * }}
 */
function projectHostReport(report) {
  const source = isObject(report) ? report : {};
  const gaps = [];
  const resources = copySupplies(source.resources);
  if (resources.food === undefined) gaps.push('host report has no food stock');
  if (resources.water === undefined) gaps.push('host report has no water stock');
  if (resources.oxygen === undefined && resources.air === undefined) {
    gaps.push('host report has no oxygen stock');
  }
  if (resources.power === undefined) gaps.push('host report has no power stock');

  const hudInput = { resources };
  const gold = readReportedGold(source.gold, gaps);
  if (gold !== undefined) hudInput.gold = gold;
  else gaps.push('host report has no gold remaining');
  const alerts = collectAlerts(source);
  if (alerts !== undefined) hudInput.alerts = alerts;

  const graph = findGraph(source);
  let overlay = null;
  if (graph) {
    overlay = { input: graph, snapshot: projectNetworkOverlay(graph) };
  } else {
    gaps.push('host report has no infrastructure graph');
  }

  const founding = findFounding(source);
  let crew = null;
  if (founding) {
    const snapshot = projectCrewSnapshot(founding);
    crew = { input: founding, snapshot };
    if (!snapshot.members) gaps.push('host report has no founding member lines');
  } else {
    gaps.push('host report has no founding evaluate');
  }

  return {
    playable: false,
    godot: false,
    gaps,
    hud: { input: hudInput, snapshot: projectHudSnapshot(hudInput) },
    overlay,
    crew,
  };
}

module.exports = {
  projectHostReport,
};
