'use strict';

/**
 * PG-07: headless full editor playthrough.
 * Real local server, project save/reload, publish, install, and
 * test-as-published (Godot headless exit 0).
 */

const test = require('node:test');
const assert = require('node:assert');

const { runEditorPlaythroughSmoke } = require('../platform/smoke/editorPlaythrough');

test('editor playthrough creates, saves, publishes, installs, and runs a project', async () => {
  const report = await runEditorPlaythroughSmoke();
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.smoke, 'editor-playthrough');
  assert.ok(report.experienceId.startsWith('exp_'));

  const names = report.steps.map((step) => step.name);
  for (const required of [
    'server-health',
    'experience-create',
    'project-save',
    'project-reload',
    'publish',
    'install',
    'test-as-published',
  ]) {
    assert.ok(names.indexOf(required) !== -1, `missing step ${required}`);
  }

  const saved = report.steps.find((step) => step.name === 'project-save');
  assert.strictEqual(saved.componentCount, 1);
  const tested = report.steps.find((step) => step.name === 'test-as-published');
  assert.strictEqual(tested.exitCode, 0);
  assert.ok(tested.mainScene.startsWith('scenes/'));
});
