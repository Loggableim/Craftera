'use strict';

const { fail } = require('./errors');
const { canonicalJson, isPlainObject } = require('./canonical');
const { sha256Hex } = require('./sha256');
const { SCHEMA_VERSION, STATE_FIELDS } = require('./state');
const { RNG_ALGORITHM } = require('./rng');
const { assertJournal } = require('./journal');

/**
 * Versioned save documents, deterministic schema migrations, and command logs.
 * The kernel does not write files. A host stores the canonical JSON.
 * Saves from earlier supported schema versions migrate step-by-step (N -> N+1)
 * after verifying the original stateHash. Future, mismatched, tampered, or
 * unknown schemas are rejected cleanly.
 */

const SAVE_FORMAT = 1;
const MIN_MIGRATABLE_SCHEMA = 1;
const SAVE_FIELDS = Object.freeze(['format', 'schemaVersion', 'state', 'stateHash']);
const REPLAY_FIELDS = Object.freeze(['batches', 'format', 'schemaVersion', 'seed']);
const SHA256_RE = /^[0-9a-f]{64}$/;
const OBJECT_FIELDS = Object.freeze([
  'defense',
  'entities',
  'exchange',
  'health',
  'inventories',
  'lives',
  'needs',
  'options',
  'plant',
  'proficiency',
  'records',
  'relationKinds',
  'relations',
  'resources',
  'rng',
  'roles',
  'skills',
]);

const HISTORICAL_SCHEMA_FIELDS = Object.freeze({
  1: Object.freeze(['entities', 'journal', 'nextEntitySeq', 'rng', 'schemaVersion', 'seed', 'tick']),
  2: Object.freeze([
    'entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq',
    'resources', 'rng', 'schemaVersion', 'seed', 'tick',
  ]),
  3: Object.freeze([
    'entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq',
    'nextRecordSeq', 'proficiency', 'records', 'resources', 'rng',
    'schemaVersion', 'seed', 'skills', 'tick',
  ]),
  4: Object.freeze([
    'entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq',
    'nextRecordSeq', 'options', 'proficiency', 'records', 'relationKinds',
    'relations', 'resources', 'rng', 'schemaVersion', 'seed', 'skills', 'tick',
  ]),
  5: Object.freeze([
    'entities', 'health', 'inventories', 'journal', 'lives', 'needs',
    'nextEntitySeq', 'nextRecordSeq', 'options', 'proficiency', 'records',
    'relationKinds', 'relations', 'resources', 'rng', 'roles',
    'schemaVersion', 'seed', 'skills', 'tick',
  ]),
  6: Object.freeze([
    'entities', 'health', 'inventories', 'journal', 'lives', 'needs',
    'nextEntitySeq', 'nextRecordSeq', 'options', 'plant', 'proficiency',
    'records', 'relationKinds', 'relations', 'resources', 'rng', 'roles',
    'schemaVersion', 'seed', 'skills', 'tick',
  ]),
  7: Object.freeze([
    'entities', 'exchange', 'health', 'inventories', 'journal', 'lives',
    'needs', 'nextEntitySeq', 'nextRecordSeq', 'options', 'plant',
    'proficiency', 'records', 'relationKinds', 'relations', 'resources',
    'rng', 'roles', 'schemaVersion', 'seed', 'skills', 'tick',
  ]),
  8: STATE_FIELDS,
});

function assertExactFields(value, fields, label, code) {
  const keys = Object.keys(value);
  if (keys.length !== fields.length) {
    fail(code, `${label} has ${keys.length} fields`);
  }
  for (let i = 0; i < fields.length; i += 1) {
    if (!Object.hasOwn(value, fields[i])) {
      fail(code, `${label} is missing ${fields[i]}`);
    }
  }
}

function assertFormat(format) {
  if (!Number.isInteger(format)) {
    fail('invalid-save', 'format must be an integer');
  }
  if (format !== SAVE_FORMAT) {
    fail('unsupported-format', `save format ${format} is not supported; this kernel supports format ${SAVE_FORMAT}`);
  }
}

function assertSchema(schemaVersion) {
  if (!Number.isInteger(schemaVersion)) {
    fail('invalid-save', 'schemaVersion must be an integer');
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    fail('unsupported-schema', `schema version ${schemaVersion} is not supported; this kernel supports schema ${SCHEMA_VERSION}`);
  }
}

function parseDocument(input, label, code) {
  let document = input;
  if (typeof input === 'string') {
    try {
      document = JSON.parse(input);
    } catch (err) {
      fail(code, `${label} is not JSON`);
    }
  }
  if (!isPlainObject(document)) {
    fail(code, `${label} must be an object or a JSON string`);
  }
  return document;
}

function assertUint32(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
    fail('invalid-save', `${label} must be a uint32`);
  }
}

function assertHistoricalShape(state, version) {
  const expected = HISTORICAL_SCHEMA_FIELDS[version];
  if (!expected) return;
  assertExactFields(state, expected, `schema ${version} state`, 'invalid-save');
}

function makeAdditiveMigration(from, name, createDefaults) {
  const to = from + 1;
  return Object.freeze({
    from,
    to,
    name,
    migrate(state) {
      assertHistoricalShape(state, from);
      const defaults = createDefaults();
      const next = Object.assign({}, state, defaults, { schemaVersion: to });
      return next;
    },
  });
}

const BUILTIN_MIGRATIONS = Object.freeze([
  makeAdditiveMigration(1, 'add-resources-needs-health', () => ({
    resources: {},
    inventories: {},
    needs: {},
    health: {},
  })),
  makeAdditiveMigration(2, 'add-knowledge-skills-records', () => ({
    skills: {},
    proficiency: {},
    records: {},
    nextRecordSeq: 1,
  })),
  makeAdditiveMigration(3, 'add-relations-and-decisions', () => ({
    relationKinds: {},
    relations: {},
    options: {},
  })),
  makeAdditiveMigration(4, 'add-lifecycle-and-roles', () => ({
    lives: {},
    roles: {},
  })),
  makeAdditiveMigration(5, 'add-plant-structures-and-utilities', () => ({
    plant: {
      structures: {},
      posts: {},
      networks: {},
      links: {},
      supplies: {},
      needs: {},
      status: {},
    },
  })),
  makeAdditiveMigration(6, 'add-exchange-factions-deals-arrivals', () => ({
    exchange: {
      factions: {},
      trustKinds: {},
      trust: {},
      deals: {},
      nextDealSeq: 1,
      arrivals: {},
    },
  })),
  makeAdditiveMigration(7, 'add-defense-alerts-waves-integrity', () => ({
    defense: {
      alerts: {},
      director: { armed: false, level: 0, step: 1, ceiling: 0 },
      waves: {},
      nextWaveSeq: 1,
      integrity: {},
      acts: {},
      nextActSeq: 1,
    },
  })),
]);

function normalizeMigrationStep(step, index) {
  if (!isPlainObject(step)) {
    fail('invalid-migration', `migrations[${index}] must be a plain object`);
  }
  const keys = Object.keys(step);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (
      key !== 'from'
      && key !== 'to'
      && key !== 'name'
      && key !== 'migrate'
      && key !== 'allowDropEntities'
      && key !== 'allowDropRecords'
    ) {
      fail('invalid-migration', `migrations[${index}] has unknown field ${key}`);
    }
  }
  if (!Number.isSafeInteger(step.from) || step.from < MIN_MIGRATABLE_SCHEMA) {
    fail('invalid-migration', `migrations[${index}].from must be an integer >= ${MIN_MIGRATABLE_SCHEMA}`);
  }
  if (!Number.isSafeInteger(step.to) || step.to !== step.from + 1) {
    fail('invalid-migration', `migrations[${index}].to must equal from + 1`);
  }
  if (typeof step.name !== 'string' || step.name.trim().length === 0) {
    fail('invalid-migration', `migrations[${index}].name must be a non-empty string`);
  }
  if (typeof step.migrate !== 'function') {
    fail('invalid-migration', `migrations[${index}].migrate must be a function`);
  }
  if (Object.hasOwn(step, 'allowDropEntities') && typeof step.allowDropEntities !== 'boolean') {
    fail('invalid-migration', `migrations[${index}].allowDropEntities must be a boolean`);
  }
  if (Object.hasOwn(step, 'allowDropRecords') && typeof step.allowDropRecords !== 'boolean') {
    fail('invalid-migration', `migrations[${index}].allowDropRecords must be a boolean`);
  }
  return Object.freeze({
    from: step.from,
    to: step.to,
    name: step.name,
    migrate: step.migrate,
    allowDropEntities: Boolean(step.allowDropEntities),
    allowDropRecords: Boolean(step.allowDropRecords),
  });
}

function createMigrationRegistry(steps = []) {
  if (!Array.isArray(steps)) {
    fail('invalid-migration', 'migrations must be an array');
  }
  const byFrom = Object.create(null);
  const normalized = [];
  for (let i = 0; i < steps.length; i += 1) {
    const entry = normalizeMigrationStep(steps[i], i);
    if (Object.hasOwn(byFrom, String(entry.from))) {
      fail('invalid-migration', `duplicate migration from schema ${entry.from}`);
    }
    byFrom[String(entry.from)] = entry;
    normalized.push(entry);
  }
  normalized.sort((a, b) => a.from - b.from);
  return Object.freeze({
    steps: Object.freeze(normalized),
    byFrom: Object.freeze(byFrom),
  });
}

function resolveMigrationMap(options) {
  const byFrom = Object.create(null);
  if (options.useBuiltins !== false) {
    for (let i = 0; i < BUILTIN_MIGRATIONS.length; i += 1) {
      const step = BUILTIN_MIGRATIONS[i];
      byFrom[String(step.from)] = step;
    }
  }
  if (options.migrations !== undefined) {
    let customSteps;
    if (Array.isArray(options.migrations)) {
      customSteps = createMigrationRegistry(options.migrations).steps;
    } else if (isPlainObject(options.migrations) && Array.isArray(options.migrations.steps)) {
      customSteps = createMigrationRegistry(options.migrations.steps).steps;
    } else {
      fail('invalid-migration', 'migrations must be an array or a migration registry');
    }
    for (let i = 0; i < customSteps.length; i += 1) {
      const step = customSteps[i];
      byFrom[String(step.from)] = step;
    }
  }
  return byFrom;
}

function assertWorldState(state) {
  if (!isPlainObject(state)) {
    fail('invalid-save', 'state must be an object');
  }
  const keys = Object.keys(state).sort();
  if (keys.length !== STATE_FIELDS.length) {
    fail('invalid-save', 'state fields do not match this schema');
  }
  for (let i = 0; i < STATE_FIELDS.length; i += 1) {
    if (keys[i] !== STATE_FIELDS[i]) {
      fail('invalid-save', 'state fields do not match this schema');
    }
  }
  assertSchema(state.schemaVersion);
  if (!Number.isSafeInteger(state.tick) || state.tick < 0) {
    fail('invalid-save', 'tick must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(state.nextEntitySeq) || state.nextEntitySeq < 1) {
    fail('invalid-save', 'nextEntitySeq must be a positive safe integer');
  }
  if (!Number.isSafeInteger(state.nextRecordSeq) || state.nextRecordSeq < 1) {
    fail('invalid-save', 'nextRecordSeq must be a positive safe integer');
  }
  if (typeof state.seed !== 'number' && typeof state.seed !== 'string') {
    fail('invalid-save', 'seed must be a safe integer or a string');
  }
  assertJournal(state.journal);
  for (let i = 0; i < OBJECT_FIELDS.length; i += 1) {
    const name = OBJECT_FIELDS[i];
    if (!isPlainObject(state[name])) {
      fail('invalid-save', `${name} must be an object`);
    }
  }
  if (!isPlainObject(state.rng) || Object.keys(state.rng).length !== 2
    || state.rng.algorithm !== RNG_ALGORITHM || !Array.isArray(state.rng.s) || state.rng.s.length !== 4) {
    fail('invalid-save', 'rng must be the current generator state');
  }
  for (let i = 0; i < 4; i += 1) {
    assertUint32(state.rng.s[i], `rng.s[${i}]`);
  }
  const encoded = canonicalJson(state);
  return { state: JSON.parse(encoded), encoded };
}

function createSaveDocument(state) {
  const checked = assertWorldState(state);
  return {
    format: SAVE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    stateHash: sha256Hex(checked.encoded),
    state: checked.state,
  };
}

function saveToJson(state) {
  return canonicalJson(createSaveDocument(state));
}

function assertMigrationOptions(options) {
  if (options === undefined) return {};
  if (!isPlainObject(options)) {
    fail('invalid-options', 'migration options must be a plain object');
  }
  const keys = Object.keys(options);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key !== 'migrate' && key !== 'migrations' && key !== 'targetSchema' && key !== 'useBuiltins') {
      fail('invalid-options', `unknown migration option ${key}`);
    }
  }
  if (Object.hasOwn(options, 'migrate') && typeof options.migrate !== 'boolean') {
    fail('invalid-options', 'migrate option must be a boolean');
  }
  if (Object.hasOwn(options, 'useBuiltins') && typeof options.useBuiltins !== 'boolean') {
    fail('invalid-options', 'useBuiltins option must be a boolean');
  }
  if (
    Object.hasOwn(options, 'targetSchema')
    && (!Number.isSafeInteger(options.targetSchema) || options.targetSchema < MIN_MIGRATABLE_SCHEMA)
  ) {
    fail('invalid-options', `targetSchema must be an integer >= ${MIN_MIGRATABLE_SCHEMA}`);
  }
  return options;
}

function assertKeysPreserved(beforeObj, afterObj, label, version) {
  if (!isPlainObject(beforeObj)) return;
  if (!isPlainObject(afterObj)) {
    fail('invalid-migration', `migration to schema ${version} removed ${label}`);
  }
  const keys = Object.keys(beforeObj);
  for (let i = 0; i < keys.length; i += 1) {
    if (!Object.hasOwn(afterObj, keys[i])) {
      fail('invalid-migration', `migration to schema ${version} silently dropped ${label}.${keys[i]}`);
    }
  }
}

/**
 * Validate and deterministically migrate a save document from its recorded
 * `schemaVersion` up to `targetSchema` (defaults to `SCHEMA_VERSION`).
 * Always verifies the original `stateHash` before running any migration step.
 */
function migrateSaveDocument(input, options) {
  const opts = assertMigrationOptions(options);
  const targetSchema = Object.hasOwn(opts, 'targetSchema') ? opts.targetSchema : SCHEMA_VERSION;
  const document = parseDocument(input, 'save', 'invalid-save');
  assertExactFields(document, SAVE_FIELDS, 'save', 'invalid-save');
  assertFormat(document.format);

  if (!Number.isInteger(document.schemaVersion)) {
    fail('invalid-save', 'schemaVersion must be an integer');
  }
  if (typeof document.stateHash !== 'string' || !SHA256_RE.test(document.stateHash)) {
    fail('invalid-save', 'stateHash must be a sha256 hex digest');
  }
  if (!isPlainObject(document.state)) {
    fail('invalid-save', 'state must be an object');
  }
  if (!Number.isInteger(document.state.schemaVersion)) {
    fail('invalid-save', 'state.schemaVersion must be an integer');
  }
  if (document.state.schemaVersion !== document.schemaVersion) {
    fail(
      'unsupported-schema',
      `save schemaVersion ${document.schemaVersion} does not match state.schemaVersion ${document.state.schemaVersion}`,
    );
  }
  const fromSchema = document.schemaVersion;
  if (fromSchema < MIN_MIGRATABLE_SCHEMA || fromSchema > targetSchema) {
    fail(
      'unsupported-schema',
      `schema version ${fromSchema} is not supported; target schema is ${targetSchema}`,
    );
  }

  // Fast path: already at targetSchema.
  if (fromSchema === targetSchema) {
    if (targetSchema === SCHEMA_VERSION) {
      const checked = assertWorldState(document.state);
      const actual = sha256Hex(checked.encoded);
      if (actual !== document.stateHash) {
        fail('hash-mismatch', 'stateHash does not match the saved state');
      }
      return {
        document: {
          format: SAVE_FORMAT,
          schemaVersion: targetSchema,
          stateHash: actual,
          state: checked.state,
        },
        fromSchema,
        toSchema: targetSchema,
        appliedSteps: [],
        originalStateHash: document.stateHash,
        stateHash: actual,
      };
    }
    const encoded = canonicalJson(document.state);
    const actual = sha256Hex(encoded);
    if (actual !== document.stateHash) {
      fail('hash-mismatch', 'stateHash does not match the saved state');
    }
    return {
      document: {
        format: SAVE_FORMAT,
        schemaVersion: targetSchema,
        stateHash: actual,
        state: JSON.parse(encoded),
      },
      fromSchema,
      toSchema: targetSchema,
      appliedSteps: [],
      originalStateHash: document.stateHash,
      stateHash: actual,
    };
  }

  if (opts.migrate === false) {
    fail(
      'unsupported-schema',
      `schema version ${fromSchema} requires migration to schema ${targetSchema}, but migration is disabled`,
    );
  }

  const byFrom = resolveMigrationMap(opts);
  const chain = [];
  for (let version = fromSchema; version < targetSchema; version += 1) {
    const step = byFrom[String(version)];
    if (!step) {
      fail(
        'unsupported-schema',
        `no migration registered from schema ${version} to ${version + 1}`,
      );
    }
    chain.push(step);
  }

  // Verify original save integrity BEFORE applying any transform.
  const originalEncoded = canonicalJson(document.state);
  const originalActualHash = sha256Hex(originalEncoded);
  if (originalActualHash !== document.stateHash) {
    fail('hash-mismatch', 'stateHash does not match the saved state');
  }

  let currentEncoded = originalEncoded;
  const appliedSteps = [];
  for (let i = 0; i < chain.length; i += 1) {
    const step = chain[i];
    const before = JSON.parse(currentEncoded);
    const beforeSnapshot = JSON.parse(currentEncoded);
    const migrated = step.migrate(before);
    if (!isPlainObject(migrated)) {
      fail('invalid-migration', `migration ${step.from}->${step.to} (${step.name}) must return a plain object`);
    }
    if (migrated.schemaVersion !== step.to) {
      fail('invalid-migration', `migration ${step.from}->${step.to} (${step.name}) must set schemaVersion to ${step.to}`);
    }
    if (!step.allowDropEntities) {
      assertKeysPreserved(beforeSnapshot.entities, migrated.entities, 'entities', step.to);
    }
    if (!step.allowDropRecords) {
      assertKeysPreserved(beforeSnapshot.records, migrated.records, 'records', step.to);
    }
    currentEncoded = canonicalJson(migrated);
    appliedSteps.push({ from: step.from, to: step.to, name: step.name });
  }

  let finalState = JSON.parse(currentEncoded);
  let finalEncoded = currentEncoded;
  if (targetSchema === SCHEMA_VERSION) {
    const checked = assertWorldState(finalState);
    finalState = checked.state;
    finalEncoded = checked.encoded;
  }
  const stateHash = sha256Hex(finalEncoded);
  return {
    document: {
      format: SAVE_FORMAT,
      schemaVersion: targetSchema,
      stateHash,
      state: finalState,
    },
    fromSchema,
    toSchema: targetSchema,
    appliedSteps,
    originalStateHash: document.stateHash,
    stateHash,
  };
}

function readSaveDocument(input, options) {
  if (options !== undefined) {
    const opts = assertMigrationOptions(options);
    if (Object.hasOwn(opts, 'targetSchema') && opts.targetSchema !== SCHEMA_VERSION) {
      fail('invalid-options', `readSaveDocument targetSchema must be ${SCHEMA_VERSION}`);
    }
  }
  const result = migrateSaveDocument(input, options);
  return result.document.state;
}

function assertBatches(batches) {
  if (!Array.isArray(batches)) {
    fail('invalid-replay', 'batches must be an array');
  }
  for (let i = 0; i < batches.length; i += 1) {
    if (!Object.hasOwn(batches, i) || !Array.isArray(batches[i])) {
      fail('invalid-replay', `batches[${i}] must be an array`);
    }
  }
}

function createReplayLog(seed, batches) {
  const encodedSeed = canonicalJson(seed);
  assertBatches(batches);
  const encodedBatches = canonicalJson(batches);
  return {
    format: SAVE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    seed: JSON.parse(encodedSeed),
    batches: JSON.parse(encodedBatches),
  };
}

function readReplayLog(input) {
  const document = parseDocument(input, 'replay', 'invalid-replay');
  assertExactFields(document, REPLAY_FIELDS, 'replay', 'invalid-replay');
  assertFormat(document.format);
  assertSchema(document.schemaVersion);
  assertBatches(document.batches);
  const encoded = canonicalJson({
    format: document.format,
    schemaVersion: document.schemaVersion,
    seed: document.seed,
    batches: document.batches,
  });
  return JSON.parse(encoded);
}

module.exports = {
  SAVE_FORMAT,
  MIN_MIGRATABLE_SCHEMA,
  BUILTIN_MIGRATIONS,
  createMigrationRegistry,
  migrateSaveDocument,
  createSaveDocument,
  saveToJson,
  readSaveDocument,
  createReplayLog,
  readReplayLog,
};
