'use strict';

/**
 * Loader checks for The Last 100 content pack.
 * Parses JSON, asserts required keys and locked grill answers.
 * Does not tick a world or claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { validatePack } = require('../games/the-last-100/content/validatePack.js');

const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'games', 'the-last-100', 'content');

function readJson(rel) {
  const full = path.join(CONTENT, rel);
  const text = fs.readFileSync(full, 'utf8');
  return JSON.parse(text);
}

function loadPack() {
  const manifest = readJson('manifest.json');
  const modules = {};
  for (const [name, rel] of Object.entries(manifest.modules)) {
    modules[name] = readJson(rel);
  }
  return { manifest, modules };
}

test('content pack files exist and parse as JSON', () => {
  const required = [
    'manifest.json',
    'time.json',
    'rooms.json',
    'resources.json',
    'founding-crew.json',
    'skills.json',
    'recipes.json',
    'difficulty.json',
    'tutorial.json',
    'labor.json',
    'infrastructure.json',
    'hud.json',
    'refugees.json',
    'tower-defense.json',
    'progression.json',
    'daily-goals.json',
    'loot-missions.json',
    'loot-items.json',
    'events.json',
    'validatePack.js',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(CONTENT, rel)), rel);
  }
  const pack = loadPack();
  assert.strictEqual(pack.manifest.id, 'the-last-100');
  assert.strictEqual(Object.keys(pack.modules).length, 17);
});

test('validatePack accepts the authored pack and reports legal crew costs', () => {
  const result = validatePack(loadPack());
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.crew['crew.shape.generalist-heavy'].size, 12);
  assert.ok(result.crew['crew.shape.generalist-heavy'].cost <= 100);
  assert.strictEqual(result.crew['crew.shape.expert-heavy'].size, 4);
  assert.strictEqual(result.crew['crew.shape.expert-heavy'].cost, 100);
  assert.ok(result.crew['crew.shape.mixed'].size >= 4);
});

test('grill answers are encoded as data', () => {
  const { manifest, modules } = loadPack();
  const crew = modules.foundingCrew;
  assert.strictEqual(crew.capacity, 100);
  assert.strictEqual(crew.fairness.day30BalanceTarget, null);
  assert.strictEqual(crew.fairness.tuneLater, true);
  assert.strictEqual(crew.fairness.bothShapesLegalUnderCapacity, true);
  assert.strictEqual(crew.creationPointsAreNotGold, true);
  assert.strictEqual(crew.recurringSalaries, false);

  const relative = modules.resources.relativeCosts;
  assert.strictEqual(relative.electronicsCraftGold * 2, relative.typicalClanPurchaseGold);
  assert.strictEqual(relative.electronicsCraftRelativeToClanPurchase, 0.5);
  assert.deepStrictEqual(modules.resources.gold.roles, ['trade-currency', 'electronics-input']);

  assert.strictEqual(modules.labor.autoFill, true);
  assert.strictEqual(modules.labor.manualAssign, true);
  assert.strictEqual(modules.labor.jobLock, true);

  assert.strictEqual(modules.infrastructure.faultPropagation, 'downstream-only');
  assert.strictEqual(modules.infrastructure.criticalFailurePause, true);

  assert.strictEqual(modules.refugees.preview.interviewSentencesMax, 2);
  assert.strictEqual(modules.refugees.preview.medicalCheckScope, 'health-only');
  assert.strictEqual(modules.refugees.implemented, false);

  assert.strictEqual(manifest.towerDefense.separateLevels, true);
  assert.strictEqual(manifest.verticalSlice.mode, 'bunker-sim-only');

  assert.strictEqual(modules.hud.layout, 'adaptive');
  assert.strictEqual(modules.hud.alwaysOn.miniAlertStrip, true);
  assert.strictEqual(modules.hud.chips.length, 5);

  assert.strictEqual(modules.tutorial.gatedUnlock, true);
  assert.strictEqual(modules.difficulty.playerChosen, true);
  assert.strictEqual(modules.difficulty.appliesAfterTutorial, true);

  assert.strictEqual(modules.time.tickDurationHours, 1);
  assert.strictEqual(modules.time.ticksPerDay, 24);
});

test('slice A rooms have upgrade tiers; later rooms stay marked later or B', () => {
  const rooms = loadPack().modules.rooms.rooms;
  const sliceA = rooms.filter((room) => room.slice === 'A');
  assert.ok(sliceA.length >= 10);
  for (const room of sliceA) {
    assert.ok(Array.isArray(room.upgradeTiers) && room.upgradeTiers.length >= 1, room.id);
    assert.ok(Number.isInteger(room.residentCapacityHint));
  }
  const laterIds = rooms.filter((room) => room.slice !== 'A').map((room) => room.id);
  assert.ok(laterIds.includes('room.trade-reception'));
  assert.ok(laterIds.includes('room.quarantine'));
  assert.ok(laterIds.includes('room.defense'));
});

test('pack does not claim gameplay and CONTENT_STATUS lists stubs', () => {
  const { manifest, modules } = loadPack();
  assert.strictEqual(manifest.playable, false);
  assert.strictEqual(manifest.kernelLoadsPack, false);
  assert.strictEqual(modules.skills.status, 'data-only');
  assert.strictEqual(modules.skills.implemented, false);
  assert.strictEqual(modules.recipes.implemented, false);
  assert.deepStrictEqual(modules.towerDefense.levels, []);
  const status = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'CONTENT_STATUS.md'),
    'utf8',
  );
  assert.match(status, /Playable: no/i);
  assert.match(status, /stubs remaining/i);
  assert.match(status, /not a complete playable bunker/i);
  assert.match(status, /not a finished playable bunker/i);
  assert.doesNotMatch(status, /playable vertical slice is done/i);
});

test('Slice A skills catalog has bands, teaching tags, and labor flags', () => {
  const { manifest, modules } = loadPack();
  const { skills, talents, jobs, proficiencyBands } = modules.skills;
  assert.deepStrictEqual(
    proficiencyBands.map((band) => band.id),
    manifest.stableIds.proficiencyBands,
  );
  assert.ok(skills.length >= 11);
  assert.ok(talents.length >= 11);
  assert.ok(jobs.length >= 12);
  for (const skill of skills) {
    assert.strictEqual(skill.slice, 'A', skill.id);
    assert.strictEqual(skill.teaching.teachable, true, skill.id);
    assert.ok(skill.teaching.tag.startsWith('teach.'), skill.id);
    assert.strictEqual(skill.teaching.facilityRoomId, 'room.classroom');
    assert.strictEqual(skill.autoFillPreferred, true);
  }
  const talentSkills = new Set(talents.map((talent) => talent.relatedSkillId));
  for (const skill of skills) {
    assert.ok(talentSkills.has(skill.id), skill.id);
  }
  for (const job of jobs) {
    assert.strictEqual(job.autoFill, true, job.id);
    assert.strictEqual(job.manualAssign, true, job.id);
    assert.strictEqual(job.jobLock, true, job.id);
  }
  assert.ok(jobs.some((job) => job.id === 'job.craft-electronics'));
  assert.ok(jobs.some((job) => job.id === 'job.teach'));
});

test('pump-controller electronics recipe costs half a clan purchase', () => {
  const { manifest, modules } = loadPack();
  const recipe = modules.recipes.recipes[0];
  const relative = modules.resources.relativeCosts;
  assert.strictEqual(recipe.id, 'recipe.pump-controller');
  assert.strictEqual(manifest.stableIds.electronicsRecipe, recipe.id);
  assert.strictEqual(recipe.goldCost, 20);
  assert.strictEqual(relative.typicalClanPurchaseGold, 40);
  assert.strictEqual(recipe.goldCost * 2, relative.typicalClanPurchaseGold);
  assert.strictEqual(recipe.towerDefense, false);
  assert.strictEqual(recipe.includedInSliceA, true);
  assert.strictEqual(modules.recipes.includedInSliceATowerDefense, false);
  const turret = modules.recipes.deferred.find((item) => item.id === 'recipe.turret-controller');
  assert.ok(turret);
  assert.strictEqual(turret.includedInSliceA, false);
  assert.strictEqual(turret.towerDefense, true);
  assert.strictEqual(modules.towerDefense.includedInSliceA, false);
});

test('validatePack rejects missing keys and illegal crew or gold ratios', () => {
  const pack = loadPack();
  delete pack.modules.labor.jobLock;
  assert.throws(() => validatePack(pack), /jobLock/);

  const goldPack = loadPack();
  goldPack.modules.resources.relativeCosts.electronicsCraftGold = 40;
  assert.throws(() => validatePack(goldPack), /half/);

  const crewPack = loadPack();
  crewPack.modules.foundingCrew.templates[0].members[0].count = 200;
  assert.throws(() => validatePack(crewPack), /capacity/);

  const budgetPack = loadPack();
  budgetPack.modules.foundingCrew.templates[0].members[0].count = 13;
  assert.throws(() => validatePack(budgetPack), /creation-point budget/);

  const slicePack = loadPack();
  slicePack.manifest.verticalSlice.mode = 'full-game';
  assert.throws(() => validatePack(slicePack), /bunker-sim-only/);

  const playable = loadPack();
  playable.manifest.playable = true;
  assert.throws(() => validatePack(playable), /playable/);

  const recipePack = loadPack();
  recipePack.modules.recipes.recipes[0].goldCost = 40;
  recipePack.modules.recipes.recipes[0].inputs.gold = 40;
  assert.throws(() => validatePack(recipePack), /half/);

  const jobPack = loadPack();
  jobPack.modules.skills.jobs[0].jobLock = false;
  assert.throws(() => validatePack(jobPack), /job-lock/);

  const bandPack = loadPack();
  delete bandPack.modules.skills.skills[0].teaching;
  assert.throws(() => validatePack(bandPack), /teaching/);

  const tdPack = loadPack();
  tdPack.modules.recipes.recipes[0].towerDefense = true;
  assert.throws(() => validatePack(tdPack), /tower-defense/);
});

test('content pack does not live in the kernel or Godot presentation', () => {
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'simulation', 'kernel', 'content')), false);
  const kernelIndex = path.join(ROOT, 'simulation', 'kernel', 'index.js');
  if (fs.existsSync(kernelIndex)) {
    const text = fs.readFileSync(kernelIndex, 'utf8');
    assert.doesNotMatch(text, /games\/the-last-100\/content/);
  }
  assert.ok(fs.existsSync(CONTENT));
});
