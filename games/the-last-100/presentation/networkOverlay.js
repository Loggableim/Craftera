'use strict';

/**
 * Builds the plain dictionary apply_network_overlay expects.
 * Not a playable game and not a simulation tick.
 *
 * Infrastructure rules keep breakage in brokenEdgeIds. Each projected
 * edge is { from, to, network, broken }. An edge is broken when
 * edge.broken is true or its id is listed in brokenEdgeIds.
 * Edges missing from, to, or network are omitted.
 */

function brokenIds(graph) {
  const ids = {};
  const raw = graph && Array.isArray(graph.brokenEdgeIds) ? graph.brokenEdgeIds : [];
  for (let i = 0; i < raw.length; i += 1) {
    if (typeof raw[i] === 'string' && raw[i] !== '') ids[raw[i]] = true;
  }
  return ids;
}

function isPresentId(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * @param {{ edges?: Array<object>, brokenEdgeIds?: string[] } | null | undefined} graph
 * @returns {{ edges: Array<{ from: string, to: string, network: string, broken: boolean }> }}
 */
function projectNetworkOverlay(graph) {
  const source = graph && typeof graph === 'object' ? graph : {};
  const incoming = Array.isArray(source.edges) ? source.edges : [];
  const broken = brokenIds(source);
  const edges = [];
  for (let i = 0; i < incoming.length; i += 1) {
    const edge = incoming[i];
    if (!edge || typeof edge !== 'object') continue;
    if (!isPresentId(edge.from) || !isPresentId(edge.to) || !isPresentId(edge.network)) {
      continue;
    }
    const id = typeof edge.id === 'string' ? edge.id : '';
    edges.push({
      from: edge.from,
      to: edge.to,
      network: edge.network,
      broken: edge.broken === true || (id !== '' && broken[id] === true),
    });
  }
  return { edges };
}

module.exports = {
  projectNetworkOverlay,
};
