'use strict';

/**
 * Unit-Tests für den Planner (AP-12.4).
 * Läuft mit Node's eingebautem Test-Runner: `npm test`.
 */

const test = require('node:test');
const assert = require('node:assert');

const { Planner, GAMEPLAY_PROMPT, SCENE_PROMPT } = require('../ai/agents/planner.js');
const { createGDD } = require('../engine/gdd.js');
const { createScene, createEntity } = require('../engine/scene.js');
const { createEntity: createEntityModel } = require('../engine/entity.js');

/** Mock-Provider: Aufruf 1 → gameplay, Aufruf 2 → scene. */
function mockProvider(gameplay, scene) {
  const calls = [gameplay, scene];
  let i = 0;
  return {
    async generateStructured() {
      const result = calls[Math.min(i, calls.length - 1)];
      i += 1;
      return result;
    },
  };
}

/** Baut eine kleine Architektur (wie AP-12.3 sie liefert). */
function makeArchitecture() {
  const scene = createScene({ name: 'Main' });
  const entity = createEntityModel({ sceneId: scene.sceneId, name: 'Player' });
  return { scenes: [scene], entities: [entity], components: [] };
}

test('GAMEPLAY_PROMPT und SCENE_PROMPT sind definiert', () => {
  assert.match(GAMEPLAY_PROMPT, /"tasks"/);
  assert.match(SCENE_PROMPT, /"tasks"/);
});

test('plan erzeugt Tasks mit Dependencies', async () => {
  const provider = mockProvider(
    { tasks: [{ title: 'Bewegungssystem', agent: 'gameplay', priority: 'high' }] },
    { tasks: [{ title: 'Szene bauen', agent: 'scene', priority: 'medium' }] }
  );
  const planner = new Planner({ provider });
  const result = await planner.plan(makeArchitecture(), { gdd: createGDD({ title: 'Space Runner' }) });

  assert.ok(result.tasks.length >= 2);
  const gameplay = result.tasks.find((t) => t.agent === 'gameplay');
  const scene = result.tasks.find((t) => t.agent === 'scene');
  assert.ok(gameplay);
  assert.ok(scene);
  // Scene-Task hängt vom Gameplay-Task ab.
  assert.deepStrictEqual(scene.dependencies, [gameplay.id]);
});

test('plan mappt ungültige Agent-Typen auf code', async () => {
  const provider = mockProvider(
    { tasks: [{ title: 'X', agent: 'unbekannt' }] },
    { tasks: [] }
  );
  const planner = new Planner({ provider });
  const result = await planner.plan(makeArchitecture());
  const task = result.tasks.find((t) => t.title === 'X');
  assert.ok(task);
  assert.strictEqual(task.agent, 'code');
});

test('plan vermeidet Duplikate per Titel', async () => {
  const provider = mockProvider(
    { tasks: [{ title: 'Duplikat', agent: 'gameplay' }] },
    { tasks: [{ title: 'Duplikat', agent: 'scene' }] }
  );
  const planner = new Planner({ provider });
  const result = await planner.plan(makeArchitecture());
  const dupes = result.tasks.filter((t) => t.title === 'Duplikat');
  assert.strictEqual(dupes.length, 1);
});

test('plan wirft ohne architecture.scenes', async () => {
  const planner = new Planner({ provider: mockProvider({}, {}) });
  await assert.rejects(() => planner.plan({}), /"architecture" mit scenes ist erforderlich/);
});

test('plan wirft, wenn AI keine Tasks erzeugt', async () => {
  const planner = new Planner({ provider: mockProvider({ tasks: [] }, { tasks: [] }) });
  await assert.rejects(() => planner.plan(makeArchitecture()), /keine Tasks erzeugt/);
});