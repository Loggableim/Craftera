'use strict';

/**
 * Bridge from a Slice A host report to presentation dictionaries.
 * Does not spawn Godot and does not claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { HUD_CHIP_IDS, projectHostReport } = require('../games/the-last-100/presentation');
const { runSliceAScenario } = require('../games/the-last-100/host');

const BRIDGE = path.join(
  path.resolve(__dirname, '..'),
  'games',
  'the-last-100',
  'presentation',
  'hostReport.js',
);

function hostShapedReport() {
  return {
    playable: false,
    godot: false,
    crew: {
      templateId: 'crew.shape.mixed',
      size: 8,
      cost: 98,
      remainingPoints: 2,
      capacity: 100,
      budget: 100,
    },
    gold: {
      starting: 80,
      spent: 20,
      remaining: 60,
      kernel: 60,
      salaryDebits: 0,
    },
    infrastructure: {
      downstreamDark: true,
      pauseRequested: true,
      pauseAcknowledged: true,
    },
  };
}

test('a host-shaped report maps gold, the power alert, and the crew summary', () => {
  const report = hostShapedReport();
  const projected = projectHostReport(report);

  assert.strictEqual(projected.playable, false);
  assert.strictEqual(projected.godot, false);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.gold], 60);
  assert.strictEqual(projected.hud.snapshot.resources.gold, 60);
  assert.strictEqual(Object.hasOwn(projected.hud.snapshot.chips, HUD_CHIP_IDS.food), false);
  assert.strictEqual(Object.hasOwn(projected.hud.snapshot.chips, HUD_CHIP_IDS.water), false);
  assert.strictEqual(Object.hasOwn(projected.hud.snapshot.chips, HUD_CHIP_IDS.air), false);
  assert.strictEqual(Object.hasOwn(projected.hud.snapshot.chips, HUD_CHIP_IDS.power), false);
  assert.deepStrictEqual(projected.hud.snapshot.alerts, [{
    text: 'room.ventilation power dark',
    severity: 'critical',
  }]);
  assert.strictEqual(projected.overlay, null);
  assert.deepStrictEqual(projected.crew.snapshot, {
    pointsRemaining: 2,
    crewSize: 8,
  });
  assert.ok(projected.gaps.includes('host report has no infrastructure graph'));
  assert.ok(projected.gaps.includes('host report has no founding member lines'));
  assert.ok(projected.gaps.includes('host report has no food stock'));
  assert.strictEqual(report.playable, false);
});

test('an attached graph and founding evaluate are projected and do not invent supplies', () => {
  const projected = projectHostReport({
    resources: { oxygen: 9 },
    gold: { remaining: 15, kernel: 15 },
    infrastructure: {
      downstreamDark: false,
      graph: {
        edges: [
          {
            id: 'cable.gen-vent',
            from: 'room.generator',
            to: 'room.ventilation',
            network: 'power',
          },
        ],
        brokenEdgeIds: ['cable.gen-vent'],
      },
    },
    foundingEvaluate: {
      remainingPoints: 40,
      size: 4,
      members: [{ archetype: 'generalist', count: 4 }],
    },
  });

  assert.strictEqual(projected.playable, false);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.air], 9);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.gold], 15);
  assert.strictEqual(Object.hasOwn(projected.hud.snapshot, 'alerts'), false);
  assert.deepStrictEqual(projected.overlay.snapshot, {
    edges: [{
      from: 'room.generator',
      to: 'room.ventilation',
      network: 'power',
      broken: true,
    }],
  });
  assert.deepStrictEqual(projected.crew.snapshot, {
    pointsRemaining: 40,
    crewSize: 4,
    members: [{ archetype: 'generalist', count: 4 }],
  });
  assert.strictEqual(projected.gaps.includes('host report has no infrastructure graph'), false);
  assert.strictEqual(projected.gaps.includes('host report has no oxygen stock'), false);
  assert.ok(projected.gaps.includes('host report has no food stock'));
});

test('runSliceAScenario report projects the broken edge and crew lines', () => {
  const report = runSliceAScenario({ seed: 1 });
  const projected = projectHostReport(report);

  assert.strictEqual(report.playable, false);
  assert.strictEqual(projected.playable, false);
  assert.strictEqual(projected.godot, false);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.gold], report.gold.remaining);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.food], report.resources.food);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.water], report.resources.water);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.air], report.resources.oxygen);
  assert.strictEqual(projected.hud.snapshot.chips[HUD_CHIP_IDS.power], report.resources.power);
  assert.ok(report.resources.food < report.supplies.starting.food);
  assert.strictEqual(report.resources.oxygen, 0);
  assert.strictEqual(report.supplyStocksSimulated, true);
  assert.strictEqual(projected.crew.snapshot.pointsRemaining, report.crew.remainingPoints);
  assert.strictEqual(projected.crew.snapshot.crewSize, report.crew.size);
  assert.ok(projected.crew.snapshot.members.length >= 1);
  assert.deepStrictEqual(projected.overlay.snapshot, {
    edges: [{
      from: 'room.generator',
      to: 'room.ventilation',
      network: 'power',
      broken: true,
    }],
  });
  assert.strictEqual(projected.gaps.includes('host report has no infrastructure graph'), false);
  assert.strictEqual(projected.gaps.includes('host report has no founding member lines'), false);
  assert.strictEqual(projected.gaps.includes('host report has no food stock'), false);
  assert.strictEqual(projected.gaps.includes('host report has no oxygen stock'), false);
  assert.deepStrictEqual(projected.hud.snapshot.alerts, [{
    text: 'room.ventilation power dark',
    severity: 'critical',
  }]);
});

test('host bridge does not load Godot or the simulation kernel itself', () => {
  const source = fs.readFileSync(BRIDGE, 'utf8');
  assert.match(source, /function projectHostReport/);
  assert.match(source, /playable: false/);
  assert.match(source, /not a playable game/i);
  assert.doesNotMatch(source, /require\([^)]*simulation\/kernel/);
  assert.doesNotMatch(source, /require\([^)]*\/host/);
  assert.doesNotMatch(source, /require\([^)]*godot/);
});
