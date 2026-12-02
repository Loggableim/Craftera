'use strict';

const { fail } = require('./errors');
const { isPlainObject } = require('./canonical');
const { assertIdentifier } = require('./names');
const { assertCanAct } = require('./lifecycle');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { consume } = require('./resources');
const { breakLink } = require('./plant');

/**
 * Alerts, a threat director, waves, integrity, sabotage, and repair.
 * A strike subtracts the named alert from pressure plus the director level.
 * Surplus below zero is not stored. Integrity does not fall below zero.
 * The tick does not raise an alert, escalate, strike, or repair.
 * A draw stays on the draw-random command.
 */

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function emptyDefense() {
  return {
    alerts: {},
    director: { armed: false, level: 0, step: 1, ceiling: 0 },
    waves: {},
    nextWaveSeq: 1,
    integrity: {},
    acts: {},
    nextActSeq: 1,
  };
}

function readDefense(state) {
  const defense = state.defense && isPlainObject(state.defense) ? state.defense : emptyDefense();
  const director = defense.director && isPlainObject(defense.director)
    ? defense.director
    : emptyDefense().director;
  return {
    alerts: defense.alerts || {},
    director: {
      armed: director.armed === true,
      level: director.level || 0,
      step: director.step || 1,
      ceiling: director.ceiling || 0,
    },
    waves: defense.waves || {},
    nextWaveSeq: defense.nextWaveSeq || 1,
    integrity: defense.integrity || {},
    acts: defense.acts || {},
    nextActSeq: defense.nextActSeq || 1,
  };
}

function copyDefense(defense, patch) {
  return {
    alerts: Object.hasOwn(patch, 'alerts') ? patch.alerts : defense.alerts,
    director: Object.hasOwn(patch, 'director') ? patch.director : defense.director,
    waves: Object.hasOwn(patch, 'waves') ? patch.waves : defense.waves,
    nextWaveSeq: Object.hasOwn(patch, 'nextWaveSeq') ? patch.nextWaveSeq : defense.nextWaveSeq,
    integrity: Object.hasOwn(patch, 'integrity') ? patch.integrity : defense.integrity,
    acts: Object.hasOwn(patch, 'acts') ? patch.acts : defense.acts,
    nextActSeq: Object.hasOwn(patch, 'nextActSeq') ? patch.nextActSeq : defense.nextActSeq,
  };
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function requireAlert(defense, name) {
  if (!Object.hasOwn(defense.alerts, name)) {
    fail('unknown-alert', `unknown alert ${name}`);
  }
  return defense.alerts[name];
}

function requireIntegrity(defense, id) {
  if (!Object.hasOwn(defense.integrity, id)) {
    fail('unknown-integrity', `entity ${id} has no integrity`);
  }
  return defense.integrity[id];
}

function entityInDefense(state, id) {
  const defense = readDefense(state);
  if (Object.hasOwn(defense.integrity, id)) return true;
  const waveIds = Object.keys(defense.waves);
  for (let i = 0; i < waveIds.length; i += 1) {
    if (defense.waves[waveIds[i]].targets.indexOf(id) !== -1) return true;
  }
  const actIds = Object.keys(defense.acts);
  for (let i = 0; i < actIds.length; i += 1) {
    const act = defense.acts[actIds[i]];
    if (act.actor === id || act.target === id) return true;
    if (act.link && (act.link.from === id || act.link.to === id)) return true;
  }
  return false;
}

function defineAlert(state, name, min, max, value) {
  assertIdentifier(name, 'invalid-payload', 'alert name must be an identifier');
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || !Number.isSafeInteger(value)) {
    fail('invalid-payload', 'alert bounds and value must be safe integers');
  }
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  if (value < min || value > max) {
    fail('invalid-payload', 'value must lie between min and max');
  }
  const defense = readDefense(state);
  if (Object.hasOwn(defense.alerts, name)) {
    fail('duplicate-alert', `alert ${name} is already defined`);
  }
  const alerts = copyMap(defense.alerts);
  alerts[name] = { min, max, value };
  return appendEvent(copyState(state, { defense: copyDefense(defense, { alerts }) }), {
    type: 'alert-defined',
    name,
    min,
    max,
    value,
  });
}

function raiseAlert(state, name, delta) {
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', 'alert delta must be a non-zero safe integer');
  }
  const defense = readDefense(state);
  const current = requireAlert(defense, name);
  const value = current.value + delta;
  if (!Number.isSafeInteger(value)) fail('amount-overflow', `alert ${name} would overflow`);
  if (value < current.min || value > current.max) {
    fail('out-of-bounds', `alert ${name} would leave ${current.min}..${current.max}`);
  }
  const alerts = copyMap(defense.alerts);
  alerts[name] = { min: current.min, max: current.max, value };
  return appendEvent(copyState(state, { defense: copyDefense(defense, { alerts }) }), {
    type: 'alert-raised',
    name,
    delta,
    previous: current.value,
    value,
    min: current.min,
    max: current.max,
  });
}

function armDirector(state, level, step, ceiling) {
  if (!Number.isSafeInteger(level) || level < 0) {
    fail('invalid-payload', 'director level must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(step) || step < 1) {
    fail('invalid-payload', 'director step must be a positive safe integer');
  }
  if (!Number.isSafeInteger(ceiling) || ceiling < level) {
    fail('invalid-payload', 'director ceiling must be a safe integer at or above level');
  }
  const defense = readDefense(state);
  if (defense.director.armed) fail('duplicate-director', 'a director is already armed');
  const director = { armed: true, level, step, ceiling };
  return appendEvent(copyState(state, { defense: copyDefense(defense, { director }) }), {
    type: 'director-armed',
    level,
    step,
    ceiling,
  });
}

function escalate(state) {
  const defense = readDefense(state);
  const director = defense.director;
  if (!director.armed) fail('director-unarmed', 'no director is armed');
  if (director.level >= director.ceiling) {
    fail('director-capped', `director level is already ${director.ceiling}`);
  }
  const sum = director.level + director.step;
  if (!Number.isSafeInteger(sum)) fail('amount-overflow', 'director level would overflow');
  const level = sum > director.ceiling ? director.ceiling : sum;
  const applied = level - director.level;
  const next = {
    armed: true,
    level,
    step: director.step,
    ceiling: director.ceiling,
  };
  return appendEvent(copyState(state, { defense: copyDefense(defense, { director: next }) }), {
    type: 'director-escalated',
    previous: director.level,
    applied,
    level,
    ceiling: director.ceiling,
    capped: sum > director.ceiling,
  });
}

function openIntegrity(state, id, max) {
  requireEntity(state, id);
  if (!Number.isSafeInteger(max) || max < 1) {
    fail('invalid-payload', 'integrity max must be a positive safe integer');
  }
  const defense = readDefense(state);
  if (Object.hasOwn(defense.integrity, id)) {
    fail('duplicate-integrity', `entity ${id} already has integrity`);
  }
  const integrity = copyMap(defense.integrity);
  integrity[id] = { max, value: max };
  return appendEvent(copyState(state, { defense: copyDefense(defense, { integrity }) }), {
    type: 'integrity-opened',
    entityId: id,
    max,
    value: max,
  });
}

function writeIntegrity(defense, id, row) {
  const integrity = copyMap(defense.integrity);
  integrity[id] = row;
  return copyDefense(defense, { integrity });
}

function applyHarm(defense, id, amount) {
  const current = requireIntegrity(defense, id);
  const applied = amount > current.value ? current.value : amount;
  const value = current.value - applied;
  return {
    defense: writeIntegrity(defense, id, { max: current.max, value }),
    applied,
    value,
    max: current.max,
  };
}

function inflict(state, id, amount) {
  requireEntity(state, id);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'damage amount must be a positive safe integer');
  }
  const defense = readDefense(state);
  const current = requireIntegrity(defense, id);
  if (current.value === 0) fail('integrity-down', `entity ${id} has no integrity left`);
  const harmed = applyHarm(defense, id, amount);
  return appendEvent(copyState(state, { defense: harmed.defense }), {
    type: 'integrity-harmed',
    entityId: id,
    requested: amount,
    applied: harmed.applied,
    value: harmed.value,
    max: harmed.max,
  });
}

function normalizeTargets(state, defense, targets) {
  if (!Array.isArray(targets) || targets.length === 0) {
    fail('invalid-payload', 'targets must be a non-empty array');
  }
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < targets.length; i += 1) {
    if (!Object.hasOwn(targets, i) || typeof targets[i] !== 'string') {
      fail('invalid-payload', `targets[${i}] must be an entity id`);
    }
    const id = targets[i];
    assertIdentifier(id, 'invalid-payload', 'target must be an identifier');
    requireEntity(state, id);
    requireIntegrity(defense, id);
    if (seen.has(id)) fail('invalid-payload', `target ${id} is repeated`);
    seen.add(id);
    normalized.push(id);
  }
  normalized.sort();
  return normalized;
}

function armWave(state, name, pressure, alert, targets) {
  assertIdentifier(name, 'invalid-payload', 'wave name must be an identifier');
  if (!Number.isSafeInteger(pressure) || pressure < 1) {
    fail('invalid-payload', 'pressure must be a positive safe integer');
  }
  assertIdentifier(alert, 'invalid-payload', 'alert name must be an identifier');
  const defense = readDefense(state);
  requireAlert(defense, alert);
  const storedTargets = normalizeTargets(state, defense, targets);
  const seq = defense.nextWaveSeq;
  if (!Number.isSafeInteger(seq) || seq < 1) {
    fail('invalid-id', 'wave sequence must be a positive safe integer');
  }
  const nextWaveSeq = seq + 1;
  if (!Number.isSafeInteger(nextWaveSeq)) fail('amount-overflow', 'wave sequence is exhausted');
  const id = `w${seq}`;
  const waves = copyMap(defense.waves);
  waves[id] = {
    name,
    pressure,
    alert,
    status: 'armed',
    targets: storedTargets,
  };
  return appendEvent(copyState(state, {
    defense: copyDefense(defense, { waves, nextWaveSeq }),
  }), {
    type: 'wave-armed',
    waveId: id,
    name,
    pressure,
    alert,
    targets: storedTargets.slice(),
  });
}

function strikeWave(state, id) {
  const defense = readDefense(state);
  if (!Object.hasOwn(defense.waves, id)) fail('unknown-wave', `unknown wave ${id}`);
  const wave = defense.waves[id];
  if (wave.status !== 'armed') fail('wave-closed', `wave ${id} is ${wave.status}`);
  const alert = requireAlert(defense, wave.alert);
  const level = defense.director.armed ? defense.director.level : 0;
  const raw = wave.pressure + level;
  if (!Number.isSafeInteger(raw)) fail('amount-overflow', 'wave pressure would overflow');
  const mitigated = raw > alert.value ? raw - alert.value : 0;
  let nextDefense = defense;
  const hits = [];
  for (let i = 0; i < wave.targets.length; i += 1) {
    const target = wave.targets[i];
    const harmed = applyHarm(nextDefense, target, mitigated);
    nextDefense = harmed.defense;
    hits.push({ id: target, applied: harmed.applied, value: harmed.value });
  }
  const waves = copyMap(nextDefense.waves);
  waves[id] = {
    name: wave.name,
    pressure: wave.pressure,
    alert: wave.alert,
    status: 'struck',
    targets: wave.targets.slice(),
  };
  return appendEvent(copyState(state, { defense: copyDefense(nextDefense, { waves }) }), {
    type: 'wave-struck',
    waveId: id,
    name: wave.name,
    pressure: wave.pressure,
    level,
    alert: wave.alert,
    alertValue: alert.value,
    mitigated,
    targets: hits,
  });
}

function repair(state, id, stock, resource, amount) {
  requireEntity(state, id);
  requireEntity(state, stock);
  assertIdentifier(resource, 'invalid-payload', 'repair resource must be an identifier');
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'repair amount must be a positive safe integer');
  }
  const defense = readDefense(state);
  const current = requireIntegrity(defense, id);
  if (current.value >= current.max) fail('integrity-full', `entity ${id} is at full integrity`);
  const spent = consume(state, stock, resource, amount);
  const room = current.max - current.value;
  const applied = amount > room ? room : amount;
  const value = current.value + applied;
  const nextDefense = writeIntegrity(readDefense(spent), id, { max: current.max, value });
  return appendEvent(copyState(spent, { defense: nextDefense }), {
    type: 'integrity-repaired',
    entityId: id,
    stock,
    resource,
    requested: amount,
    applied,
    value,
    max: current.max,
  });
}

function sabotage(state, actor, target, amount, link) {
  if (actor === target) fail('same-entity', 'sabotage needs two entities');
  requireEntity(state, actor);
  requireEntity(state, target);
  assertCanAct(state, actor);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'damage amount must be a positive safe integer');
  }
  const defense = readDefense(state);
  const current = requireIntegrity(defense, target);
  if (current.value === 0) fail('integrity-down', `entity ${target} has no integrity left`);
  const harmed = applyHarm(defense, target, amount);
  let next = copyState(state, { defense: harmed.defense });
  if (link) {
    next = breakLink(next, link.network, link.from, link.to);
  }
  const after = readDefense(next);
  const seq = after.nextActSeq;
  if (!Number.isSafeInteger(seq) || seq < 1) {
    fail('invalid-id', 'act sequence must be a positive safe integer');
  }
  const nextActSeq = seq + 1;
  if (!Number.isSafeInteger(nextActSeq)) fail('amount-overflow', 'act sequence is exhausted');
  const actId = `a${seq}`;
  const acts = copyMap(after.acts);
  acts[actId] = {
    actor,
    target,
    amount,
    link: link ? { network: link.network, from: link.from, to: link.to } : null,
  };
  const event = {
    type: 'sabotage-committed',
    actId,
    actor,
    target,
    requested: amount,
    applied: harmed.applied,
    value: harmed.value,
  };
  if (link) {
    event.network = link.network;
    event.from = link.from;
    event.to = link.to;
  }
  return appendEvent(copyState(next, {
    defense: copyDefense(after, { acts, nextActSeq }),
  }), event);
}

module.exports = {
  emptyDefense,
  entityInDefense,
  defineAlert,
  raiseAlert,
  armDirector,
  escalate,
  openIntegrity,
  inflict,
  armWave,
  strikeWave,
  repair,
  sabotage,
};
