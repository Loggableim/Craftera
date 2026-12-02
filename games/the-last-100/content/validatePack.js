'use strict';

/**
 * Host-agnostic checks for The Last 100 content pack.
 * Accepts already-parsed objects. Does not read files, tick a world, or
 * import the simulation kernel.
 */

function fail(message) {
  const error = new Error(message);
  error.name = 'ContentPackError';
  throw error;
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} must be a plain object`);
  }
}

function assertArray(value, label) {
  if (!Array.isArray(value)) fail(`${label} must be an array`);
}

function assertBoolean(value, label) {
  if (typeof value !== 'boolean') fail(`${label} must be a boolean`);
}

function assertNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${label} must be a finite number`);
  }
}

function requiredKeys(object, keys, label) {
  assertPlainObject(object, label);
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(object, key)) {
      fail(`${label} missing required key "${key}"`);
    }
  }
}

function uniqueIds(items, label) {
  const seen = new Set();
  for (const item of items) {
    if (typeof item.id !== 'string' || item.id.trim() === '') {
      fail(`${label} entry missing id`);
    }
    if (seen.has(item.id)) fail(`${label} duplicate id "${item.id}"`);
    seen.add(item.id);
  }
}

function templateCostAndSize(template, archetypesById) {
  let cost = 0;
  let size = 0;
  for (const member of template.members) {
    const archetype = archetypesById.get(member.archetype);
    if (!archetype) {
      fail(`unknown archetype "${member.archetype}" in ${template.id}`);
    }
    if (!Number.isInteger(member.count) || member.count < 1) {
      fail(`${template.id} member count must be a positive integer`);
    }
    cost += archetype.creationPointCost * member.count;
    size += member.count;
  }
  return { cost, size };
}

/**
 * @param {{manifest: object, modules: Record<string, object>}} pack
 * @returns {{ok: true, crew: object}}
 */
function validatePack(pack) {
  assertPlainObject(pack, 'pack');
  requiredKeys(pack, ['manifest', 'modules'], 'pack');
  const { manifest, modules } = pack;
  requiredKeys(manifest, [
    'schemaVersion',
    'id',
    'playable',
    'verticalSlice',
    'towerDefense',
    'stableIds',
    'modules',
  ], 'manifest');
  if (manifest.schemaVersion !== 1) fail('manifest.schemaVersion must be 1');
  if (manifest.id !== 'the-last-100') fail('manifest.id must be the-last-100');
  if (manifest.playable !== false) fail('pack must not claim to be playable');
  if (manifest.kernelLoadsPack !== false) fail('pack must not claim kernel loading');

  const expectedModules = [
    'time',
    'rooms',
    'resources',
    'foundingCrew',
    'skills',
    'difficulty',
    'tutorial',
    'labor',
    'infrastructure',
    'hud',
    'refugees',
    'towerDefense',
  ];
  for (const name of expectedModules) {
    if (typeof manifest.modules[name] !== 'string') {
      fail(`manifest.modules.${name} must be a filename`);
    }
    assertPlainObject(modules[name], `modules.${name}`);
    if (modules[name].schemaVersion !== 1) {
      fail(`modules.${name}.schemaVersion must be 1`);
    }
  }

  const slice = manifest.verticalSlice;
  requiredKeys(slice, ['id', 'mode', 'inScope', 'outOfScope'], 'verticalSlice');
  if (slice.id !== 'A') fail('verticalSlice.id must be A');
  if (slice.mode !== 'bunker-sim-only') fail('Slice A must be bunker-sim-only');
  assertArray(slice.outOfScope, 'verticalSlice.outOfScope');
  for (const later of ['clan-trade', 'refugees', 'tower-defense']) {
    if (!slice.outOfScope.includes(later)) {
      fail(`verticalSlice.outOfScope must include ${later}`);
    }
  }

  if (manifest.towerDefense.separateLevels !== true) {
    fail('tower defense must be separate levels');
  }
  if (manifest.towerDefense.includedInSliceA !== false) {
    fail('tower defense must be excluded from Slice A');
  }

  const time = modules.time;
  requiredKeys(time, ['tickDurationHours', 'ticksPerDay', 'needsResolve', 'productionAdvances'], 'time');
  if (time.tickDurationHours !== 1) fail('tick must be 1 hour');
  if (time.ticksPerDay !== 24) fail('day must be 24 ticks');
  if (time.needsResolve !== 'daily') fail('needs must resolve daily');
  if (time.productionAdvances !== 'every-tick') fail('production must advance every tick');

  const rooms = modules.rooms;
  requiredKeys(rooms, ['rooms'], 'rooms');
  assertArray(rooms.rooms, 'rooms.rooms');
  uniqueIds(rooms.rooms, 'rooms');
  for (const room of rooms.rooms) {
    requiredKeys(room, [
      'id',
      'name',
      'slice',
      'category',
      'startingPresent',
      'tutorialGateId',
      'residentCapacityHint',
      'upgradeTiers',
    ], `room ${room.id}`);
    assertArray(room.upgradeTiers, `${room.id}.upgradeTiers`);
    if (room.upgradeTiers.length < 1) fail(`${room.id} needs at least one upgrade tier`);
  }

  const resources = modules.resources;
  requiredKeys(resources, ['gold', 'relativeCosts', 'startingGold', 'resources'], 'resources');
  requiredKeys(resources.gold, ['id', 'roles', 'singleAuthoritativeStock', 'recurringSalaries'], 'gold');
  if (resources.gold.id !== 'gold') fail('gold.id must be gold');
  if (!resources.gold.roles.includes('trade-currency') || !resources.gold.roles.includes('electronics-input')) {
    fail('gold must be both trade currency and electronics input');
  }
  if (resources.gold.singleAuthoritativeStock !== true) fail('gold must be one stock');
  if (resources.gold.recurringSalaries !== false) fail('recurring salaries must be false');
  const relative = resources.relativeCosts;
  requiredKeys(relative, [
    'typicalClanPurchaseGold',
    'electronicsCraftGold',
    'electronicsCraftRelativeToClanPurchase',
  ], 'relativeCosts');
  assertNumber(relative.typicalClanPurchaseGold, 'typicalClanPurchaseGold');
  assertNumber(relative.electronicsCraftGold, 'electronicsCraftGold');
  if (relative.typicalClanPurchaseGold <= 0) fail('typicalClanPurchaseGold must be positive');
  if (relative.electronicsCraftGold * 2 !== relative.typicalClanPurchaseGold) {
    fail('electronics craft must cost exactly half a typical clan purchase');
  }
  if (relative.electronicsCraftRelativeToClanPurchase !== 0.5) {
    fail('electronicsCraftRelativeToClanPurchase must be 0.5');
  }
  uniqueIds(resources.resources, 'resources');

  const crew = modules.foundingCrew;
  requiredKeys(crew, [
    'capacity',
    'creationPointBudget',
    'creationPointsAreNotGold',
    'minimumCrewSize',
    'fairness',
    'archetypes',
    'templates',
  ], 'foundingCrew');
  if (crew.capacity !== 100) fail('capacity must be 100');
  if (crew.creationPointsAreNotGold !== true) fail('creation points must be separate from Gold');
  if (crew.recurringSalaries !== false) fail('founding crew must not pay salaries');
  requiredKeys(crew.fairness, ['day30BalanceTarget', 'tuneLater', 'bothShapesLegalUnderCapacity'], 'fairness');
  if (crew.fairness.day30BalanceTarget !== null) fail('day-30 fairness target must be unset');
  if (crew.fairness.tuneLater !== true) fail('crew fairness must be marked tune-later');
  if (crew.fairness.bothShapesLegalUnderCapacity !== true) {
    fail('both crew shapes must be legal under capacity 100');
  }
  assertArray(crew.archetypes, 'archetypes');
  assertArray(crew.templates, 'templates');
  uniqueIds(crew.archetypes, 'archetypes');
  uniqueIds(crew.templates, 'templates');
  const archetypesById = new Map(crew.archetypes.map((item) => [item.id, item]));
  if (!archetypesById.has('generalist') || !archetypesById.has('expert')) {
    fail('archetypes must include generalist and expert');
  }

  const requiredTemplates = ['crew.shape.generalist-heavy', 'crew.shape.expert-heavy'];
  const templateIds = new Set(crew.templates.map((item) => item.id));
  for (const id of requiredTemplates) {
    if (!templateIds.has(id)) fail(`missing required crew template ${id}`);
  }
  const crewReport = {};
  for (const template of crew.templates) {
    requiredKeys(template, ['id', 'legal', 'members'], `template ${template.id}`);
    const { cost, size } = templateCostAndSize(template, archetypesById);
    if (size > crew.capacity) fail(`${template.id} exceeds capacity ${crew.capacity}`);
    if (size < crew.minimumCrewSize) fail(`${template.id} is below minimum crew size`);
    if (cost > crew.creationPointBudget) {
      fail(`${template.id} exceeds creation-point budget (${cost} > ${crew.creationPointBudget})`);
    }
    if (template.legal !== true) fail(`${template.id} must be marked legal`);
    crewReport[template.id] = { cost, size };
  }

  const skills = modules.skills;
  requiredKeys(skills, ['status', 'model', 'skills', 'talents'], 'skills');
  if (skills.status !== 'stub') fail('skills catalog must be marked stub');
  requiredKeys(skills.model, ['aptitude', 'learnedSkill', 'experience', 'expertsCanTeach'], 'skills.model');
  assertArray(skills.skills, 'skills.skills');
  assertArray(skills.talents, 'skills.talents');
  uniqueIds(skills.skills, 'skills');
  uniqueIds(skills.talents, 'talents');

  const difficulty = modules.difficulty;
  requiredKeys(difficulty, ['playerChosen', 'appliesAfterTutorial', 'tutorialAlwaysRequired', 'profiles'], 'difficulty');
  if (difficulty.playerChosen !== true) fail('difficulty must be player-chosen');
  if (difficulty.appliesAfterTutorial !== true) fail('difficulty applies after tutorial');
  assertArray(difficulty.profiles, 'difficulty.profiles');
  uniqueIds(difficulty.profiles, 'difficulty profiles');
  const profileIds = difficulty.profiles.map((item) => item.id);
  for (const id of manifest.stableIds.difficultyProfiles) {
    if (!profileIds.includes(id)) fail(`missing difficulty profile ${id}`);
  }
  for (const profile of difficulty.profiles) {
    requiredKeys(profile, ['id', 'label', 'startingPressure'], `difficulty ${profile.id}`);
    requiredKeys(profile.startingPressure, [
      'resourceStockMultiplier',
      'faultRateMultiplier',
      'needDrainMultiplier',
    ], `${profile.id}.startingPressure`);
  }

  const tutorial = modules.tutorial;
  requiredKeys(tutorial, ['gatedUnlock', 'gates'], 'tutorial');
  if (tutorial.gatedUnlock !== true) fail('tutorial must be gated unlock');
  assertArray(tutorial.gates, 'tutorial.gates');
  uniqueIds(tutorial.gates, 'tutorial gates');
  const gateIds = tutorial.gates.map((item) => item.id);
  for (const id of manifest.stableIds.tutorialGates) {
    if (!gateIds.includes(id)) fail(`missing tutorial gate ${id}`);
  }
  const orders = tutorial.gates.map((item) => item.order);
  const sorted = [...orders].sort((a, b) => a - b);
  if (orders.join(',') !== sorted.join(',')) fail('tutorial gates must be in order');

  const labor = modules.labor;
  requiredKeys(labor, ['autoFill', 'manualAssign', 'jobLock', 'flags'], 'labor');
  assertBoolean(labor.autoFill, 'labor.autoFill');
  assertBoolean(labor.manualAssign, 'labor.manualAssign');
  assertBoolean(labor.jobLock, 'labor.jobLock');
  if (labor.autoFill !== true || labor.manualAssign !== true || labor.jobLock !== true) {
    fail('labor model must enable auto-fill, manual assign, and job-lock');
  }
  for (const flag of ['autoFill', 'manualAssign', 'jobLock']) {
    if (!labor.flags.includes(flag)) fail(`labor.flags must include ${flag}`);
  }

  const infrastructure = modules.infrastructure;
  requiredKeys(infrastructure, [
    'faultPropagation',
    'criticalFailurePause',
    'criticalFailurePauseMode',
    'networks',
  ], 'infrastructure');
  if (infrastructure.faultPropagation !== 'downstream-only') {
    fail('infra faults must be downstream-only');
  }
  if (infrastructure.criticalFailurePause !== true) {
    fail('critical infra failures must pause for confirmation');
  }
  assertArray(infrastructure.networks, 'infrastructure.networks');
  uniqueIds(infrastructure.networks, 'networks');

  const hud = modules.hud;
  requiredKeys(hud, ['layout', 'fixedResolution', 'alwaysOn', 'chips', 'miniAlertStripId'], 'hud');
  if (hud.layout !== 'adaptive') fail('HUD layout must be adaptive');
  if (hud.fixedResolution !== false) fail('HUD must not be a fixed resolution');
  if (hud.alwaysOn.miniAlertStrip !== true) fail('HUD must include a permanent mini alert strip');
  assertArray(hud.chips, 'hud.chips');
  uniqueIds(hud.chips, 'hud chips');
  const chipIds = hud.chips.map((item) => item.id);
  for (const id of manifest.stableIds.hudChips) {
    if (!chipIds.includes(id)) fail(`missing HUD chip ${id}`);
  }

  const refugees = modules.refugees;
  requiredKeys(refugees, ['slice', 'implemented', 'preview'], 'refugees');
  if (refugees.slice !== 'B') fail('refugee schema is for slice B');
  if (refugees.implemented !== false) fail('refugees must not be marked implemented');
  requiredKeys(refugees.preview, [
    'interviewSentencesMax',
    'interviewMayContainLies',
    'medicalCheck',
    'medicalCheckScope',
    'suspicionMeter',
  ], 'refugees.preview');
  if (refugees.preview.interviewSentencesMax !== 2) fail('refugee preview is two interview sentences');
  if (refugees.preview.medicalCheck !== true) fail('refugee preview includes medical check');
  if (refugees.preview.medicalCheckScope !== 'health-only') fail('medical check is health only');
  if (refugees.preview.suspicionMeter !== false) fail('no suspicion meter');

  const towerDefense = modules.towerDefense;
  requiredKeys(towerDefense, ['includedInSliceA', 'separateLevels', 'levels'], 'towerDefense');
  if (towerDefense.includedInSliceA !== false) fail('TD module must be out of Slice A');
  if (towerDefense.separateLevels !== true) fail('TD must be separate levels');
  assertArray(towerDefense.levels, 'towerDefense.levels');
  if (towerDefense.levels.length !== 0) fail('TD levels must remain empty until authored');

  return { ok: true, crew: crewReport };
}

module.exports = {
  validatePack,
};
