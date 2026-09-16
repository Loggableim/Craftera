'use strict';
// Verifikation AP-12.4: Planner erzeugt Task Graph real (Ollama-Cloud).
const { Planner } = require('../ai/agents/planner.js');
const { Architect } = require('../ai/agents/architect.js');
const { createGDD } = require('../engine/gdd.js');

(async () => {
  const gdd = createGDD({
    title: 'Stellar Drift',
    genre: 'Arcade-Rennspiel',
    summary: 'Weltraum-Rennspiel mit Asteroiden-Ausweichen und Power-Ups.',
    coreLoop: 'Rase durch Asteroidenfelder, sammle Power-Ups, schlage Bestzeiten.',
    features: ['Power-Ups', 'Mehrere Raumschiffe', 'Bestenlisten'],
    controls: 'Pfeiltasten/WASD zum Steuern, Leertaste für Boost',
  });

  // Architektur vom Architect erzeugen (real).
  const architect = new Architect({});
  const arch = await architect.architect(gdd);
  console.log('ARCH: scenes=' + arch.scenes.length, 'entities=' + arch.entities.length);

  // Task Graph vom Planner erzeugen (real).
  const planner = new Planner({});
  const result = await planner.plan(arch, { gdd });
  console.log('TASKS:', result.tasks.length);
  for (const t of result.tasks) {
    console.log(`  [${t.agent}/${t.priority}] ${t.title} (deps: ${t.dependencies.length})`);
  }
  if (result.tasks.length > 0) {
    console.log('VERIFY_OK');
  } else {
    console.log('VERIFY_FAIL');
    process.exit(1);
  }
})();