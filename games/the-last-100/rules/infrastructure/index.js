'use strict';

/**
 * The Last 100 infrastructure network rules.
 *
 * Directed power / water / air graphs. A broken edge disables only
 * downstream consumers. Players place edges; nothing is auto-routed.
 * Critical rooms request a one-shot pause when they go dark.
 * Does not import the simulation kernel or tick a world.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_GRAPH: 'invalid-graph',
  UNKNOWN_NODE: 'unknown-node',
  UNKNOWN_EDGE: 'unknown-edge',
  UNKNOWN_NETWORK: 'unknown-network',
  DUPLICATE_NODE: 'duplicate-node',
  DUPLICATE_EDGE: 'duplicate-edge',
  INVALID_EDGE: 'invalid-edge',
  ALREADY_BROKEN: 'already-broken',
  ALREADY_INTACT: 'already-intact',
  NOTHING_TO_ACKNOWLEDGE: 'nothing-to-acknowledge',
});

const DEFAULT_CRITICAL_NODE_IDS = Object.freeze([
  'room.ventilation',
  'room.clinic',
]);

class InfrastructureError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'InfrastructureError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new InfrastructureError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function assertId(value, label, code) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(code || ERROR_CODES.INVALID_GRAPH, `${label} must be a non-empty string`);
  }
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  if (table.faultPropagation !== 'downstream-only') {
    fail(ERROR_CODES.INVALID_TABLE, 'faultPropagation must be downstream-only');
  }
  if (table.criticalFailurePause !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'criticalFailurePause must be true');
  }
  if (table.criticalFailurePauseMode !== 'once-for-confirmation') {
    fail(ERROR_CODES.INVALID_TABLE, 'criticalFailurePauseMode must be once-for-confirmation');
  }
  if (table.playerRoutesNetworksManually === false) {
    fail(ERROR_CODES.INVALID_TABLE, 'networks must be routed manually');
  }
  if (!Array.isArray(table.networks) || table.networks.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.networks must be a non-empty array');
  }
  const networkIds = [];
  const seen = {};
  for (let i = 0; i < table.networks.length; i += 1) {
    const network = table.networks[i];
    assertPlainObject(network, `table.networks[${i}]`);
    assertId(network.id, `table.networks[${i}].id`);
    if (seen[network.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate network ${network.id}`);
    seen[network.id] = true;
    networkIds.push(network.id);
  }
  return {
    networkIds,
    faultPropagation: 'downstream-only',
    criticalFailurePause: true,
    criticalFailurePauseMode: 'once-for-confirmation',
    playerRoutesNetworksManually: true,
  };
}

function emptyGraph() {
  return {
    nodes: [],
    edges: [],
    brokenEdgeIds: [],
    status: {},
    pauseRequested: false,
    pauseRooms: [],
    acknowledgedDark: {},
    events: [],
  };
}

function copyGraph(graph) {
  assertPlainObject(graph, 'graph', ERROR_CODES.INVALID_GRAPH);
  if (!Array.isArray(graph.nodes)) fail(ERROR_CODES.INVALID_GRAPH, 'graph.nodes must be an array');
  if (!Array.isArray(graph.edges)) fail(ERROR_CODES.INVALID_GRAPH, 'graph.edges must be an array');
  const broken = Array.isArray(graph.brokenEdgeIds) ? graph.brokenEdgeIds.slice() : [];
  return {
    nodes: clonePlain(graph.nodes),
    edges: clonePlain(graph.edges),
    brokenEdgeIds: broken,
    status: graph.status ? clonePlain(graph.status) : {},
    pauseRequested: graph.pauseRequested === true,
    pauseRooms: Array.isArray(graph.pauseRooms) ? graph.pauseRooms.slice() : [],
    acknowledgedDark: graph.acknowledgedDark ? clonePlain(graph.acknowledgedDark) : {},
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    nodes: clonePlain(next.nodes),
    edges: clonePlain(next.edges),
    brokenEdgeIds: next.brokenEdgeIds.slice(),
    status: clonePlain(next.status),
    pauseRequested: next.pauseRequested === true,
    pauseRooms: next.pauseRooms.slice(),
    acknowledgedDark: clonePlain(next.acknowledgedDark),
    events: clonePlain(next.events),
  });
}

function indexGraph(next) {
  const nodesById = {};
  for (let i = 0; i < next.nodes.length; i += 1) {
    const node = next.nodes[i];
    nodesById[node.id] = node;
  }
  const edgesById = {};
  for (let i = 0; i < next.edges.length; i += 1) {
    const edge = next.edges[i];
    edgesById[edge.id] = edge;
  }
  const broken = {};
  for (let i = 0; i < next.brokenEdgeIds.length; i += 1) {
    broken[next.brokenEdgeIds[i]] = true;
  }
  return { nodesById, edgesById, broken };
}

function filterNeeds(needs, networkIds) {
  const out = [];
  if (!Array.isArray(needs)) return out;
  for (let i = 0; i < needs.length; i += 1) {
    if (networkIds.indexOf(needs[i]) !== -1) out.push(needs[i]);
  }
  return out;
}

function nodeIsDark(node, status, networkIds) {
  const needs = filterNeeds(node.needs, networkIds);
  if (needs.length === 0) return false;
  const row = status[node.id];
  if (!row) return true;
  for (let i = 0; i < needs.length; i += 1) {
    if (row[needs[i]] !== true) return true;
  }
  return false;
}

function needsMet(node, status, networkIds) {
  const needs = filterNeeds(node.needs, networkIds);
  if (needs.length === 0) return true;
  const row = status[node.id];
  if (!row) return false;
  for (let i = 0; i < needs.length; i += 1) {
    if (row[needs[i]] !== true) return false;
  }
  return true;
}

function emptyStatusRow(networkIds) {
  const row = {};
  for (let i = 0; i < networkIds.length; i += 1) row[networkIds[i]] = false;
  return row;
}

function computeStatus(next, networkIds) {
  const { broken } = indexGraph(next);
  const status = {};
  for (let i = 0; i < next.nodes.length; i += 1) {
    status[next.nodes[i].id] = emptyStatusRow(networkIds);
  }

  for (let n = 0; n < networkIds.length; n += 1) {
    const network = networkIds[n];
    const reached = {};
    const queue = [];
    for (let i = 0; i < next.nodes.length; i += 1) {
      const node = next.nodes[i];
      if (node.provides.indexOf(network) === -1) continue;
      if (!needsMet(node, status, networkIds)) continue;
      reached[node.id] = true;
      queue.push(node.id);
    }
    let head = 0;
    while (head < queue.length) {
      const from = queue[head];
      head += 1;
      for (let e = 0; e < next.edges.length; e += 1) {
        const edge = next.edges[e];
        if (edge.network !== network) continue;
        if (edge.from !== from) continue;
        if (broken[edge.id]) continue;
        if (reached[edge.to]) continue;
        reached[edge.to] = true;
        queue.push(edge.to);
      }
    }
    const ids = Object.keys(reached);
    for (let i = 0; i < ids.length; i += 1) {
      status[ids[i]][network] = true;
    }
  }
  return status;
}

function collectEvents(prevStatus, status, next, networkIds) {
  const events = [];
  for (let i = 0; i < next.nodes.length; i += 1) {
    const id = next.nodes[i].id;
    for (let n = 0; n < networkIds.length; n += 1) {
      const network = networkIds[n];
      const now = status[id][network] === true;
      const was = prevStatus && prevStatus[id] ? prevStatus[id][network] === true : now;
      if (was && !now) {
        events.push({ type: 'network-lost', nodeId: id, network });
      } else if (!was && now && prevStatus) {
        events.push({ type: 'network-restored', nodeId: id, network });
      }
    }
  }
  return events;
}

/**
 * @param {object} table infrastructure content module
 */
function createInfrastructureRules(table) {
  const config = normalizeTable(table);
  const networkSet = {};
  for (let i = 0; i < config.networkIds.length; i += 1) {
    networkSet[config.networkIds[i]] = true;
  }

  function requireNetwork(id) {
    if (!networkSet[id]) {
      fail(ERROR_CODES.UNKNOWN_NETWORK, `unknown network ${id}`, { network: id });
    }
  }

  function createGraph() {
    return snapshot(emptyGraph());
  }

  function addNode(graph, input) {
    const next = copyGraph(graph);
    assertPlainObject(input, 'node', ERROR_CODES.INVALID_GRAPH);
    assertId(input.id, 'node.id', ERROR_CODES.INVALID_GRAPH);
    const { nodesById } = indexGraph(next);
    if (nodesById[input.id]) {
      fail(ERROR_CODES.DUPLICATE_NODE, `duplicate node ${input.id}`, { nodeId: input.id });
    }
    const provides = Array.isArray(input.provides) ? input.provides.slice() : [];
    const needs = Array.isArray(input.needs) ? input.needs.slice() : [];
    for (let i = 0; i < provides.length; i += 1) requireNetwork(provides[i]);
    const critical = input.critical === true
      || (input.critical !== false && DEFAULT_CRITICAL_NODE_IDS.indexOf(input.id) !== -1);
    next.nodes.push({
      id: input.id,
      provides,
      needs,
      critical,
    });
    next.events = [{ type: 'node-added', nodeId: input.id }];
    return snapshot(next);
  }

  function addEdge(graph, input) {
    const next = copyGraph(graph);
    assertPlainObject(input, 'edge', ERROR_CODES.INVALID_GRAPH);
    assertId(input.id, 'edge.id', ERROR_CODES.INVALID_EDGE);
    assertId(input.from, 'edge.from', ERROR_CODES.INVALID_EDGE);
    assertId(input.to, 'edge.to', ERROR_CODES.INVALID_EDGE);
    assertId(input.network, 'edge.network', ERROR_CODES.INVALID_EDGE);
    requireNetwork(input.network);
    if (input.from === input.to) {
      fail(ERROR_CODES.INVALID_EDGE, 'edge.from and edge.to must differ', { edgeId: input.id });
    }
    const { nodesById, edgesById } = indexGraph(next);
    if (edgesById[input.id]) {
      fail(ERROR_CODES.DUPLICATE_EDGE, `duplicate edge ${input.id}`, { edgeId: input.id });
    }
    if (!nodesById[input.from]) {
      fail(ERROR_CODES.UNKNOWN_NODE, `unknown node ${input.from}`, { nodeId: input.from });
    }
    if (!nodesById[input.to]) {
      fail(ERROR_CODES.UNKNOWN_NODE, `unknown node ${input.to}`, { nodeId: input.to });
    }
    next.edges.push({
      id: input.id,
      from: input.from,
      to: input.to,
      network: input.network,
    });
    next.events = [{
      type: 'edge-added',
      edgeId: input.id,
      from: input.from,
      to: input.to,
      network: input.network,
    }];
    return snapshot(next);
  }

  function breakEdge(graph, edgeId) {
    const next = copyGraph(graph);
    assertId(edgeId, 'edgeId', ERROR_CODES.UNKNOWN_EDGE);
    const { edgesById, broken } = indexGraph(next);
    if (!edgesById[edgeId]) {
      fail(ERROR_CODES.UNKNOWN_EDGE, `unknown edge ${edgeId}`, { edgeId });
    }
    if (broken[edgeId]) {
      fail(ERROR_CODES.ALREADY_BROKEN, `edge ${edgeId} is already broken`, { edgeId });
    }
    next.brokenEdgeIds.push(edgeId);
    next.events = [{ type: 'edge-broken', edgeId, network: edgesById[edgeId].network }];
    return snapshot(next);
  }

  function repairEdge(graph, edgeId) {
    const next = copyGraph(graph);
    assertId(edgeId, 'edgeId', ERROR_CODES.UNKNOWN_EDGE);
    const { edgesById, broken } = indexGraph(next);
    if (!edgesById[edgeId]) {
      fail(ERROR_CODES.UNKNOWN_EDGE, `unknown edge ${edgeId}`, { edgeId });
    }
    if (!broken[edgeId]) {
      fail(ERROR_CODES.ALREADY_INTACT, `edge ${edgeId} is not broken`, { edgeId });
    }
    const remaining = [];
    for (let i = 0; i < next.brokenEdgeIds.length; i += 1) {
      if (next.brokenEdgeIds[i] !== edgeId) remaining.push(next.brokenEdgeIds[i]);
    }
    next.brokenEdgeIds = remaining;
    next.events = [{ type: 'edge-repaired', edgeId, network: edgesById[edgeId].network }];
    return snapshot(next);
  }

  function evaluate(graph) {
    const next = copyGraph(graph);
    const prevStatus = graph.status && Object.keys(graph.status).length > 0
      ? clonePlain(graph.status)
      : null;
    const status = computeStatus(next, config.networkIds);
    const events = collectEvents(prevStatus, status, next, config.networkIds);
    const pauseRooms = [];
    const acknowledgedDark = next.acknowledgedDark;

    for (let i = 0; i < next.nodes.length; i += 1) {
      const node = next.nodes[i];
      if (!node.critical) continue;
      const dark = nodeIsDark(node, status, config.networkIds);
      const wasDark = prevStatus ? nodeIsDark(node, prevStatus, config.networkIds) : false;
      if (!dark) {
        delete acknowledgedDark[node.id];
        continue;
      }
      if (acknowledgedDark[node.id]) continue;
      if (prevStatus && !wasDark && dark) {
        pauseRooms.push(node.id);
        events.push({
          type: 'critical-pause-requested',
          nodeId: node.id,
        });
      }
    }

    next.status = status;
    next.pauseRooms = pauseRooms;
    next.pauseRequested = pauseRooms.length > 0;
    next.events = events;
    return snapshot(next);
  }

  function acknowledgePause(graph) {
    const next = copyGraph(graph);
    if (next.pauseRequested !== true || next.pauseRooms.length === 0) {
      fail(ERROR_CODES.NOTHING_TO_ACKNOWLEDGE, 'no critical pause to acknowledge');
    }
    for (let i = 0; i < next.pauseRooms.length; i += 1) {
      next.acknowledgedDark[next.pauseRooms[i]] = true;
    }
    next.events = [{
      type: 'critical-pause-acknowledged',
      nodeIds: next.pauseRooms.slice(),
    }];
    next.pauseRequested = false;
    next.pauseRooms = [];
    return snapshot(next);
  }

  function isPowered(graph, nodeId, network) {
    assertId(nodeId, 'nodeId', ERROR_CODES.UNKNOWN_NODE);
    requireNetwork(network);
    const { nodesById } = indexGraph(copyGraph(graph));
    if (!nodesById[nodeId]) {
      fail(ERROR_CODES.UNKNOWN_NODE, `unknown node ${nodeId}`, { nodeId });
    }
    const row = graph.status && graph.status[nodeId];
    return !!(row && row[network] === true);
  }

  return freezeDeep({
    networks: config.networkIds.slice(),
    faultPropagation: config.faultPropagation,
    criticalFailurePauseMode: config.criticalFailurePauseMode,
    playerRoutesNetworksManually: true,
    createGraph,
    addNode,
    addEdge,
    breakEdge,
    repairEdge,
    evaluate,
    acknowledgePause,
    isPowered,
  });
}

module.exports = {
  ERROR_CODES,
  DEFAULT_CRITICAL_NODE_IDS,
  InfrastructureError,
  createInfrastructureRules,
};
