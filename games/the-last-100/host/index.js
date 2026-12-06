'use strict';

/**
 * Headless host for The Last 100 Slice A.
 *
 * Loads the content pack and Slice A descriptor, asks the game-rules
 * modules for crew, gold, construction, labor, teaching, and infrastructure,
 * and mirrors the authoritative outcomes into the generic kernel.
 * Last 100 ids stay in this folder. The kernel is not modified here.
 * This is not a Godot session and not a finished playable bunker.
 */

const { createKernel, loadKernel, replay } = require('../../../simulation/kernel');
const sliceA = require('../slice-a');
const { CALENDAR_V1, catalogLife } = require('./calendar');

const foundingCrewTable = require('../content/founding-crew.json');
const tutorial = require('../content/tutorial.json');
const difficulty = require('../content/difficulty.json');
const resources = require('../content/resources.json');
const recipes = require('../content/recipes.json');
const rooms = require('../content/rooms.json');
const laborTable = require('../content/labor.json');
const skills = require('../content/skills.json');
const infrastructureTable = require('../content/infrastructure.json');
const time = require('../content/time.json');

const { createFoundingCrewRules } = require('../rules/founding-crew');
const { createProgressionRules } = require('../rules/progression');
const { createGoldRules } = require('../rules/gold');
const { createConstructionRules } = require('../rules/construction');
const { createLaborRules } = require('../rules/labor');
const { createTeachingRules } = require('../rules/teaching');
const { createInfrastructureRules } = require('../rules/infrastructure');

const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const HYDROPONICS = 'room.hydroponics';
const PUMP_RECIPE = 'recipe.pump-controller';
const SKILL_ID = 'skill.electrical';
const KERNEL_SKILL = 'electrical';
const FOUNDER_AGE = 25;
const FOUNDER_LIFESPAN = 90;
const LESSON_TICKS = 1;
// DESIGN_GRILL: a few days of food and water at tick 0. Needs resolve once
// per day (24 ticks). Not a tuned balance figure.
const TICK0_SUPPLY_DAYS = 3;
const EXPERT_LEVEL = 85;
const NOVICE_LEVEL = 10;

class ScenarioHostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ScenarioHostError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new ScenarioHostError(code, message);
}

function splitUnlocks(unlockedIds) {
  const unlockedRoomIds = [];
  const unlockedSystems = [];
  for (let i = 0; i < unlockedIds.length; i += 1) {
    const id = unlockedIds[i];
    if (id.indexOf('room.') === 0) unlockedRoomIds.push(id);
    else if (id.indexOf('system.') === 0) unlockedSystems.push(id);
  }
  return { unlockedRoomIds, unlockedSystems };
}

function firstAssigned(residents) {
  for (let i = 0; i < residents.length; i += 1) {
    if (residents[i].jobId) return residents[i];
  }
  return null;
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function crewMemberLines(crew) {
  const lines = Array.isArray(crew.members) ? crew.members : [];
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || typeof line.archetype !== 'string' || !Number.isInteger(line.count)) continue;
    out.push({ archetype: line.archetype, count: line.count });
  }
  return out;
}

function overlayGraph(graph) {
  const edges = [];
  for (let i = 0; i < graph.edges.length; i += 1) {
    const edge = graph.edges[i];
    edges.push({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      network: edge.network,
    });
  }
  return {
    edges,
    brokenEdgeIds: graph.brokenEdgeIds.slice(),
  };
}

function scaleSupply(base, multiplier) {
  const scaled = Math.floor(base * multiplier);
  if (!Number.isSafeInteger(scaled) || scaled < 1) {
    fail('supply-scale', 'scaled supply must be a positive integer');
  }
  return scaled;
}

function startingSupplies(crewSize, pressure) {
  const stock = pressure.resourceStockMultiplier;
  return {
    food: scaleSupply(TICK0_SUPPLY_DAYS * crewSize, stock),
    water: scaleSupply(TICK0_SUPPLY_DAYS * crewSize, stock),
    oxygen: scaleSupply(TICK0_SUPPLY_DAYS * crewSize, stock),
    power: scaleSupply(TICK0_SUPPLY_DAYS * time.ticksPerDay, stock),
  };
}

function dailyDrain(elapsedTicks, crewSize, drainMultiplier) {
  const days = Math.floor(elapsedTicks / time.ticksPerDay);
  if (days < 1) return 0;
  const scaled = Math.floor(days * crewSize * drainMultiplier);
  if (!Number.isSafeInteger(scaled) || scaled < 1) return 0;
  return scaled;
}

function applyBatch(kernel, batches, commands) {
  kernel.apply(commands);
  batches.push(commands.map((command) => ({
    type: command.type,
    payload: command.payload,
  })));
}

/**
 * Crew acceptance only. Does not start a world.
 * @param {string|{members: object[]}} templateOrSelection
 */
function acceptCrew(templateOrSelection) {
  const rules = createFoundingCrewRules(foundingCrewTable);
  if (typeof templateOrSelection === 'string') {
    return rules.fromTemplate(templateOrSelection);
  }
  return rules.accept(templateOrSelection);
}

/**
 * Founding rules group residents by archetype while preserving their order
 * within each group. Attach each validated identity before teaching reorders
 * those groups; missing or ambiguous IDs never acquire an identity component.
 */
function attachClientIdentities(crew, selection) {
  if (!crew?.ok || !Array.isArray(crew.residents) || !Array.isArray(selection?.residents)) return crew;
  const buckets = new Map();
  const idCounts = new Map();
  for (const person of selection.residents) {
    if (!person || typeof person !== 'object' || typeof person.archetype !== 'string') return crew;
    const directId = typeof person.clientResidentId === 'string' ? person.clientResidentId.trim() : '';
    const localId = typeof person.id === 'string' ? person.id.trim() : '';
    const id = directId && localId && directId !== localId ? '' : directId || localId;
    for (const candidate of new Set([directId, localId])) {
      if (candidate) idCounts.set(candidate, (idCounts.get(candidate) || 0) + 1);
    }
    const identity = { id, name: typeof person.displayName === 'string' ? person.displayName.trim() : '' };
    if (!buckets.has(person.archetype)) buckets.set(person.archetype, []);
    buckets.get(person.archetype).push(identity);
  }
  // Refuse the entire projection if the validated expansion no longer matches
  // the source groups: guessing would attach a real name to the wrong entity.
  const expandedCounts = new Map();
  for (const resident of crew.residents) {
    expandedCounts.set(resident.archetype, (expandedCounts.get(resident.archetype) || 0) + 1);
  }
  if (expandedCounts.size !== buckets.size || [...expandedCounts].some(([key, count]) => buckets.get(key)?.length !== count)) return crew;
  const offsets = new Map();
  const residents = crew.residents.map((resident) => {
    const offset = offsets.get(resident.archetype) || 0;
    offsets.set(resident.archetype, offset + 1);
    const identity = buckets.get(resident.archetype)[offset];
    if (!identity.id || idCounts.get(identity.id) !== 1) return resident;
    return { ...resident, clientResidentId: identity.id, clientResidentName: identity.name };
  });
  return { ...crew, residents };
}

/**
 * Put one expert at [0] and one non-expert at the end so Slice A teaching works
 * for sealed custom hire order (experts not necessarily first).
 * @param {object} crew
 * @returns {object}
 */
function orderCrewForTeaching(crew) {
  if (!crew || !Array.isArray(crew.residents) || crew.residents.length < 2) {
    return crew;
  }
  const residents = crew.residents.slice();
  let expertIdx = -1;
  let learnerIdx = -1;
  for (let i = 0; i < residents.length; i += 1) {
    if (expertIdx < 0 && residents[i] && residents[i].archetype === 'expert') {
      expertIdx = i;
    }
  }
  for (let i = residents.length - 1; i >= 0; i -= 1) {
    if (learnerIdx < 0 && residents[i] && residents[i].archetype !== 'expert') {
      learnerIdx = i;
    }
  }
  if (expertIdx < 0 || learnerIdx < 0 || expertIdx === learnerIdx) {
    return crew;
  }
  const ordered = [];
  ordered.push(residents[expertIdx]);
  for (let i = 0; i < residents.length; i += 1) {
    if (i === expertIdx || i === learnerIdx) continue;
    ordered.push(residents[i]);
  }
  ordered.push(residents[learnerIdx]);
  for (let i = 0; i < ordered.length; i += 1) {
    ordered[i] = { ...ordered[i], index: i };
  }
  return { ...crew, residents: ordered };
}

/**
 * @param {{seed?: number|string, templateId?: string, difficultyId?: string, crewSelection?: object, interactiveTeaching?: boolean, calendarId?: string}} [options]
 */
function runSliceAScenario(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const templateId = opts.templateId || DEFAULT_TEMPLATE;
  const difficultyId = opts.difficultyId || 'standard';
  const calendarId = opts.calendarId ?? CALENDAR_V1;
  const founderLife = catalogLife(FOUNDER_AGE, FOUNDER_LIFESPAN, calendarId);
  const descriptor = sliceA.loadSliceA();
  if (descriptor.time.ticksPerDay !== time.ticksPerDay) {
    fail('time-mismatch', 'Slice A ticks per day do not match the content pack');
  }
  for (let i = 0; i < descriptor.outOfScope.length; i += 1) {
    const item = descriptor.outOfScope[i];
    if (item === 'trade' || item === 'refugees' || item === 'td-levels') {
      continue;
    }
  }

  const crewRules = createFoundingCrewRules(foundingCrewTable);
  let crew;
  if (opts.crewSelection && typeof opts.crewSelection === 'object') {
    crew = crewRules.accept(opts.crewSelection);
    crew = attachClientIdentities(crew, opts.crewSelection);
    crew = {
      ...crew,
      templateId: typeof crew.templateId === 'string' ? crew.templateId : templateId,
    };
    crew = orderCrewForTeaching(crew);
  } else {
    crew = crewRules.fromTemplate(templateId);
  }
  if (crew.size > crewRules.capacity) {
    fail('over-capacity', 'accepted crew exceeds capacity');
  }
  if (crew.cost > crewRules.budget) {
    fail('over-budget', 'accepted crew exceeds the creation-point budget');
  }

  const progressionRules = createProgressionRules({ tutorial, difficulty });
  let run = progressionRules.createRun();
  for (let i = 0; i < progressionRules.gateIds.length; i += 1) {
    run = progressionRules.completeGate(run, progressionRules.gateIds[i]);
  }
  run = progressionRules.setDifficulty(run, difficultyId);
  const { unlockedRoomIds, unlockedSystems } = splitUnlocks(run.unlockedIds);

  const pressure = progressionRules.startingPressure(run);
  const suppliesAtTick0 = startingSupplies(crew.size, pressure);

  const goldRules = createGoldRules({ resources, recipes });
  let ledger = goldRules.createLedger();
  const startingGold = goldRules.balance(ledger);
  const craftCost = goldRules.craftCost(PUMP_RECIPE);
  if (startingGold < craftCost) {
    fail('gold-short', 'starting Gold cannot craft the Slice A electronics recipe');
  }
  ledger = goldRules.craft(ledger, PUMP_RECIPE);
  const goldAfterCraft = goldRules.balance(ledger);

  const construction = createConstructionRules({ rooms, resources });
  const build = construction.buildCost(HYDROPONICS);
  const materialIds = Object.keys(build.materials);

  const kernel = createKernel({ seed });
  const batches = [];

  const defineResources = [
    { type: 'define-resource', payload: { name: 'gold', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'food', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'water', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'oxygen', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'power', unit: 'count' } },
  ];
  for (let i = 0; i < materialIds.length; i += 1) {
    defineResources.push({
      type: 'define-resource',
      payload: { name: materialIds[i], unit: 'count' },
    });
  }
  applyBatch(kernel, batches, defineResources);
  const stockSeedCommands = [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'set-component', payload: { id: 'e1', name: 'role', value: 'stock' } },
    { type: 'produce', payload: { id: 'e1', resource: 'gold', amount: startingGold } },
    { type: 'produce', payload: { id: 'e1', resource: 'food', amount: suppliesAtTick0.food } },
    { type: 'produce', payload: { id: 'e1', resource: 'water', amount: suppliesAtTick0.water } },
    { type: 'produce', payload: { id: 'e1', resource: 'oxygen', amount: suppliesAtTick0.oxygen } },
    { type: 'produce', payload: { id: 'e1', resource: 'power', amount: suppliesAtTick0.power } },
  ];
  const stockId = 'e1';
  if (calendarId !== CALENDAR_V1) {
    stockSeedCommands.push({ type: 'set-component', payload: { id: stockId, name: 'calendarId', value: calendarId } });
  }
  applyBatch(kernel, batches, stockSeedCommands);

  const residentCommands = [];
  const residentIds = [];
  for (let i = 0; i < crew.residents.length; i += 1) {
    residentCommands.push({ type: 'create-entity', payload: {} });
  }
  applyBatch(kernel, batches, residentCommands);
  const lifeCommands = [];
  for (let i = 0; i < crew.residents.length; i += 1) {
    const entityId = `e${i + 2}`;
    residentIds.push(entityId);
    lifeCommands.push({
      type: 'begin-life',
      payload: { id: entityId, ...founderLife },
    });
    lifeCommands.push({
      type: 'set-component',
      payload: { id: entityId, name: 'archetype', value: crew.residents[i].archetype },
    });
    const resident = crew.residents[i];
    if (typeof resident.clientResidentId === 'string' && resident.clientResidentId) {
      lifeCommands.push({
        type: 'set-component',
        payload: { id: entityId, name: 'clientResidentId', value: resident.clientResidentId },
      });
      if (resident.clientResidentName) {
        lifeCommands.push({
          type: 'set-component',
          payload: { id: entityId, name: 'clientResidentName', value: resident.clientResidentName },
        });
      }
    }
  }
  applyBatch(kernel, batches, lifeCommands);

  applyBatch(kernel, batches, [
    { type: 'consume', payload: { id: stockId, resource: 'gold', amount: craftCost } },
  ]);
  const checkpoint = {
    batchCount: batches.length,
    json: kernel.saveJson(),
    stateHash: kernel.stateHash(),
  };

  const materialProduces = [];
  for (let i = 0; i < materialIds.length; i += 1) {
    materialProduces.push({
      type: 'produce',
      payload: { id: stockId, resource: materialIds[i], amount: build.materials[materialIds[i]] },
    });
  }
  applyBatch(kernel, batches, materialProduces);

  const bag = {};
  const before = kernel.exportState();
  for (let i = 0; i < materialIds.length; i += 1) {
    bag[materialIds[i]] = stockOf(before, stockId, materialIds[i]);
  }
  let site = construction.createSite({ unlockedIds: run.unlockedIds.slice() });
  const started = construction.startBuild(site, { roomId: HYDROPONICS }, bag);
  const consumes = [];
  for (let i = 0; i < materialIds.length; i += 1) {
    const name = materialIds[i];
    const spent = bag[name] - started.materials[name];
    if (spent > 0) {
      consumes.push({
        type: 'consume',
        payload: { id: stockId, resource: name, amount: spent },
      });
    }
  }
  applyBatch(kernel, batches, consumes);
  applyBatch(kernel, batches, [
    { type: 'advance', payload: { ticks: build.laborHours } },
  ]);
  site = construction.advanceBuild(started.site, {
    buildId: started.site.builds[0].id,
    hours: build.laborHours,
  });
  site = construction.completeBuild(site, { buildId: started.site.builds[0].id });

  const laborRules = createLaborRules({ labor: laborTable, jobs: skills.jobs });
  const laborResidents = [];
  for (let i = 0; i < crew.residents.length; i += 1) {
    const member = crew.residents[i];
    laborResidents.push({
      id: residentIds[i],
      unlocked: true,
      skillIds: member.archetype === 'expert' ? [SKILL_ID] : [],
    });
  }
  let laborState = laborRules.autoFill({
    unlockedRoomIds,
    unlockedSystems,
    posts: [
      { jobId: 'job.operate-generator', slots: 1 },
      { jobId: 'job.treat-water', slots: 1 },
      { jobId: 'job.grow-food', slots: 1 },
    ],
    residents: laborResidents,
  });
  const seated = firstAssigned(laborState.residents);
  if (!seated) fail('nobody-seated', 'auto-fill did not seat a resident');
  laborState = laborRules.lockJob(laborState, { residentId: seated.id });
  const locked = laborState.residents.find((item) => item.id === seated.id);

  const jobCommands = [
    {
      type: 'set-component',
      payload: { id: stockId, name: 'builtRooms', value: site.completedRoomIds.slice() },
    },
    {
      type: 'set-component',
      payload: { id: stockId, name: 'difficulty', value: difficultyId },
    },
  ];
  for (let i = 0; i < laborState.residents.length; i += 1) {
    const resident = laborState.residents[i];
    if (!resident.jobId) continue;
    jobCommands.push({
      type: 'set-component',
      payload: { id: resident.id, name: 'job', value: resident.jobId },
    });
    jobCommands.push({
      type: 'set-component',
      payload: { id: resident.id, name: 'locked', value: resident.locked === true },
    });
  }
  applyBatch(kernel, batches, jobCommands);

  const teacher = crew.residents[0];
  const learner = crew.residents[crew.residents.length - 1];
  let teaching = null;
  if (opts.interactiveTeaching === true) {
    applyBatch(kernel, batches, [
      { type: 'define-skill', payload: { name: KERNEL_SKILL } },
      ...crew.residents.map(({ archetype }, index) => ({
        type: 'grant-proficiency',
        payload: {
          id: residentIds[index],
          skill: KERNEL_SKILL,
          level: archetype === 'expert' ? EXPERT_LEVEL : NOVICE_LEVEL,
        },
      })),
    ]);
  } else if (teacher?.archetype === 'expert' && learner && learner.archetype !== 'expert') {
    const teacherId = residentIds[0];
    const learnerId = residentIds[residentIds.length - 1];
    const teachingRules = createTeachingRules(skills);
    const teachingState = teachingRules.teach({
      unlockedSystems,
      unlockedRoomIds,
      residents: [
        { id: teacherId, skills: { [SKILL_ID]: { band: 'expert' } } },
        { id: learnerId, skills: { [SKILL_ID]: { band: 'novice' } } },
      ],
    }, {
      teacherId,
      learnerId,
      skillId: SKILL_ID,
    });
    applyBatch(kernel, batches, [
      { type: 'define-skill', payload: { name: KERNEL_SKILL } },
      {
        type: 'grant-proficiency',
        payload: { id: teacherId, skill: KERNEL_SKILL, level: EXPERT_LEVEL },
      },
      {
        type: 'grant-proficiency',
        payload: { id: learnerId, skill: KERNEL_SKILL, level: NOVICE_LEVEL },
      },
      {
        type: 'teach',
        payload: {
          teacher: teacherId,
          learner: learnerId,
          skill: KERNEL_SKILL,
          ticks: LESSON_TICKS,
        },
      },
      {
        type: 'set-component',
        payload: { id: learnerId, name: 'band', value: teachingState.events[0].toBand },
      },
    ]);
    teaching = {
      teacherId,
      learnerId,
      fromBand: teachingState.events[0].fromBand,
      toBand: teachingState.events[0].toBand,
      kernelLevel: kernel.exportState().proficiency[learnerId][KERNEL_SKILL],
      ticks: LESSON_TICKS,
    };
  }

  const infra = createInfrastructureRules(infrastructureTable);
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.ventilation', needs: ['power'], provides: ['air'] });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-vent',
    from: 'room.generator',
    to: 'room.ventilation',
    network: 'power',
  });
  graph = infra.evaluate(graph);
  graph = infra.evaluate(infra.breakEdge(graph, 'cable.gen-vent'));
  const downstreamDark = infra.isPowered(graph, 'room.ventilation', 'power') === false;
  const pauseRequested = graph.pauseRequested === true;
  graph = infra.acknowledgePause(graph);
  const generatorLive = infra.isPowered(graph, 'room.generator', 'power') === true;
  const foodDrain = Math.min(
    suppliesAtTick0.food,
    dailyDrain(kernel.tick, crew.size, pressure.needDrainMultiplier),
  );
  const waterDrain = Math.min(
    suppliesAtTick0.water,
    dailyDrain(kernel.tick, crew.size, pressure.needDrainMultiplier),
  );
  const oxygenDrain = downstreamDark
    ? suppliesAtTick0.oxygen
    : Math.min(suppliesAtTick0.oxygen, dailyDrain(kernel.tick, crew.size, pressure.needDrainMultiplier));
  const powerDrain = generatorLive ? 0 : suppliesAtTick0.power;
  const supplyConsumes = [];
  if (foodDrain > 0) {
    supplyConsumes.push({ type: 'consume', payload: { id: stockId, resource: 'food', amount: foodDrain } });
  }
  if (waterDrain > 0) {
    supplyConsumes.push({ type: 'consume', payload: { id: stockId, resource: 'water', amount: waterDrain } });
  }
  if (oxygenDrain > 0) {
    supplyConsumes.push({ type: 'consume', payload: { id: stockId, resource: 'oxygen', amount: oxygenDrain } });
  }
  if (powerDrain > 0) {
    supplyConsumes.push({ type: 'consume', payload: { id: stockId, resource: 'power', amount: powerDrain } });
  }
  if (supplyConsumes.length > 0) applyBatch(kernel, batches, supplyConsumes);
  applyBatch(kernel, batches, [
    {
      type: 'set-component',
      payload: {
        id: stockId,
        name: 'powerAlert',
        value: downstreamDark ? 'room.ventilation power dark' : 'clear',
      },
    },
  ]);

  const state = kernel.exportState();
  const supplyRemaining = {
    food: stockOf(state, stockId, 'food'),
    water: stockOf(state, stockId, 'water'),
    oxygen: stockOf(state, stockId, 'oxygen'),
    power: stockOf(state, stockId, 'power'),
  };
  const supplyStocksSimulated = supplyRemaining.food !== suppliesAtTick0.food
    || supplyRemaining.water !== suppliesAtTick0.water
    || supplyRemaining.oxygen !== suppliesAtTick0.oxygen
    || supplyRemaining.power !== suppliesAtTick0.power;
  return {
    playable: false,
    godot: false,
    kernelBound: true,
    scenarioId: descriptor.id,
    seed,
    stateHash: kernel.stateHash(),
    tick: kernel.tick,
    outOfScope: descriptor.outOfScope.slice(),
    features: {
      trade: false,
      refugees: false,
      tdLevels: false,
      speed2x: false,
      speed5x: false,
      leaderboard: false,
    },
    crew: {
      templateId: crew.templateId,
      size: crew.size,
      cost: crew.cost,
      remainingPoints: crew.remainingPoints,
      capacity: crewRules.capacity,
      budget: crewRules.budget,
      members: crewMemberLines(crew),
    },
    gold: {
      starting: startingGold,
      spent: craftCost,
      remaining: goldAfterCraft,
      kernel: stockOf(state, stockId, 'gold'),
      salaryDebits: 0,
    },
    construction: {
      completedRoomIds: site.completedRoomIds.slice(),
      laborHours: build.laborHours,
    },
    labor: {
      lockedResidentId: locked.id,
      lockedJobId: locked.jobId,
      locked: locked.locked === true,
    },
    teaching,
    ...(opts.interactiveTeaching === true ? { unlockedSystems } : {}),
    infrastructure: {
      downstreamDark,
      pauseRequested,
      pauseAcknowledged: graph.pauseRequested === false,
      generatorLive,
      graph: overlayGraph(graph),
    },
    resources: supplyRemaining,
    supplyStocksSimulated,
    supplies: {
      tick0Days: TICK0_SUPPLY_DAYS,
      starting: suppliesAtTick0,
      remaining: supplyRemaining,
    },
    difficultyId: run.difficultyId,
    checkpoint,
    batches,
    stockId,
  };
}

module.exports = {
  ScenarioHostError,
  DEFAULT_TEMPLATE,
  acceptCrew,
  runSliceAScenario,
  loadKernel,
  replay,
};
