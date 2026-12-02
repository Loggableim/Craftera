'use strict';

const { fail } = require('./errors');
const { isPlainObject } = require('./canonical');
const { assertIdentifier } = require('./names');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { assertCanAct } = require('./lifecycle');

/**
 * Utility choices. The actor does not name the winner. Each option is scored
 * from the terms stored on it, and the journal lists every score.
 * Ties break by option name. The tick does not choose, and the choice does
 * not apply any further command.
 */

const SOURCES = {
  need: ['name', 'weight'],
  health: ['weight'],
  proficiency: ['name', 'weight'],
  relation: ['name', 'toward', 'weight'],
  constant: ['value', 'weight'],
};

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function checkedMul(weight, amount) {
  const product = weight * amount;
  if (!Number.isSafeInteger(product)) {
    fail('amount-overflow', 'score would overflow');
  }
  return product;
}

function checkedAdd(sum, part) {
  const next = sum + part;
  if (!Number.isSafeInteger(next)) {
    fail('amount-overflow', 'score would overflow');
  }
  return next;
}

function termIdentity(term) {
  const key = Object.hasOwn(term, 'key') ? term.key : '';
  const toward = Object.hasOwn(term, 'toward') ? term.toward : '';
  const value = Object.hasOwn(term, 'value') ? String(term.value) : '';
  return `${term.source}\0${key}\0${toward}\0${value}`;
}

function termRank(term) {
  return `${termIdentity(term)}\0${term.weight}`;
}

function normalizeTerms(terms) {
  if (!Array.isArray(terms) || terms.length === 0) {
    fail('invalid-payload', 'terms must be a non-empty array');
  }
  const normalized = [];
  const seen = new Set();
  for (let i = 0; i < terms.length; i += 1) {
    if (!Object.hasOwn(terms, i)) {
      fail('invalid-payload', `terms[${i}] is missing`);
    }
    const item = terms[i];
    if (!isPlainObject(item)) {
      fail('invalid-payload', `terms[${i}] must be an object`);
    }
    const source = item.source;
    if (typeof source !== 'string' || !Object.hasOwn(SOURCES, source)) {
      fail('invalid-payload', `terms[${i}].source is not a known signal`);
    }
    const allowed = SOURCES[source];
    const keys = Object.keys(item);
    for (let k = 0; k < keys.length; k += 1) {
      if (keys[k] !== 'source' && allowed.indexOf(keys[k]) === -1) {
        fail('invalid-payload', `terms[${i}] has unknown field ${keys[k]}`);
      }
    }
    for (let k = 0; k < allowed.length; k += 1) {
      if (!Object.hasOwn(item, allowed[k])) {
        fail('invalid-payload', `terms[${i}].${allowed[k]} is required`);
      }
    }
    if (!Number.isSafeInteger(item.weight) || item.weight === 0) {
      fail('invalid-payload', `terms[${i}].weight must be a non-zero safe integer`);
    }
    const term = { source, weight: item.weight };
    if (source === 'need' || source === 'proficiency' || source === 'relation') {
      assertIdentifier(item.name, 'invalid-payload', `terms[${i}].name must be an identifier`);
      term.key = item.name;
    }
    if (source === 'relation') {
      if (typeof item.toward !== 'string' || item.toward.length === 0) {
        fail('invalid-payload', `terms[${i}].toward must be a non-empty string`);
      }
      term.toward = item.toward;
    }
    if (source === 'constant') {
      if (!Number.isSafeInteger(item.value)) {
        fail('invalid-payload', `terms[${i}].value must be a safe integer`);
      }
      term.value = item.value;
    }
    const identity = termIdentity(term);
    if (seen.has(identity)) {
      fail('invalid-payload', `terms[${i}] repeats a signal`);
    }
    seen.add(identity);
    normalized.push(term);
  }
  normalized.sort((a, b) => {
    const left = termRank(a);
    const right = termRank(b);
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
  return normalized;
}

function readAmount(state, actor, term) {
  if (term.source === 'constant') return term.value;
  if (term.source === 'need') {
    if (!Object.hasOwn(state.needs, actor) || !Object.hasOwn(state.needs[actor], term.key)) {
      fail('unknown-need', `${actor} has no need ${term.key}`);
    }
    return state.needs[actor][term.key].value;
  }
  if (term.source === 'health') {
    if (!Object.hasOwn(state.health, actor)) {
      fail('unknown-health', `${actor} has no health`);
    }
    return state.health[actor].value;
  }
  if (term.source === 'proficiency') {
    if (!Object.hasOwn(state.skills, term.key)) {
      fail('unknown-skill', `unknown skill ${term.key}`);
    }
    if (!Object.hasOwn(state.proficiency, actor) || !Object.hasOwn(state.proficiency[actor], term.key)) {
      return 0;
    }
    return state.proficiency[actor][term.key];
  }
  if (!Object.hasOwn(state.relationKinds, term.key)) {
    fail('unknown-relation', `unknown relation ${term.key}`);
  }
  requireEntity(state, term.toward);
  if (!Object.hasOwn(state.relations, actor)
    || !Object.hasOwn(state.relations[actor], term.key)
    || !Object.hasOwn(state.relations[actor][term.key], term.toward)) {
    fail('unknown-relation', `${actor} has no ${term.key} toward ${term.toward}`);
  }
  return state.relations[actor][term.key][term.toward];
}

function explainTerm(state, actor, term) {
  const amount = readAmount(state, actor, term);
  const contribution = checkedMul(term.weight, amount);
  const explained = {
    source: term.source,
    key: Object.hasOwn(term, 'key') ? term.key : '',
    toward: Object.hasOwn(term, 'toward') ? term.toward : '',
    weight: term.weight,
    amount,
    contribution,
  };
  return explained;
}

function scoreOption(state, actor, name) {
  const terms = state.options[name].terms;
  const explained = [];
  let score = 0;
  for (let i = 0; i < terms.length; i += 1) {
    const line = explainTerm(state, actor, terms[i]);
    score = checkedAdd(score, line.contribution);
    explained.push(line);
  }
  return { option: name, score, terms: explained };
}

function defineOption(state, name, terms) {
  assertIdentifier(name, 'invalid-payload', 'option name must be an identifier');
  if (Object.hasOwn(state.options, name)) {
    fail('duplicate-option', `option ${name} is already defined`);
  }
  const normalized = normalizeTerms(terms);
  const options = copyMap(state.options);
  options[name] = { terms: normalized };
  return appendEvent(copyState(state, { options }), {
    type: 'option-defined',
    option: name,
    terms: normalized,
  });
}

function decide(state, id) {
  assertCanAct(state, id);
  requireEntity(state, id);
  const names = Object.keys(state.options).sort();
  if (names.length === 0) fail('no-options', 'no options are defined');
  const considered = [];
  let choice = null;
  let score = 0;
  for (let i = 0; i < names.length; i += 1) {
    const row = scoreOption(state, id, names[i]);
    considered.push(row);
    if (choice === null || row.score > score) {
      choice = row.option;
      score = row.score;
    }
  }
  return appendEvent(state, {
    type: 'decision-made',
    entityId: id,
    choice,
    score,
    considered,
  });
}

module.exports = {
  defineOption,
  decide,
};
