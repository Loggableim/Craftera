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
    'recipes',
    'difficulty',
    'tutorial',
    'labor',
    'infrastructure',
    'hud',
    'refugees',
    'towerDefense',
    'progression',
    'lootMissions',
    'lootItems',
    'events',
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

  const eventsMod = modules.events;
  requiredKeys(eventsMod, ['schemaVersion', 'events'], 'modules.events');
  assertArray(eventsMod.events, 'modules.events.events');
  if (eventsMod.events.length < 12) {
    fail('modules.events.events must include at least 12 incidents');
  }
  if (eventsMod.includedInSliceA === true) {
    fail('events module must not claim Slice A');
  }
  if (eventsMod.appliedToKernel === true) {
    fail('events module must not claim kernel application');
  }
  if (eventsMod.narrativeAi === true) {
    fail('events module must not claim narrative AI');
  }
  uniqueIds(eventsMod.events, 'modules.events.events');
  const requiredEventIds = [
    'event.pipe-burst',
    'event.raid-warning',
    'event.morale-dip',
    'event.scrap-find',
    'event.filter-clog',
    'event.holiday-cheer',
    'event.refugee-at-door',
    'event.clan-trade-offer',
    'event.contested-ruin',
    'event.sick-crew',
    'event.deserting-scout',
    'event.military-cache',
    'event.feast-day',
    'event.informant-intel',
    'event.rival-radio',
    'event.foundling-arrival',
  ];
  const eventIds = new Set(eventsMod.events.map((item) => item.id));
  for (const id of requiredEventIds) {
    if (!eventIds.has(id)) fail(`modules.events missing required id ${id}`);
  }
  for (let i = 0; i < eventsMod.events.length; i += 1) {
    const event = eventsMod.events[i];
    requiredKeys(event, ['id', 'severity', 'polarity', 'weight', 'choices'], `events[${i}]`);
    assertArray(event.choices, `${event.id}.choices`);
    if (event.choices.length < 1) fail(`${event.id} must have at least one choice`);
    uniqueIds(event.choices, `${event.id}.choices`);
    for (let c = 0; c < event.choices.length; c += 1) {
      const choice = event.choices[c];
      requiredKeys(choice, ['id', 'label'], `${event.id}.choices[${c}]`);
      if (choice.immediate !== undefined) {
        assertPlainObject(choice.immediate, `${event.id}.choices[${c}].immediate`);
      }
      if (choice.delayed !== undefined) {
        assertArray(choice.delayed, `${event.id}.choices[${c}].delayed`);
      }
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
  if (resources.electronicsRecipeId !== 'recipe.pump-controller') {
    fail('electronicsRecipeId must be recipe.pump-controller');
  }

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
  requiredKeys(skills, [
    'status',
    'implemented',
    'model',
    'proficiencyBands',
    'skills',
    'talents',
    'jobs',
  ], 'skills');
  if (skills.status !== 'data-only') fail('skills catalog is data-only');
  if (skills.implemented !== false) fail('skills catalog must not claim implementation');
  requiredKeys(skills.model, ['aptitude', 'learnedSkill', 'experience', 'expertsCanTeach'], 'skills.model');
  requiredKeys(skills.model.labor, ['autoFill', 'manualAssign', 'jobLock'], 'skills.model.labor');
  if (
    skills.model.labor.autoFill !== true
    || skills.model.labor.manualAssign !== true
    || skills.model.labor.jobLock !== true
  ) {
    fail('skills labor tags must match auto-fill, assign, and job-lock');
  }
  assertArray(skills.proficiencyBands, 'proficiencyBands');
  uniqueIds(skills.proficiencyBands, 'proficiency bands');
  const bandIds = skills.proficiencyBands.map((item) => item.id);
  for (const id of manifest.stableIds.proficiencyBands) {
    if (!bandIds.includes(id)) fail(`missing proficiency band ${id}`);
  }
  for (const band of skills.proficiencyBands) {
    requiredKeys(band, [
      'id',
      'rank',
      'min',
      'max',
      'canAutoFill',
      'advancedTasks',
      'canTeach',
    ], `band ${band.id}`);
    if (band.canAutoFill !== true) fail(`${band.id} must remain auto-fill eligible`);
  }
  const expertBand = skills.proficiencyBands.find((item) => item.id === 'expert');
  if (!expertBand || expertBand.canTeach !== true) fail('expert band must be able to teach');

  assertArray(skills.skills, 'skills.skills');
  assertArray(skills.talents, 'skills.talents');
  assertArray(skills.jobs, 'skills.jobs');
  uniqueIds(skills.skills, 'skills');
  uniqueIds(skills.talents, 'talents');
  uniqueIds(skills.jobs, 'jobs');
  const skillIds = new Set(skills.skills.map((item) => item.id));
  const sliceARoomIds = new Set(
    rooms.rooms.filter((room) => room.slice === 'A').map((room) => room.id),
  );
  for (const skill of skills.skills) {
    requiredKeys(skill, [
      'id',
      'name',
      'slice',
      'domain',
      'jobRoomIds',
      'autoFillPreferred',
      'teaching',
    ], `skill ${skill.id}`);
    if (skill.slice !== 'A') fail(`${skill.id} must be Slice A`);
    assertArray(skill.jobRoomIds, `${skill.id}.jobRoomIds`);
    if (skill.jobRoomIds.length < 1) fail(`${skill.id} needs a job room`);
    for (const roomId of skill.jobRoomIds) {
      if (!sliceARoomIds.has(roomId)) fail(`${skill.id} room ${roomId} is not Slice A`);
    }
    requiredKeys(skill.teaching, [
      'teachable',
      'tag',
      'teacherMinBand',
      'facilityRoomId',
      'consumesTicks',
      'competesWithProduction',
      'recordRecoverable',
    ], `${skill.id}.teaching`);
    if (skill.teaching.teachable !== true) fail(`${skill.id} must be teachable`);
    if (!bandIds.includes(skill.teaching.teacherMinBand)) {
      fail(`${skill.id} teacherMinBand is unknown`);
    }
    if (skill.teaching.facilityRoomId !== 'room.classroom') {
      fail(`${skill.id} teaching facility must be classroom`);
    }
  }
  for (const talent of skills.talents) {
    requiredKeys(talent, [
      'id',
      'name',
      'slice',
      'relatedSkillId',
      'learningSpeedMultiplier',
      'teaching',
    ], `talent ${talent.id}`);
    if (talent.slice !== 'A') fail(`${talent.id} must be Slice A`);
    if (!skillIds.has(talent.relatedSkillId)) {
      fail(`${talent.id} relatedSkillId is unknown`);
    }
    requiredKeys(talent.teaching, ['bonusAsTeacher', 'bonusAsLearner'], `${talent.id}.teaching`);
  }
  const jobSkillIds = new Set();
  for (const job of skills.jobs) {
    requiredKeys(job, [
      'id',
      'name',
      'slice',
      'roomId',
      'primarySkillId',
      'autoFill',
      'manualAssign',
      'jobLock',
      'minimumBandForEfficiency',
      'minimumBandForAdvanced',
    ], `job ${job.id}`);
    if (job.slice !== 'A') fail(`${job.id} must be Slice A`);
    if (job.autoFill !== true || job.manualAssign !== true || job.jobLock !== true) {
      fail(`${job.id} must encode auto-fill, manual assign, and job-lock`);
    }
    if (!skillIds.has(job.primarySkillId)) fail(`${job.id} primarySkillId is unknown`);
    if (!sliceARoomIds.has(job.roomId)) fail(`${job.id} room is not Slice A`);
    if (!bandIds.includes(job.minimumBandForEfficiency) || !bandIds.includes(job.minimumBandForAdvanced)) {
      fail(`${job.id} proficiency bands are unknown`);
    }
    jobSkillIds.add(job.primarySkillId);
  }
  for (const skill of skills.skills) {
    if (!jobSkillIds.has(skill.id)) fail(`${skill.id} has no Slice A job`);
  }

  const recipes = modules.recipes;
  requiredKeys(recipes, [
    'implemented',
    'includedInSliceATowerDefense',
    'items',
    'recipes',
    'deferred',
  ], 'recipes');
  if (recipes.implemented !== false) fail('recipes must not claim implementation');
  if (recipes.includedInSliceATowerDefense !== false) fail('TD recipes must stay out of Slice A');
  assertArray(recipes.items, 'recipes.items');
  assertArray(recipes.recipes, 'recipes.recipes');
  assertArray(recipes.deferred, 'recipes.deferred');
  uniqueIds(recipes.items, 'recipe items');
  uniqueIds(recipes.recipes, 'recipes');
  if (recipes.recipes.length !== 1) fail('Slice A authors exactly one electronics recipe');
  const pump = recipes.recipes[0];
  requiredKeys(pump, [
    'id',
    'name',
    'slice',
    'includedInSliceA',
    'towerDefense',
    'stationRoomId',
    'jobId',
    'requiredSkillId',
    'minimumProficiencyBand',
    'outputItemId',
    'inputs',
    'goldCost',
    'goldCostRelativeToClanPurchase',
  ], 'pump-controller recipe');
  if (pump.id !== 'recipe.pump-controller') fail('the Slice A electronics recipe must be pump-controller');
  if (pump.slice !== 'A' || pump.includedInSliceA !== true) fail('pump-controller must be Slice A');
  if (pump.towerDefense !== false) fail('pump-controller is not a tower-defense recipe');
  if (pump.goldCost * 2 !== relative.typicalClanPurchaseGold) {
    fail('pump-controller goldCost must be half a typical clan purchase');
  }
  if (pump.goldCost !== relative.electronicsCraftGold) {
    fail('pump-controller goldCost must match electronicsCraftGold');
  }
  if (pump.goldCostRelativeToClanPurchase !== 0.5) {
    fail('pump-controller relative cost must be 0.5');
  }
  if (pump.inputs.gold !== pump.goldCost) fail('pump-controller gold input must equal goldCost');
  if (!skillIds.has(pump.requiredSkillId)) fail('pump-controller requiredSkillId is unknown');
  if (!bandIds.includes(pump.minimumProficiencyBand)) fail('pump-controller band is unknown');
  const craftJob = skills.jobs.find((item) => item.id === pump.jobId);
  if (!craftJob) fail('pump-controller jobId is unknown');
  const pumpItem = recipes.items.find((item) => item.id === pump.outputItemId);
  if (!pumpItem) fail('pump-controller output item is missing');
  if (pumpItem.towerDefense !== false) fail('pump-controller item must not be TD');
  const turret = recipes.deferred.find((item) => item.id === 'recipe.turret-controller');
  if (!turret) fail('turret-controller must remain deferred');
  if (turret.includedInSliceA !== false || turret.towerDefense !== true) {
    fail('turret-controller must stay out of Slice A as TD');
  }
  if (manifest.stableIds.electronicsRecipe !== pump.id) {
    fail('manifest stableIds.electronicsRecipe must match pump-controller');
  }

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
  if (labor.autoFillPrefersMatchingSkill !== true) {
    fail('auto-fill must prefer matching skills');
  }
  if (labor.manualAssignIgnoresProfession !== true) {
    fail('manual assign must ignore profession');
  }
  if (labor.jobLockUsesSkillCatalogJobIds !== true) {
    fail('job-lock must use skill catalog job ids');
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
