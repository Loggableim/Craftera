'use strict';

const { fail } = require('./errors');
const { isPlainObject } = require('./canonical');
const { assertIdentifier } = require('./names');
const { assertCanAct } = require('./lifecycle');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { consume, produce } = require('./resources');

/**
 * Generic structures, posts, and utility links.
 * A link is directed and is never created on its own.
 * A node feeds a network only while it is up and its own needs are met.
 * Breaking the last path turns downstream needs dark. Another intact path
 * keeps them live. The tick does not build, staff, or reroute.
 */

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function emptyPlant() {
  return {
    structures: {},
    posts: {},
    networks: {},
    links: {},
    supplies: {},
    needs: {},
    status: {},
  };
}

function readPlant(state) {
  const plant = state.plant && isPlainObject(state.plant) ? state.plant : {};
  return {
    structures: plant.structures || {},
    posts: plant.posts || {},
    networks: plant.networks || {},
    links: plant.links || {},
    supplies: plant.supplies || {},
    needs: plant.needs || {},
    status: plant.status || {},
  };
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function requireNetwork(plant, name) {
  if (!Object.hasOwn(plant.networks, name)) {
    fail('unknown-network', `unknown network ${name}`);
  }
}

function requireStructure(plant, id) {
  if (!Object.hasOwn(plant.structures, id)) {
    fail('unknown-structure', `entity ${id} has no structure`);
  }
  return plant.structures[id];
}

function entityInPlant(state, id) {
  const plant = readPlant(state);
  if (Object.hasOwn(plant.structures, id)) return true;
  if (Object.hasOwn(plant.posts, id)) return true;
  if (Object.hasOwn(plant.supplies, id)) return true;
  if (Object.hasOwn(plant.needs, id)) return true;
  const networks = Object.keys(plant.links);
  for (let i = 0; i < networks.length; i += 1) {
    const edges = plant.links[networks[i]];
    for (let j = 0; j < edges.length; j += 1) {
      if (edges[j].from === id || edges[j].to === id) return true;
    }
  }
  return false;
}

function copyStructure(structure) {
  const materials = [];
  for (let i = 0; i < structure.materials.length; i += 1) {
    materials.push({
      resource: structure.materials[i].resource,
      amount: structure.materials[i].amount,
    });
  }
  const copy = {
    status: structure.status,
    workRequired: structure.workRequired,
    workDone: structure.workDone,
    wear: structure.wear,
    conditionMax: structure.conditionMax,
    condition: structure.condition,
    stock: structure.stock,
    materials,
    finished: structure.finished === true,
  };
  if (structure.output) {
    copy.output = {
      resource: structure.output.resource,
      amount: structure.output.amount,
      stock: structure.output.stock,
    };
  }
  return copy;
}

function normalizeMaterials(state, materials) {
  if (!Array.isArray(materials) || materials.length === 0) {
    fail('invalid-payload', 'materials must be a non-empty array');
  }
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < materials.length; i += 1) {
    if (!Object.hasOwn(materials, i) || !isPlainObject(materials[i])) {
      fail('invalid-payload', `materials[${i}] must be an object`);
    }
    const item = materials[i];
    const keys = Object.keys(item);
    for (let k = 0; k < keys.length; k += 1) {
      if (keys[k] !== 'resource' && keys[k] !== 'amount') {
        fail('invalid-payload', `materials[${i}] has unknown field ${keys[k]}`);
      }
    }
    assertIdentifier(item.resource, 'invalid-payload', 'material resource must be an identifier');
    if (!Object.hasOwn(state.resources, item.resource)) {
      fail('unknown-resource', `unknown resource ${item.resource}`);
    }
    if (!Number.isSafeInteger(item.amount) || item.amount < 1) {
      fail('invalid-payload', 'material amount must be a positive safe integer');
    }
    if (seen.has(item.resource)) {
      fail('invalid-payload', `material ${item.resource} is repeated`);
    }
    seen.add(item.resource);
    normalized.push({ resource: item.resource, amount: item.amount });
  }
  normalized.sort((a, b) => {
    if (a.resource < b.resource) return -1;
    if (a.resource > b.resource) return 1;
    return 0;
  });
  return normalized;
}

function canForward(plant, id) {
  if (!Object.hasOwn(plant.structures, id)) return true;
  return plant.structures[id].status === 'up';
}

function intrinsic(plant, id, network, status) {
  const row = plant.supplies[id];
  if (!row || row[network] !== true) return false;
  if (Object.hasOwn(plant.structures, id) && plant.structures[id].status !== 'up') return false;
  const needs = plant.needs[id] || [];
  for (let i = 0; i < needs.length; i += 1) {
    const needed = needs[i];
    if (!status[id] || status[id][needed] !== true) return false;
  }
  return true;
}

function reachable(plant, network, status) {
  const edges = plant.links[network] || [];
  const outgoing = {};
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    if (edge.broken) continue;
    if (!outgoing[edge.from]) outgoing[edge.from] = [];
    outgoing[edge.from].push(edge.to);
  }
  const fromIds = Object.keys(outgoing);
  for (let i = 0; i < fromIds.length; i += 1) outgoing[fromIds[i]].sort();
  const sources = [];
  const suppliers = Object.keys(plant.supplies).sort();
  for (let i = 0; i < suppliers.length; i += 1) {
    const id = suppliers[i];
    if (intrinsic(plant, id, network, status)) sources.push(id);
  }
  const seen = {};
  const queue = [];
  for (let i = 0; i < sources.length; i += 1) {
    seen[sources[i]] = true;
    queue.push(sources[i]);
  }
  while (queue.length > 0) {
    const id = queue.shift();
    if (!canForward(plant, id)) continue;
    const nexts = outgoing[id] || [];
    for (let i = 0; i < nexts.length; i += 1) {
      const to = nexts[i];
      if (seen[to]) continue;
      seen[to] = true;
      queue.push(to);
    }
  }
  return seen;
}

function resolveStatus(plant) {
  const status = {};
  let guard = 0;
  let changed = true;
  while (changed) {
    changed = false;
    guard += 1;
    if (guard > 32) fail('invalid-plant', 'utility resolution did not settle');
    const networks = Object.keys(plant.networks).sort();
    for (let n = 0; n < networks.length; n += 1) {
      const network = networks[n];
      const reached = reachable(plant, network, status);
      const ids = Object.keys(plant.needs).sort();
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i];
        if (plant.needs[id].indexOf(network) === -1) continue;
        const live = reached[id] === true;
        if (!status[id]) status[id] = {};
        if (status[id][network] !== live) {
          status[id][network] = live;
          changed = true;
        }
      }
    }
  }
  return status;
}

function statusLists(status) {
  const live = [];
  const dark = [];
  const ids = Object.keys(status).sort();
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i];
    const networks = Object.keys(status[id]).sort();
    for (let n = 0; n < networks.length; n += 1) {
      const network = networks[n];
      const row = { id, network };
      if (status[id][network] === true) live.push(row);
      else dark.push(row);
    }
  }
  return { live, dark };
}

function withStatus(state, plant, event) {
  const status = resolveStatus(plant);
  const nextPlant = {
    structures: plant.structures,
    posts: plant.posts,
    networks: plant.networks,
    links: plant.links,
    supplies: plant.supplies,
    needs: plant.needs,
    status,
  };
  const recorded = appendEvent(copyState(state, { plant: nextPlant }), event);
  const lists = statusLists(status);
  return appendEvent(recorded, {
    type: 'utilities-resolved',
    live: lists.live,
    dark: lists.dark,
  });
}

function writeStructure(plant, id, structure) {
  const structures = copyMap(plant.structures);
  structures[id] = structure;
  return {
    structures,
    posts: plant.posts,
    networks: plant.networks,
    links: plant.links,
    supplies: plant.supplies,
    needs: plant.needs,
    status: plant.status,
  };
}

function openStructure(state, id, work, wear, condition, stock, materials) {
  requireEntity(state, id);
  requireEntity(state, stock);
  if (!Object.hasOwn(state.inventories, stock)) {
    fail('unknown-inventory', `entity ${stock} has no inventory`);
  }
  if (!Number.isSafeInteger(work) || work < 1) {
    fail('invalid-payload', 'work must be a positive safe integer');
  }
  if (!Number.isSafeInteger(wear) || wear < 1) {
    fail('invalid-payload', 'wear must be a positive safe integer');
  }
  if (!Number.isSafeInteger(condition) || condition < 1) {
    fail('invalid-payload', 'condition must be a positive safe integer');
  }
  const plant = readPlant(state);
  if (Object.hasOwn(plant.structures, id)) {
    fail('duplicate-structure', `entity ${id} already has a structure`);
  }
  const structure = {
    status: 'planned',
    workRequired: work,
    workDone: 0,
    wear,
    conditionMax: condition,
    condition,
    stock,
    materials: normalizeMaterials(state, materials),
    finished: false,
  };
  return appendEvent(copyState(state, { plant: writeStructure(plant, id, structure) }), {
    type: 'structure-opened',
    entityId: id,
    work,
    wear,
    condition,
    stock,
    materials: structure.materials,
  });
}

function startStructure(state, id) {
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  if (current.status !== 'planned') {
    fail('structure-not-ready', `structure ${id} is ${current.status}`);
  }
  let next = state;
  for (let i = 0; i < current.materials.length; i += 1) {
    const item = current.materials[i];
    next = consume(next, current.stock, item.resource, item.amount);
  }
  const started = copyStructure(current);
  started.status = 'building';
  const nextPlant = writeStructure(readPlant(next), id, started);
  return appendEvent(copyState(next, { plant: nextPlant }), {
    type: 'structure-started',
    entityId: id,
    stock: current.stock,
    materials: current.materials,
  });
}

function workStructure(state, id, amount) {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'work amount must be a positive safe integer');
  }
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  if (current.status !== 'building') {
    fail('structure-not-ready', `structure ${id} is ${current.status}`);
  }
  const sum = current.workDone + amount;
  if (!Number.isSafeInteger(sum)) fail('amount-overflow', 'work would overflow');
  const workDone = sum > current.workRequired ? current.workRequired : sum;
  const applied = workDone - current.workDone;
  const next = copyStructure(current);
  next.workDone = workDone;
  if (workDone >= current.workRequired) next.status = 'ready';
  return appendEvent(copyState(state, { plant: writeStructure(plant, id, next) }), {
    type: 'structure-worked',
    entityId: id,
    requested: amount,
    applied,
    workDone,
    status: next.status,
  });
}

function finishStructure(state, id) {
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  if (current.status !== 'ready') {
    fail('structure-not-ready', `structure ${id} is ${current.status}`);
  }
  const next = copyStructure(current);
  next.status = 'up';
  next.finished = true;
  next.condition = current.conditionMax;
  return withStatus(state, writeStructure(plant, id, next), {
    type: 'structure-finished',
    entityId: id,
    condition: next.condition,
  });
}

function openPost(state, id, slots) {
  if (!Number.isSafeInteger(slots) || slots < 1) {
    fail('invalid-payload', 'slots must be a positive safe integer');
  }
  const plant = readPlant(state);
  const structure = requireStructure(plant, id);
  if (structure.status !== 'up' && structure.status !== 'down') {
    fail('structure-not-ready', `structure ${id} is ${structure.status}`);
  }
  if (Object.hasOwn(plant.posts, id)) {
    fail('duplicate-post', `structure ${id} already has a post`);
  }
  const posts = copyMap(plant.posts);
  posts[id] = { slots, holders: [], locked: [] };
  return appendEvent(copyState(state, {
    plant: {
      structures: plant.structures,
      posts,
      networks: plant.networks,
      links: plant.links,
      supplies: plant.supplies,
      needs: plant.needs,
      status: plant.status,
    },
  }), {
    type: 'post-opened',
    entityId: id,
    slots,
  });
}

function requirePost(plant, id) {
  if (!Object.hasOwn(plant.posts, id)) fail('unknown-post', `structure ${id} has no post`);
  return plant.posts[id];
}

function writePost(plant, id, post) {
  const posts = copyMap(plant.posts);
  posts[id] = post;
  return {
    structures: plant.structures,
    posts,
    networks: plant.networks,
    links: plant.links,
    supplies: plant.supplies,
    needs: plant.needs,
    status: plant.status,
  };
}

function seat(state, postId, id) {
  requireEntity(state, id);
  assertCanAct(state, id);
  const plant = readPlant(state);
  const post = requirePost(plant, postId);
  if (post.holders.indexOf(id) !== -1) fail('already-seated', `${id} is already seated at ${postId}`);
  if (post.holders.length >= post.slots) fail('post-full', `post ${postId} has no open slot`);
  const holders = post.holders.concat([id]).sort();
  return appendEvent(copyState(state, {
    plant: writePost(plant, postId, { slots: post.slots, holders, locked: post.locked.slice() }),
  }), {
    type: 'worker-seated',
    entityId: postId,
    workerId: id,
  });
}

function lockPost(state, postId, id) {
  const plant = readPlant(state);
  const post = requirePost(plant, postId);
  if (post.holders.indexOf(id) === -1) fail('not-seated', `${id} is not seated at ${postId}`);
  if (post.locked.indexOf(id) !== -1) fail('already-locked', `${id} is already locked at ${postId}`);
  const locked = post.locked.concat([id]).sort();
  return appendEvent(copyState(state, {
    plant: writePost(plant, postId, { slots: post.slots, holders: post.holders.slice(), locked }),
  }), {
    type: 'post-locked',
    entityId: postId,
    workerId: id,
  });
}

function unlockPost(state, postId, id) {
  const plant = readPlant(state);
  const post = requirePost(plant, postId);
  if (post.locked.indexOf(id) === -1) fail('not-locked', `${id} is not locked at ${postId}`);
  const locked = [];
  for (let i = 0; i < post.locked.length; i += 1) {
    if (post.locked[i] !== id) locked.push(post.locked[i]);
  }
  return appendEvent(copyState(state, {
    plant: writePost(plant, postId, { slots: post.slots, holders: post.holders.slice(), locked }),
  }), {
    type: 'post-unlocked',
    entityId: postId,
    workerId: id,
  });
}

function unseat(state, postId, id) {
  const plant = readPlant(state);
  const post = requirePost(plant, postId);
  if (post.holders.indexOf(id) === -1) fail('not-seated', `${id} is not seated at ${postId}`);
  if (post.locked.indexOf(id) !== -1) fail('post-locked', `${id} is locked at ${postId}`);
  const holders = [];
  for (let i = 0; i < post.holders.length; i += 1) {
    if (post.holders[i] !== id) holders.push(post.holders[i]);
  }
  return appendEvent(copyState(state, {
    plant: writePost(plant, postId, { slots: post.slots, holders, locked: post.locked.slice() }),
  }), {
    type: 'worker-unseated',
    entityId: postId,
    workerId: id,
  });
}

function setOutput(state, id, resource, amount, stock) {
  requireEntity(state, stock);
  if (!Object.hasOwn(state.inventories, stock)) {
    fail('unknown-inventory', `entity ${stock} has no inventory`);
  }
  assertIdentifier(resource, 'invalid-payload', 'output resource must be an identifier');
  if (!Object.hasOwn(state.resources, resource)) fail('unknown-resource', `unknown resource ${resource}`);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'output amount must be a positive safe integer');
  }
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  const next = copyStructure(current);
  next.output = { resource, amount, stock };
  return appendEvent(copyState(state, { plant: writeStructure(plant, id, next) }), {
    type: 'output-set',
    entityId: id,
    resource,
    amount,
    stock,
  });
}

function needsAreLive(plant, id) {
  const needs = plant.needs[id] || [];
  for (let i = 0; i < needs.length; i += 1) {
    const network = needs[i];
    if (!plant.status[id] || plant.status[id][network] !== true) return network;
  }
  return null;
}

function runStructure(state, id) {
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  if (current.status !== 'up') {
    fail(current.status === 'down' ? 'structure-down' : 'structure-not-ready', `structure ${id} is ${current.status}`);
  }
  if (!current.output) fail('no-output', `structure ${id} has no output`);
  if (Object.hasOwn(plant.posts, id)) {
    const holders = plant.posts[id].holders;
    if (holders.length < 1) fail('unstaffed', `structure ${id} has no seated worker`);
    for (let i = 0; i < holders.length; i += 1) assertCanAct(state, holders[i]);
  }
  const dark = needsAreLive(plant, id);
  if (dark) fail('utility-dark', `structure ${id} lacks ${dark}`);
  const applied = current.wear < current.condition ? current.wear : current.condition;
  const condition = current.condition - applied;
  const next = copyStructure(current);
  next.condition = condition;
  if (condition === 0) next.status = 'down';
  const produced = produce(state, current.output.stock, current.output.resource, current.output.amount);
  const planted = writeStructure(readPlant(produced), id, next);
  return withStatus(produced, planted, {
    type: 'structure-ran',
    entityId: id,
    resource: current.output.resource,
    amount: current.output.amount,
    stock: current.output.stock,
    wear: applied,
    condition,
    status: next.status,
  });
}

function maintainStructure(state, id, stock, resource, amount) {
  requireEntity(state, stock);
  assertIdentifier(resource, 'invalid-payload', 'maintenance resource must be an identifier');
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'maintenance amount must be a positive safe integer');
  }
  const plant = readPlant(state);
  const current = requireStructure(plant, id);
  if (current.finished !== true) fail('structure-not-ready', `structure ${id} is not finished`);
  const spent = consume(state, stock, resource, amount);
  const next = copyStructure(requireStructure(readPlant(spent), id));
  const sum = next.condition + amount;
  if (!Number.isSafeInteger(sum)) fail('amount-overflow', 'condition would overflow');
  next.condition = sum > next.conditionMax ? next.conditionMax : sum;
  if (next.condition > 0 && next.status === 'down') next.status = 'up';
  return withStatus(spent, writeStructure(readPlant(spent), id, next), {
    type: 'structure-maintained',
    entityId: id,
    stock,
    resource,
    amount,
    condition: next.condition,
    status: next.status,
  });
}

function defineNetwork(state, name) {
  assertIdentifier(name, 'invalid-payload', 'network name must be an identifier');
  const plant = readPlant(state);
  if (Object.hasOwn(plant.networks, name)) fail('duplicate-network', `network ${name} is already defined`);
  const networks = copyMap(plant.networks);
  networks[name] = {};
  const links = copyMap(plant.links);
  links[name] = [];
  return appendEvent(copyState(state, {
    plant: {
      structures: plant.structures,
      posts: plant.posts,
      networks,
      links,
      supplies: plant.supplies,
      needs: plant.needs,
      status: plant.status,
    },
  }), {
    type: 'network-defined',
    network: name,
  });
}

function supply(state, id, network) {
  requireEntity(state, id);
  const plant = readPlant(state);
  requireNetwork(plant, network);
  const supplies = copyMap(plant.supplies);
  const row = Object.hasOwn(supplies, id) ? copyMap(supplies[id]) : {};
  if (row[network] === true) fail('duplicate-supply', `${id} already supplies ${network}`);
  row[network] = true;
  supplies[id] = row;
  return withStatus(state, {
    structures: plant.structures,
    posts: plant.posts,
    networks: plant.networks,
    links: plant.links,
    supplies,
    needs: plant.needs,
    status: plant.status,
  }, {
    type: 'network-supplied',
    entityId: id,
    network,
  });
}

function needUtility(state, id, network) {
  requireEntity(state, id);
  const plant = readPlant(state);
  requireNetwork(plant, network);
  const needs = copyMap(plant.needs);
  const list = Object.hasOwn(needs, id) ? needs[id].slice() : [];
  if (list.indexOf(network) !== -1) fail('duplicate-utility', `${id} already needs ${network}`);
  list.push(network);
  list.sort();
  needs[id] = list;
  return withStatus(state, {
    structures: plant.structures,
    posts: plant.posts,
    networks: plant.networks,
    links: plant.links,
    supplies: plant.supplies,
    needs,
    status: plant.status,
  }, {
    type: 'utility-needed',
    entityId: id,
    network,
  });
}

function findLink(edges, from, to) {
  for (let i = 0; i < edges.length; i += 1) {
    if (edges[i].from === from && edges[i].to === to) return i;
  }
  return -1;
}

function sortLinks(edges) {
  return edges.slice().sort((a, b) => {
    if (a.from < b.from) return -1;
    if (a.from > b.from) return 1;
    if (a.to < b.to) return -1;
    if (a.to > b.to) return 1;
    return 0;
  });
}

function connect(state, network, from, to) {
  if (from === to) fail('same-entity', 'a link needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  const plant = readPlant(state);
  requireNetwork(plant, network);
  const links = copyMap(plant.links);
  const edges = (links[network] || []).slice();
  if (findLink(edges, from, to) !== -1) {
    fail('duplicate-link', `${network} already links ${from} to ${to}`);
  }
  edges.push({ from, to, broken: false });
  links[network] = sortLinks(edges);
  return withStatus(state, {
    structures: plant.structures,
    posts: plant.posts,
    networks: plant.networks,
    links,
    supplies: plant.supplies,
    needs: plant.needs,
    status: plant.status,
  }, {
    type: 'link-connected',
    network,
    from,
    to,
  });
}

function setBroken(state, network, from, to, broken) {
  if (from === to) fail('same-entity', 'a link needs two entities');
  const plant = readPlant(state);
  requireNetwork(plant, network);
  const links = copyMap(plant.links);
  const edges = (links[network] || []).map((edge) => ({
    from: edge.from,
    to: edge.to,
    broken: edge.broken === true,
  }));
  const index = findLink(edges, from, to);
  if (index === -1) fail('unknown-link', `${network} has no link from ${from} to ${to}`);
  if (edges[index].broken === broken) {
    fail(broken ? 'already-broken' : 'already-intact', `${network} link ${from} to ${to} is ${broken ? 'broken' : 'intact'}`);
  }
  edges[index] = { from, to, broken };
  links[network] = edges;
  return withStatus(state, {
    structures: plant.structures,
    posts: plant.posts,
    networks: plant.networks,
    links,
    supplies: plant.supplies,
    needs: plant.needs,
    status: plant.status,
  }, {
    type: broken ? 'link-broken' : 'link-repaired',
    network,
    from,
    to,
  });
}

function breakLink(state, network, from, to) {
  return setBroken(state, network, from, to, true);
}

function repairLink(state, network, from, to) {
  return setBroken(state, network, from, to, false);
}

module.exports = {
  entityInPlant,
  openStructure,
  startStructure,
  workStructure,
  finishStructure,
  openPost,
  seat,
  lockPost,
  unlockPost,
  unseat,
  setOutput,
  runStructure,
  maintainStructure,
  defineNetwork,
  supply,
  needUtility,
  connect,
  breakLink,
  repairLink,
};
