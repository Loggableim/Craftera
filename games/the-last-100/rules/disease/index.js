'use strict';

/**
 * The Last 100 disease / epidemic stubs (after Slice A).
 *
 * Catalog ids plus expose / infect / recover / quarantine flags.
 * Not a SEIR model. Not clinical. Does not import the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_WARD: 'invalid-ward',
  UNKNOWN_RESIDENT: 'unknown-resident',
  UNKNOWN_DISEASE: 'unknown-disease',
  ALREADY_INFECTED: 'already-infected',
  NOT_INFECTED: 'not-infected',
  ALREADY_RECOVERED: 'already-recovered',
  ALREADY_QUARANTINED: 'already-quarantined',
  NOT_QUARANTINED: 'not-quarantined',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const CONTAGION = Object.freeze(['contact', 'shared-room', 'crowding']);
const SEVERITY = Object.freeze(['mild', 'moderate', 'severe']);

const DEFAULT_DISEASES = Object.freeze([
  {
    id: 'disease.dust-cough',
    name: 'Dust cough',
    contagion: 'contact',
    severity: 'mild',
    epidemicRatio: 0.5,
  },
  {
    id: 'disease.pump-fever',
    name: 'Pump fever',
    contagion: 'shared-room',
    severity: 'moderate',
    epidemicRatio: 0.3,
  },
  {
    id: 'disease.deep-chill',
    name: 'Deep chill',
    contagion: 'crowding',
    severity: 'severe',
    epidemicRatio: 0.2,
  },
]);

class DiseaseError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DiseaseError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new DiseaseError(code, message, details);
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

function normalizeDisease(raw, index) {
  assertPlainObject(raw, `diseases[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `diseases[${index}].id must be a non-empty string`);
  }
  if (CONTAGION.indexOf(raw.contagion) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.contagion must be a known tag`);
  }
  if (SEVERITY.indexOf(raw.severity) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.severity must be a known tag`);
  }
  const epidemicRatio = raw.epidemicRatio === undefined ? 0.3 : raw.epidemicRatio;
  if (typeof epidemicRatio !== 'number' || !(epidemicRatio > 0) || epidemicRatio > 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.epidemicRatio must be in (0, 1]`);
  }
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : raw.id,
    contagion: raw.contagion,
    severity: raw.severity,
    epidemicRatio,
  };
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({ diseases: DEFAULT_DISEASES, includedInSliceA: false });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'disease stubs are not in Slice A');
  }
  const raw = Array.isArray(table.diseases) && table.diseases.length > 0
    ? table.diseases
    : DEFAULT_DISEASES;
  const diseases = [];
  const diseasesById = {};
  for (let i = 0; i < raw.length; i += 1) {
    const disease = normalizeDisease(raw[i], i);
    if (diseasesById[disease.id]) {
      fail(ERROR_CODES.INVALID_TABLE, `duplicate disease ${disease.id}`);
    }
    diseases.push(disease);
    diseasesById[disease.id] = disease;
  }
  return { diseases, diseasesById };
}

function normalizeResident(raw, index) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail(ERROR_CODES.INVALID_WARD, `residents[${index}] must be a plain object`);
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_WARD, `residents[${index}].id must be a non-empty string`);
  }
  return {
    id: raw.id,
    exposed: raw.exposed === true,
    infected: raw.infected === true,
    recovered: raw.recovered === true,
    quarantined: raw.quarantined === true,
    diseaseId: raw.diseaseId == null ? null : raw.diseaseId,
  };
}

function copyWard(ward) {
  assertPlainObject(ward, 'ward', ERROR_CODES.INVALID_WARD);
  if (!Array.isArray(ward.residents)) {
    fail(ERROR_CODES.INVALID_WARD, 'ward.residents must be an array');
  }
  const residents = [];
  const byId = {};
  for (let i = 0; i < ward.residents.length; i += 1) {
    const resident = normalizeResident(ward.residents[i], i);
    if (byId[resident.id]) {
      fail(ERROR_CODES.INVALID_WARD, `duplicate resident ${resident.id}`);
    }
    residents.push(resident);
    byId[resident.id] = resident;
  }
  return { residents, byId, events: [] };
}

function snapshot(next) {
  return freezeDeep({
    residents: clonePlain(next.residents),
    events: clonePlain(next.events),
  });
}

function requireResident(next, residentId) {
  if (typeof residentId !== 'string' || residentId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, 'residentId must be a non-empty string');
  }
  const resident = next.byId[residentId];
  if (!resident) {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, `unknown resident ${residentId}`, { residentId });
  }
  return resident;
}

/**
 * @param {object} [table]
 */
function createDiseaseRules(table) {
  const catalog = normalizeTable(table);

  function requireDisease(diseaseId) {
    if (typeof diseaseId !== 'string' || diseaseId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_DISEASE, 'diseaseId must be a non-empty string');
    }
    const disease = catalog.diseasesById[diseaseId];
    if (!disease) {
      fail(ERROR_CODES.UNKNOWN_DISEASE, `unknown disease ${diseaseId}`, { diseaseId });
    }
    return disease;
  }

  function createWard(input) {
    const residents = input && Array.isArray(input.residents) ? input.residents : [];
    return snapshot(copyWard({ residents, events: [] }));
  }

  function catalogDiseases() {
    return freezeDeep(clonePlain(catalog.diseases));
  }

  function diseaseOf(diseaseId) {
    return freezeDeep(clonePlain(requireDisease(diseaseId)));
  }

  function expose(ward, input) {
    const next = copyWard(ward);
    assertPlainObject(input, 'expose', ERROR_CODES.INVALID_WARD);
    const resident = requireResident(next, input.residentId);
    const disease = requireDisease(input.diseaseId);
    resident.exposed = true;
    resident.diseaseId = disease.id;
    next.events = [{
      type: 'resident-exposed',
      residentId: resident.id,
      diseaseId: disease.id,
    }];
    return snapshot(next);
  }

  function infect(ward, input) {
    const next = copyWard(ward);
    assertPlainObject(input, 'infect', ERROR_CODES.INVALID_WARD);
    const resident = requireResident(next, input.residentId);
    const disease = requireDisease(input.diseaseId);
    if (resident.infected === true) {
      fail(ERROR_CODES.ALREADY_INFECTED, `resident ${resident.id} is already infected`, {
        residentId: resident.id,
      });
    }
    if (resident.recovered === true) {
      fail(ERROR_CODES.ALREADY_RECOVERED, `resident ${resident.id} already recovered`, {
        residentId: resident.id,
      });
    }
    resident.exposed = true;
    resident.infected = true;
    resident.recovered = false;
    resident.diseaseId = disease.id;
    next.events = [{
      type: 'resident-infected',
      residentId: resident.id,
      diseaseId: disease.id,
    }];
    return snapshot(next);
  }

  function recover(ward, input) {
    const next = copyWard(ward);
    assertPlainObject(input, 'recover', ERROR_CODES.INVALID_WARD);
    const resident = requireResident(next, input.residentId);
    if (resident.infected !== true) {
      fail(ERROR_CODES.NOT_INFECTED, `resident ${resident.id} is not infected`, {
        residentId: resident.id,
      });
    }
    resident.infected = false;
    resident.exposed = false;
    resident.recovered = true;
    next.events = [{
      type: 'resident-recovered',
      residentId: resident.id,
      diseaseId: resident.diseaseId,
    }];
    return snapshot(next);
  }

  function quarantine(ward, input) {
    const next = copyWard(ward);
    assertPlainObject(input, 'quarantine', ERROR_CODES.INVALID_WARD);
    const resident = requireResident(next, input.residentId);
    if (resident.quarantined === true) {
      fail(ERROR_CODES.ALREADY_QUARANTINED, `resident ${resident.id} is already quarantined`, {
        residentId: resident.id,
      });
    }
    resident.quarantined = true;
    next.events = [{
      type: 'resident-quarantined',
      residentId: resident.id,
    }];
    return snapshot(next);
  }

  function releaseQuarantine(ward, input) {
    const next = copyWard(ward);
    assertPlainObject(input, 'release', ERROR_CODES.INVALID_WARD);
    const resident = requireResident(next, input.residentId);
    if (resident.quarantined !== true) {
      fail(ERROR_CODES.NOT_QUARANTINED, `resident ${resident.id} is not quarantined`, {
        residentId: resident.id,
      });
    }
    resident.quarantined = false;
    next.events = [{
      type: 'resident-released',
      residentId: resident.id,
    }];
    return snapshot(next);
  }

  function epidemicThreshold(ward, input) {
    const next = copyWard(ward);
    const options = input && typeof input === 'object' ? input : {};
    let disease = null;
    if (options.diseaseId) disease = requireDisease(options.diseaseId);
    let infected = 0;
    for (let i = 0; i < next.residents.length; i += 1) {
      const resident = next.residents[i];
      if (resident.infected !== true) continue;
      if (disease && resident.diseaseId !== disease.id) continue;
      infected += 1;
    }
    const total = next.residents.length;
    const threshold = typeof options.threshold === 'number'
      ? options.threshold
      : disease
        ? disease.epidemicRatio
        : 0.3;
    if (typeof threshold !== 'number' || !(threshold > 0) || threshold > 1) {
      fail(ERROR_CODES.INVALID_WARD, 'threshold must be in (0, 1]');
    }
    const ratio = total === 0 ? 0 : infected / total;
    return freezeDeep({
      epidemic: ratio >= threshold,
      ratio,
      infected,
      total,
      threshold,
      seirModel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    seirModel: false,
    clinicalRealism: false,
    contagionTags: CONTAGION.slice(),
    severityTags: SEVERITY.slice(),
    diseaseIds: catalog.diseases.map((item) => item.id),
    createWard,
    catalog: catalogDiseases,
    diseaseOf,
    expose,
    infect,
    recover,
    quarantine,
    releaseQuarantine,
    epidemicThreshold,
  });
}

module.exports = {
  ERROR_CODES,
  CONTAGION,
  SEVERITY,
  DEFAULT_DISEASES,
  DiseaseError,
  createDiseaseRules,
};
