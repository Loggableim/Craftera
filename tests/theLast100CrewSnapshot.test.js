'use strict';

/**
 * Projector from a founding-crew evaluate report to a crew-shell dictionary.
 * Does not spawn a presentation runtime and does not claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const foundingTable = require('../games/the-last-100/content/founding-crew.json');
const { createFoundingCrewRules } = require('../games/the-last-100/rules/founding-crew');
const { projectCrewSnapshot } = require('../games/the-last-100/presentation');

test('projectCrewSnapshot maps evaluate remainingPoints and size', () => {
  const rules = createFoundingCrewRules(foundingTable);
  const evaluated = rules.evaluate({
    members: [{ archetype: 'generalist', count: 4 }],
  });
  assert.strictEqual(evaluated.ok, true);
  assert.strictEqual(evaluated.remainingPoints, 68);
  assert.strictEqual(evaluated.size, 4);

  const snapshot = projectCrewSnapshot(evaluated);
  assert.deepStrictEqual(snapshot, {
    pointsRemaining: 68,
    crewSize: 4,
    members: [{ archetype: 'generalist', count: 4 }],
  });
  assert.strictEqual(Object.hasOwn(snapshot, 'remainingPoints'), false);
  assert.strictEqual(Object.hasOwn(snapshot, 'budget'), false);
  assert.strictEqual(Object.hasOwn(snapshot, 'residents'), false);
  assert.strictEqual(evaluated.remainingPoints, 68);
});

test('missing evaluate fields are omitted', () => {
  assert.deepStrictEqual(projectCrewSnapshot({ ok: false, errors: [] }), {});
  assert.deepStrictEqual(projectCrewSnapshot(null), {});
  assert.deepStrictEqual(
    projectCrewSnapshot({ remainingPoints: 10, members: [] }),
    { pointsRemaining: 10 },
  );
});

test('crew projector does not load the simulation kernel or founding rules', () => {
  const source = fs.readFileSync(
    path.join(
      path.resolve(__dirname, '..'),
      'games',
      'the-last-100',
      'presentation',
      'crewSnapshot.js',
    ),
    'utf8',
  );
  assert.match(source, /function projectCrewSnapshot/);
  assert.match(source, /remainingPoints/);
  assert.match(source, /pointsRemaining/);
  assert.match(source, /not a playable game/i);
  assert.doesNotMatch(source, /require\([^)]*simulation\/kernel/);
  assert.doesNotMatch(source, /require\([^)]*founding-crew/);
});
