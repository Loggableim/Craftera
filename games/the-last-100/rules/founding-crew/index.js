'use strict';

/**
 * The Last 100 founding-crew creation rules.
 *
 * Game-specific. Hosts pass a founding-crew content table.
 * Does not import the simulation kernel, debit Gold, or spawn entities.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_SELECTION: 'invalid-selection',
  UNKNOWN_ARCHETYPE: 'unknown-archetype',
  INVALID_COUNT: 'invalid-count',
  EMPTY_CREW: 'empty-crew',
  BELOW_MINIMUM: 'below-minimum',
  OVER_CAPACITY: 'over-capacity',
  OVER_BUDGET: 'over-budget',
  UNKNOWN_TEMPLATE: 'unknown-template',
});

class FoundingCrewError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'FoundingCrewError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new FoundingCrewError(code, message, details);
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function assertNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${label} must be a non-negative integer`);
  }
}

function assertPositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${label} must be a positive integer`);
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

/**
 * @param {object} table founding-crew content module
 * @returns {object}
 */
function normalizeTable(table) {
  assertPlainObject(table, 'table');
  assertPositiveInteger(table.capacity, 'table.capacity');
  assertNonNegativeInteger(table.creationPointBudget, 'table.creationPointBudget');
  assertPositiveInteger(table.minimumCrewSize, 'table.minimumCrewSize');
  if (table.minimumCrewSize > table.capacity) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.minimumCrewSize cannot exceed capacity');
  }
  if (table.creationPointsAreNotGold === false) {
    fail(ERROR_CODES.INVALID_TABLE, 'creation points must not be Gold');
  }
  if (table.recurringSalaries === true) {
    fail(ERROR_CODES.INVALID_TABLE, 'founding crew must not pay salaries');
  }
  if (!Array.isArray(table.archetypes) || table.archetypes.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.archetypes must be a non-empty array');
  }

  const archetypes = {};
  for (let i = 0; i < table.archetypes.length; i += 1) {
    const archetype = table.archetypes[i];
    assertPlainObject(archetype, `table.archetypes[${i}]`);
    if (typeof archetype.id !== 'string' || archetype.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `table.archetypes[${i}].id must be a non-empty string`);
    }
    if (Object.prototype.hasOwnProperty.call(archetypes, archetype.id)) {
      fail(ERROR_CODES.INVALID_TABLE, `duplicate archetype ${archetype.id}`);
    }
    assertNonNegativeInteger(archetype.creationPointCost, `${archetype.id}.creationPointCost`);
    archetypes[archetype.id] = {
      id: archetype.id,
      creationPointCost: archetype.creationPointCost,
      talentCount: Number.isInteger(archetype.talentCount) ? archetype.talentCount : 0,
      skillHint: typeof archetype.skillHint === 'string' ? archetype.skillHint : '',
    };
  }

  const templates = [];
  const templatesById = {};
  if (table.templates !== undefined) {
    if (!Array.isArray(table.templates)) {
      fail(ERROR_CODES.INVALID_TABLE, 'table.templates must be an array');
    }
    for (let i = 0; i < table.templates.length; i += 1) {
      const template = table.templates[i];
      assertPlainObject(template, `table.templates[${i}]`);
      if (typeof template.id !== 'string' || template.id.trim() === '') {
        fail(ERROR_CODES.INVALID_TABLE, `table.templates[${i}].id must be a non-empty string`);
      }
      if (Object.prototype.hasOwnProperty.call(templatesById, template.id)) {
        fail(ERROR_CODES.INVALID_TABLE, `duplicate template ${template.id}`);
      }
      if (!Array.isArray(template.members)) {
        fail(ERROR_CODES.INVALID_TABLE, `${template.id}.members must be an array`);
      }
      const copy = {
        id: template.id,
        legal: template.legal === true,
        members: clonePlain(template.members),
      };
      templates.push(copy);
      templatesById[template.id] = copy;
    }
  }

  return {
    capacity: table.capacity,
    creationPointBudget: table.creationPointBudget,
    minimumCrewSize: table.minimumCrewSize,
    creationPointsAreNotGold: table.creationPointsAreNotGold !== false,
    recurringSalaries: false,
    archetypes,
    templates,
    templatesById,
  };
}

function addError(errors, code, message, extra) {
  const entry = { code, message };
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i += 1) entry[keys[i]] = extra[keys[i]];
  }
  errors.push(entry);
}

function readMembers(selection, errors) {
  if (selection === null || typeof selection !== 'object' || Array.isArray(selection)) {
    addError(errors, ERROR_CODES.INVALID_SELECTION, 'selection must be a plain object');
    return [];
  }
  const hasMembers = Object.prototype.hasOwnProperty.call(selection, 'members');
  const hasResidents = Object.prototype.hasOwnProperty.call(selection, 'residents');
  if (hasMembers && hasResidents) {
    addError(errors, ERROR_CODES.INVALID_SELECTION, 'selection cannot include both members and residents');
    return [];
  }
  if (hasResidents) {
    if (!Array.isArray(selection.residents)) {
      addError(errors, ERROR_CODES.INVALID_SELECTION, 'selection.residents must be an array');
      return [];
    }
    const counts = {};
    const order = [];
    for (let i = 0; i < selection.residents.length; i += 1) {
      const resident = selection.residents[i];
      if (resident === null || typeof resident !== 'object' || Array.isArray(resident)) {
        addError(errors, ERROR_CODES.INVALID_SELECTION, `selection.residents[${i}] must be a plain object`);
        continue;
      }
      const id = resident.archetype;
      if (typeof id !== 'string' || id.trim() === '') {
        addError(errors, ERROR_CODES.UNKNOWN_ARCHETYPE, `selection.residents[${i}].archetype must be a non-empty string`);
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(counts, id)) {
        counts[id] = 0;
        order.push(id);
      }
      counts[id] += 1;
    }
    const members = [];
    for (let i = 0; i < order.length; i += 1) {
      members.push({ archetype: order[i], count: counts[order[i]] });
    }
    return members;
  }
  if (!hasMembers) {
    addError(errors, ERROR_CODES.INVALID_SELECTION, 'selection must include members or residents');
    return [];
  }
  if (!Array.isArray(selection.members)) {
    addError(errors, ERROR_CODES.INVALID_SELECTION, 'selection.members must be an array');
    return [];
  }
  return selection.members;
}

function tally(rules, selection) {
  const errors = [];
  const rawMembers = readMembers(selection, errors);
  const lines = [];
  let size = 0;
  let cost = 0;

  for (let i = 0; i < rawMembers.length; i += 1) {
    const member = rawMembers[i];
    if (member === null || typeof member !== 'object' || Array.isArray(member)) {
      addError(errors, ERROR_CODES.INVALID_SELECTION, `members[${i}] must be a plain object`);
      continue;
    }
    const id = member.archetype;
    if (typeof id !== 'string' || id.trim() === '') {
      addError(errors, ERROR_CODES.UNKNOWN_ARCHETYPE, `members[${i}].archetype must be a non-empty string`);
      continue;
    }
    const archetype = rules.archetypes[id];
    if (!archetype) {
      addError(errors, ERROR_CODES.UNKNOWN_ARCHETYPE, `unknown archetype ${id}`, { archetype: id });
      continue;
    }
    if (!Number.isInteger(member.count) || member.count < 1) {
      addError(errors, ERROR_CODES.INVALID_COUNT, `members[${i}].count must be a positive integer`, {
        archetype: id,
        count: member.count,
      });
      continue;
    }
    const lineCost = archetype.creationPointCost * member.count;
    size += member.count;
    cost += lineCost;
    lines.push({
      archetype: id,
      count: member.count,
      unitCost: archetype.creationPointCost,
      cost: lineCost,
    });
  }

  if (errors.length === 0 && size === 0) {
    addError(errors, ERROR_CODES.EMPTY_CREW, 'founding crew must not be empty');
  }
  if (size > 0 && size < rules.minimumCrewSize) {
    addError(errors, ERROR_CODES.BELOW_MINIMUM, `crew size ${size} is below minimum ${rules.minimumCrewSize}`, {
      size,
      minimumCrewSize: rules.minimumCrewSize,
    });
  }
  if (size > rules.capacity) {
    addError(errors, ERROR_CODES.OVER_CAPACITY, `crew size ${size} exceeds capacity ${rules.capacity}`, {
      size,
      capacity: rules.capacity,
    });
  }
  if (cost > rules.creationPointBudget) {
    addError(errors, ERROR_CODES.OVER_BUDGET, `creation-point cost ${cost} exceeds budget ${rules.creationPointBudget}`, {
      cost,
      budget: rules.creationPointBudget,
    });
  }

  return { size, cost, lines, errors };
}

function expandResidents(rules, lines) {
  const residents = [];
  let index = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const archetype = rules.archetypes[line.archetype];
    for (let n = 0; n < line.count; n += 1) {
      residents.push({
        index,
        archetype: archetype.id,
        creationPointCost: archetype.creationPointCost,
        talentCount: archetype.talentCount,
        skillHint: archetype.skillHint,
      });
      index += 1;
    }
  }
  return residents;
}

function toReport(rules, tallied, extra) {
  const report = {
    ok: tallied.errors.length === 0,
    size: tallied.size,
    cost: tallied.cost,
    remainingPoints: rules.creationPointBudget - tallied.cost,
    remainingCapacity: rules.capacity - tallied.size,
    budget: rules.creationPointBudget,
    capacity: rules.capacity,
    minimumCrewSize: rules.minimumCrewSize,
    members: tallied.lines,
    errors: tallied.errors,
  };
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i += 1) report[keys[i]] = extra[keys[i]];
  }
  return report;
}

/**
 * @param {object} table founding-crew content module
 */
function createFoundingCrewRules(table) {
  const rules = normalizeTable(table);

  function evaluate(selection) {
    return freezeDeep(toReport(rules, tally(rules, selection)));
  }

  function accept(selection) {
    const tallied = tally(rules, selection);
    if (tallied.errors.length > 0) {
      const first = tallied.errors[0];
      fail(first.code, first.message, {
        errors: tallied.errors,
        size: tallied.size,
        cost: tallied.cost,
      });
    }
    return freezeDeep(toReport(rules, tallied, {
      residents: expandResidents(rules, tallied.lines),
    }));
  }

  function fromTemplate(templateId) {
    if (typeof templateId !== 'string' || templateId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_TEMPLATE, 'template id must be a non-empty string');
    }
    const template = rules.templatesById[templateId];
    if (!template) {
      fail(ERROR_CODES.UNKNOWN_TEMPLATE, `unknown template ${templateId}`, { templateId });
    }
    const accepted = accept({ members: template.members });
    return freezeDeep({
      ...clonePlain(accepted),
      templateId: template.id,
    });
  }

  function costOf(selection) {
    return tally(rules, selection).cost;
  }

  function sizeOf(selection) {
    return tally(rules, selection).size;
  }

  return freezeDeep({
    capacity: rules.capacity,
    budget: rules.creationPointBudget,
    minimumCrewSize: rules.minimumCrewSize,
    creationPointsAreNotGold: rules.creationPointsAreNotGold,
    archetypes: clonePlain(rules.archetypes),
    templates: clonePlain(rules.templates),
    evaluate,
    accept,
    fromTemplate,
    costOf,
    sizeOf,
  });
}

module.exports = {
  ERROR_CODES,
  FoundingCrewError,
  createFoundingCrewRules,
};
