'use strict';

/**
 * Headless Slice A rules harness.
 *
 * Sequences existing Last 100 rules modules. It does not merge them into
 * one world, does not import the simulation kernel, and is not playable.
 */

const foundingCrewTable = require('../content/founding-crew.json');
const tutorial = require('../content/tutorial.json');
const difficulty = require('../content/difficulty.json');
const resources = require('../content/resources.json');
const recipes = require('../content/recipes.json');
const rooms = require('../content/rooms.json');
const laborTable = require('../content/labor.json');
const skills = require('../content/skills.json');
const infrastructureTable = require('../content/infrastructure.json');

const sliceA = require('../slice-a');
const { createFoundingCrewRules } = require('../rules/founding-crew');
const { createProgressionRules } = require('../rules/progression');
const { createGoldRules } = require('../rules/gold');
const { createConstructionRules } = require('../rules/construction');
const { createLaborRules } = require('../rules/labor');
const { createTeachingRules } = require('../rules/teaching');
const { createInfrastructureRules } = require('../rules/infrastructure');
const { projectHudSnapshot } = require('../presentation');

const CREW_TEMPLATE = 'crew.shape.mixed';
const HYDROPONICS = 'room.hydroponics';
const PUMP_RECIPE = 'recipe.pump-controller';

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

function mapCrewToLabor(residents) {
  const mapped = [];
  for (let i = 0; i < residents.length; i += 1) {
    const member = residents[i];
    const skillIds = member.archetype === 'expert' ? ['skill.electrical'] : [];
    mapped.push({
      id: `crew-${member.index}`,
      unlocked: true,
      skillIds,
    });
  }
  return mapped;
}

function alertsFromGraph(graph) {
  const alerts = [];
  const event = graph.events && graph.events[0];
  const nodeIds = event && event.type === 'critical-pause-acknowledged' && Array.isArray(event.nodeIds)
    ? event.nodeIds
    : [];
  for (let i = 0; i < nodeIds.length; i += 1) {
    const nodeId = nodeIds[i];
    let needs = [];
    for (let n = 0; n < graph.nodes.length; n += 1) {
      if (graph.nodes[n].id === nodeId) {
        needs = graph.nodes[n].needs || [];
        break;
      }
    }
    for (let k = 0; k < needs.length; k += 1) {
      const network = needs[k];
      const row = graph.status && graph.status[nodeId];
      if (row && row[network] === false) {
        alerts.push({
          text: `${nodeId} ${network} dark`,
          severity: 'critical',
        });
      }
    }
  }
  return alerts;
}

function firstAssigned(residents) {
  for (let i = 0; i < residents.length; i += 1) {
    if (residents[i].jobId) return residents[i];
  }
  return null;
}

/**
 * Run the Slice A rules smoke path. Not a playable loop.
 * hudSnapshot is a display dictionary only. A host must call apply_snapshot
 * separately; this function does not apply it.
 * @param {{difficultyId?: string, crewTemplateId?: string}} [options]
 */
function runSliceASmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const descriptor = sliceA.loadSliceA();
  const difficultyId = opts.difficultyId || 'standard';
  const crewTemplateId = opts.crewTemplateId || CREW_TEMPLATE;
  const steps = [];

  const crewRules = createFoundingCrewRules(foundingCrewTable);
  const crew = crewRules.fromTemplate(crewTemplateId);
  steps.push({ id: 'founding-crew', templateId: crew.templateId, size: crew.size, cost: crew.cost });

  const progression = createProgressionRules({ tutorial, difficulty });
  let run = progression.createRun();
  for (let i = 0; i < progression.gateIds.length; i += 1) {
    run = progression.completeGate(run, progression.gateIds[i]);
  }
  run = progression.setDifficulty(run, difficultyId);
  const { unlockedRoomIds, unlockedSystems } = splitUnlocks(run.unlockedIds);
  steps.push({
    id: 'progression',
    tutorialComplete: run.tutorialComplete,
    difficultyId: run.difficultyId,
    unlockedCount: run.unlockedIds.length,
  });

  const goldRules = createGoldRules({ resources, recipes });
  let ledger = goldRules.createLedger();
  const craftCost = goldRules.craftCost(PUMP_RECIPE);
  let crafted = false;
  if (goldRules.balance(ledger) >= craftCost) {
    ledger = goldRules.craft(ledger, PUMP_RECIPE);
    crafted = true;
  }
  steps.push({
    id: 'gold-craft',
    crafted,
    recipeId: PUMP_RECIPE,
    gold: goldRules.balance(ledger),
    craftIsHalfPurchase: goldRules.compareCraftToPurchase().craftIsHalfPurchase,
  });

  const construction = createConstructionRules({ rooms, resources });
  const cost = construction.buildCost(HYDROPONICS);
  const materials = {};
  const materialIds = Object.keys(cost.materials);
  for (let i = 0; i < materialIds.length; i += 1) {
    materials[materialIds[i]] = cost.materials[materialIds[i]];
  }
  let site = construction.createSite({ unlockedIds: run.unlockedIds.slice() });
  const started = construction.startBuild(site, { roomId: HYDROPONICS }, materials);
  site = construction.advanceBuild(started.site, {
    buildId: started.site.builds[0].id,
    hours: cost.laborHours,
  });
  site = construction.completeBuild(site, { buildId: started.site.builds[0].id });
  steps.push({
    id: 'construction',
    roomId: HYDROPONICS,
    completed: site.completedRoomIds.indexOf(HYDROPONICS) !== -1,
  });

  const laborRules = createLaborRules({ labor: laborTable, jobs: skills.jobs });
  let laborState = laborRules.autoFill({
    unlockedRoomIds,
    unlockedSystems,
    posts: [
      { jobId: 'job.operate-generator', slots: 1 },
      { jobId: 'job.treat-water', slots: 1 },
      { jobId: 'job.grow-food', slots: 1 },
    ],
    residents: mapCrewToLabor(crew.residents),
  });
  const lockedResident = firstAssigned(laborState.residents);
  if (!lockedResident) {
    const error = new Error('auto-fill seated nobody');
    error.name = 'HarnessError';
    throw error;
  }
  laborState = laborRules.lockJob(laborState, { residentId: lockedResident.id });
  steps.push({
    id: 'labor',
    lockedResidentId: lockedResident.id,
    lockedJobId: laborState.residents.find((item) => item.id === lockedResident.id).jobId,
    locked: laborState.residents.find((item) => item.id === lockedResident.id).locked === true,
  });

  const teachingRules = createTeachingRules(skills);
  const teacherId = `crew-${crew.residents[0].index}`;
  const learnerId = `crew-${crew.residents[crew.residents.length - 1].index}`;
  let teachingState = teachingRules.teach({
    unlockedSystems,
    unlockedRoomIds,
    residents: [
      { id: teacherId, skills: { 'skill.electrical': { band: 'expert' } } },
      { id: learnerId, skills: { 'skill.electrical': { band: 'novice' } } },
    ],
  }, {
    teacherId,
    learnerId,
    skillId: 'skill.electrical',
  });
  steps.push({
    id: 'teaching',
    fromBand: teachingState.events[0].fromBand,
    toBand: teachingState.events[0].toBand,
    learnerBand: teachingRules.bandOf(teachingState, learnerId, 'skill.electrical'),
  });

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
  const pauseRequested = graph.pauseRequested === true;
  graph = infra.acknowledgePause(graph);
  steps.push({
    id: 'infrastructure',
    downstreamDark: infra.isPowered(graph, 'room.ventilation', 'power') === false,
    generatorLive: infra.isPowered(graph, 'room.generator', 'power') === true,
    pauseRequested,
    pauseAcknowledged: graph.pauseRequested === false,
  });

  return {
    playable: false,
    kernelStepsWorld: false,
    scenarioId: descriptor.id,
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
    },
    progression: {
      tutorialComplete: run.tutorialComplete,
      difficultyId: run.difficultyId,
      startingPressure: progression.startingPressure(run),
    },
    gold: {
      crafted,
      remaining: goldRules.balance(ledger),
    },
    construction: {
      completedRoomIds: site.completedRoomIds.slice(),
    },
    labor: {
      lockedResidentId: lockedResident.id,
      locked: true,
    },
    teaching: {
      learnerId,
      toBand: teachingState.events[0].toBand,
    },
    infrastructure: {
      pauseAcknowledged: true,
      downstreamDark: true,
    },
    steps,
    hudSnapshot: projectHudSnapshot({
      resources: {},
      gold: ledger,
      alerts: alertsFromGraph(graph),
    }),
  };
}

module.exports = {
  CREW_TEMPLATE,
  HYDROPONICS,
  PUMP_RECIPE,
  runSliceASmoke,
};
