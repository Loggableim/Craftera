'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { McpRegistry } = require('../mcp/registry.js');
const {
  PLAYTEST_TOOL_NAMES,
  MAX_SWEEP_SEEDS,
  MAX_SWEEP_TICKS,
  registerPlaytestTools,
} = require('../mcp/tools/playtestTools.js');
const kernelModule = require('../simulation/kernel/index.js');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RESULT_MARKER = 'CRAFTERA_PLAYSCRIPT_RESULT ';

function makeRegistry() {
  const registry = new McpRegistry();
  registerPlaytestTools(registry);
  return registry;
}

function parseToolResult(res) {
  assert.ok(res && Array.isArray(res.content), 'MCP result must have a content array');
  const textItem = res.content.find((item) => item.type === 'text');
  assert.ok(textItem && typeof textItem.text === 'string', 'MCP result must contain a text block');
  return {
    isError: res.isError === true,
    payload: JSON.parse(textItem.text),
    content: res.content,
  };
}

async function callTool(registry, name, args) {
  return parseToolResult(await registry.callTool(name, args));
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createButtonProject(godotDir) {
  fs.mkdirSync(path.join(godotDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scripts'), { recursive: true });

  fs.writeFileSync(
    path.join(godotDir, 'project.godot'),
    [
      'config_version=5',
      '',
      '[application]',
      'config/name="PlaytestToolsTest"',
      'run/main_scene="res://scenes/main.tscn"',
      '',
    ].join('\n'),
    'utf8'
  );

  // The `pressed` signal is wired to `_on_pressed` through the .tscn [connection].
  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'main.gd'),
    [
      'extends Control',
      '',
      'func _on_pressed() -> void:',
      '\t$StatusLabel.text = "Clicked!"',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=2 format=3]',
      '',
      '[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]',
      '',
      '[node name="Main" type="Control"]',
      'layout_mode = 3',
      'anchors_preset = 15',
      'anchor_right = 1.0',
      'anchor_bottom = 1.0',
      'script = ExtResource("1_main")',
      '',
      '[node name="Backdrop" type="ColorRect" parent="."]',
      'layout_mode = 1',
      'anchors_preset = 15',
      'anchor_right = 1.0',
      'anchor_bottom = 1.0',
      'color = Color(0.12, 0.22, 0.34, 1)',
      '',
      '[node name="PressMe" type="Button" parent="."]',
      'layout_mode = 0',
      'offset_left = 80.0',
      'offset_top = 80.0',
      'offset_right = 320.0',
      'offset_bottom = 140.0',
      'text = "Press Me"',
      '',
      '[node name="StatusLabel" type="Label" parent="."]',
      'layout_mode = 0',
      'offset_left = 80.0',
      'offset_top = 200.0',
      'offset_right = 600.0',
      'offset_bottom = 260.0',
      'text = "Not clicked yet"',
      '',
      '[connection signal="pressed" from="PressMe" to="." method="_on_pressed"]',
      '',
    ].join('\n'),
    'utf8'
  );
}

function assertValidPng(filePath, expectedWidth, expectedHeight) {
  assert.ok(fs.existsSync(filePath), `expected capture to exist on disk: ${filePath}`);
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length > 1000, `expected PNG > 1000 bytes, got ${buf.length} (${filePath})`);
  assert.ok(buf.subarray(0, 8).equals(PNG_MAGIC), `missing PNG magic header: ${filePath}`);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `expected IHDR chunk: ${filePath}`);
  assert.equal(buf.readUInt32BE(16), expectedWidth, `unexpected PNG width: ${filePath}`);
  assert.equal(buf.readUInt32BE(20), expectedHeight, `unexpected PNG height: ${filePath}`);
  return buf;
}

// ---------------------------------------------------------------------------
// godot_play_script
// ---------------------------------------------------------------------------

test('MCP-18 registration: registers exactly godot_play_script and sim_balance_sweep', () => {
  const registry = makeRegistry();
  const tools = registry.listTools();
  const names = tools.map((t) => t.name).sort();

  assert.deepEqual(names, Array.from(PLAYTEST_TOOL_NAMES).sort());
  assert.deepEqual(names, ['godot_play_script', 'sim_balance_sweep']);

  for (const tool of tools) {
    assert.ok(tool.description.length > 0, `tool ${tool.name} needs a description`);
    assert.equal(tool.inputSchema.type, 'object', `tool ${tool.name} inputSchema must be object`);
    assert.equal(tool.inputSchema.additionalProperties, false, `${tool.name} must close its schema`);
  }

  assert.throws(() => registerPlaytestTools(null), /McpRegistry/);
});

test('MCP-18 godot_play_script: LIVE windowed run clicks a wired Button, asserts Label text and captures PNGs', async () => {
  const tmpRoot = createTempDir('craftera-mcp-playtest-');
  const godotDir = path.join(tmpRoot, 'godot');
  const outputDir = path.join(tmpRoot, 'captures');

  try {
    createButtonProject(godotDir);
    const registry = makeRegistry();

    const res = await callTool(registry, 'godot_play_script', {
      godotDir,
      outputDir,
      width: 1280,
      height: 720,
      timeoutMs: 60000,
      includeBase64: true,
      actions: [
        { action: 'wait_frames', count: 3 },
        { action: 'assert_node', nodePath: 'StatusLabel', property: 'text', equals: 'Not clicked yet' },
        { action: 'capture', name: '01-before' },
        { action: 'click_button', nodePath: 'PressMe' },
        { action: 'wait_frames', count: 3 },
        { action: 'assert_node', nodePath: 'StatusLabel', property: 'text', equals: 'Clicked!' },
        { action: 'capture', name: '02-after' },
      ],
    });

    assert.equal(res.isError, false, `tool returned error: ${JSON.stringify(res.payload)}`);
    const payload = res.payload;

    assert.equal(payload.ok, true, `expected ok=true; errors=${JSON.stringify(payload.errors)}`);
    assert.equal(payload.godotDir, godotDir);
    assert.equal(payload.scenePath, 'res://scenes/main.tscn');
    assert.equal(payload.exitCode, 0);
    assert.equal(payload.headless, false, 'a capture action must force a windowed (rendered) run');
    assert.equal(payload.stepsCompleted, 7);
    assert.deepEqual(payload.errors, []);
    assert.ok(typeof payload.durationMs === 'number' && payload.durationMs >= 0);
    assert.ok(
      payload.stdout.includes(RESULT_MARKER),
      'runner must print the CRAFTERA_PLAYSCRIPT_RESULT stdout marker'
    );

    // Per-step results.
    assert.equal(payload.steps.length, 7);
    assert.ok(payload.steps.every((step, i) => step.ok === true && step.index === i));

    // Both assertions recorded and passed.
    assert.equal(payload.assertions.length, 2);
    assert.ok(payload.assertions.every((a) => a.passed === true), JSON.stringify(payload.assertions));
    assert.equal(payload.assertions[0].actual, 'Not clicked yet');
    assert.equal(payload.assertions[0].expected, 'Not clicked yet');
    assert.equal(payload.assertions[1].actual, 'Clicked!');
    assert.equal(payload.assertions[1].expected, 'Clicked!');

    // Both captures exist as valid PNGs.
    assert.equal(payload.captures.length, 2);
    assert.equal(payload.captures[0].name, '01-before');
    assert.equal(payload.captures[1].name, '02-after');

    const beforePath = path.join(outputDir, '01-before.png');
    const afterPath = path.join(outputDir, '02-after.png');
    assert.equal(payload.captures[0].path, beforePath);
    assert.equal(payload.captures[1].path, afterPath);
    assertValidPng(beforePath, 1280, 720);
    assertValidPng(afterPath, 1280, 720);
    assert.equal(payload.captures[0].width, 1280);
    assert.equal(payload.captures[0].height, 720);

    // includeBase64: text metadata + one image block per capture.
    assert.equal(res.content.length, 3, 'expected 1 text block + 2 image blocks');
    const imageBlocks = res.content.filter((item) => item.type === 'image');
    assert.equal(imageBlocks.length, 2);
    for (const imageBlock of imageBlocks) {
      assert.equal(imageBlock.mimeType, 'image/png');
      const decoded = Buffer.from(imageBlock.data, 'base64');
      assert.ok(decoded.length > 1000, 'decoded base64 PNG should be > 1000 bytes');
      assert.ok(decoded.subarray(0, 8).equals(PNG_MAGIC), 'decoded image must start with PNG magic');
    }
    assert.deepEqual(
      Buffer.from(imageBlocks[0].data, 'base64'),
      fs.readFileSync(beforePath),
      'first image block must be the 01-before capture'
    );
    assert.deepEqual(
      Buffer.from(imageBlocks[1].data, 'base64'),
      fs.readFileSync(afterPath),
      'second image block must be the 02-after capture'
    );

    // Without includeBase64 the tool returns plain text metadata only.
    const metaOnly = await callTool(registry, 'godot_play_script', {
      godotDir,
      outputDir,
      timeoutMs: 60000,
      actions: [
        { action: 'wait_frames', count: 2 },
        { action: 'capture', name: '03-meta-only' },
      ],
    });
    assert.equal(metaOnly.isError, false);
    assert.equal(metaOnly.content.length, 1);
    assert.equal(metaOnly.content[0].type, 'text');
    assert.equal(metaOnly.payload.ok, true);
    assert.equal(metaOnly.payload.captures.length, 1);
    assertValidPng(path.join(outputDir, '03-meta-only.png'), 1280, 720);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('MCP-18 godot_play_script: a deliberately failing assertion yields ok=false with a clear message', async () => {
  const tmpRoot = createTempDir('craftera-mcp-playtest-fail-');
  const godotDir = path.join(tmpRoot, 'godot');

  try {
    createButtonProject(godotDir);
    const registry = makeRegistry();

    const res = await callTool(registry, 'godot_play_script', {
      godotDir,
      timeoutMs: 60000,
      // No capture action -> the run is headless.
      actions: [
        { action: 'wait_frames', count: 2 },
        { action: 'assert_node', nodePath: 'StatusLabel', property: 'text', equals: 'Clicked!' },
        { action: 'assert_node', nodePath: 'StatusLabel', property: 'text', equals: 'Not clicked yet' },
      ],
    });

    assert.equal(res.isError, false, `tool returned error: ${JSON.stringify(res.payload)}`);
    const payload = res.payload;

    assert.equal(payload.ok, false, 'a failed assertion must make ok=false');
    assert.equal(payload.exitCode, 1);
    assert.equal(payload.headless, true);
    assert.equal(payload.assertions.length, 2);
    assert.equal(payload.assertions[0].passed, false);
    assert.equal(payload.assertions[0].actual, 'Not clicked yet');
    assert.equal(payload.assertions[0].expected, 'Clicked!');
    assert.equal(payload.assertions[1].passed, true, 'the script keeps running after a failed assertion');

    const failed = payload.assertions[0];
    assert.match(failed.message, /StatusLabel/);
    assert.match(failed.message, /expected "Clicked!"/);
    assert.match(failed.message, /got "Not clicked yet"/);

    const assertionErrors = payload.errors.filter((e) => e.type === 'ASSERTION_FAILED');
    assert.equal(assertionErrors.length, 1);
    assert.equal(assertionErrors[0].stepIndex, 1);
    assert.equal(payload.steps[1].ok, false);
    assert.equal(payload.steps[2].ok, true);
    assert.equal(res.content.length, 1, 'no captures -> no image blocks');

    // A missing button node is reported as an error instead of being silently ignored.
    const missing = await callTool(registry, 'godot_play_script', {
      godotDir,
      timeoutMs: 60000,
      actions: [{ action: 'click_button', nodePath: 'NoSuchButton' }],
    });
    assert.equal(missing.isError, false);
    assert.equal(missing.payload.ok, false);
    assert.equal(missing.payload.exitCode, 1);
    assert.ok(
      missing.payload.errors.some((e) => e.type === 'BUTTON_NOT_FOUND' && /NoSuchButton/.test(e.message)),
      `expected BUTTON_NOT_FOUND error, got: ${JSON.stringify(missing.payload.errors)}`
    );

    // call_method drives the same wired handler; invalid actions are rejected before Godot starts.
    const viaMethod = await callTool(registry, 'godot_play_script', {
      godotDir,
      timeoutMs: 60000,
      actions: [
        { action: 'call_method', nodePath: '.', method: '_on_pressed' },
        { action: 'wait_frames', count: 1 },
        { action: 'press_key', key: 'Space', holdFrames: 1 },
        { action: 'assert_node', nodePath: 'StatusLabel', property: 'text', equals: 'Clicked!' },
      ],
    });
    assert.equal(viaMethod.payload.ok, true, JSON.stringify(viaMethod.payload.errors));
    assert.equal(viaMethod.payload.assertions[0].passed, true);

    const badAction = await callTool(registry, 'godot_play_script', {
      godotDir,
      actions: [{ action: 'teleport_player' }],
    });
    assert.equal(badAction.isError, true);
    assert.equal(badAction.payload.code, 'INVALID_ACTION');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// sim_balance_sweep
// ---------------------------------------------------------------------------

const SWEEP_SETUP = [
  { type: 'create-entity', payload: { components: { kind: 'settlement', name: 'Outpost' } } },
  { type: 'define-resource', payload: { name: 'credits', unit: 'coin' } },
  { type: 'open-inventory', payload: { id: 'e1' } },
];

const SWEEP_PER_STEP = [
  { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 5 } },
  { type: 'draw-random', payload: { count: 2 } },
];

const SWEEP_SCHEDULED = [
  {
    atTick: 0,
    commands: [
      { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 3 } },
      { type: 'create-entity', payload: { components: { kind: 'worker', role: 'scout' } } },
    ],
  },
  { atTick: 3, commands: [{ type: 'consume', payload: { id: 'e1', resource: 'credits', amount: 2 } }] },
  { atTick: 6, commands: [{ type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 7 } }] },
];

const SWEEP_METRICS = {
  include: ['tick', 'entityCount', 'journalLength', 'resourceTotals', 'lastRandomValue'],
  resourceIds: ['credits'],
};

function sweepArgs(overrides = {}) {
  return {
    seedCount: 5,
    startSeed: 100,
    ticksPerRun: 10,
    stepSize: 4,
    setupCommands: SWEEP_SETUP,
    perStepCommands: SWEEP_PER_STEP,
    scheduledCommands: SWEEP_SCHEDULED,
    metrics: SWEEP_METRICS,
    ...overrides,
  };
}

/**
 * Independent reference: replays the documented sweep semantics directly on the
 * kernel (fresh kernel per seed, setup at tick 0, scheduled batches at their
 * exact tick, per-step commands after each stepSize increment).
 */
function referenceSweepRun(seed, args) {
  const kernel = kernelModule.createKernel({ seed });
  kernel.apply(args.setupCommands || []);
  const pending = (args.scheduledCommands || [])
    .map((entry) => ({ atTick: entry.atTick, commands: entry.commands }))
    .sort((a, b) => a.atTick - b.atTick);

  const applyScheduledThrough = (limitTick) => {
    let tick = kernel.tick;
    while (pending.length > 0 && pending[0].atTick <= limitTick) {
      const entry = pending.shift();
      if (entry.atTick > tick) {
        kernel.apply([{ type: 'advance', payload: { ticks: entry.atTick - tick } }]);
        tick = kernel.tick;
      }
      kernel.apply(entry.commands);
    }
  };

  applyScheduledThrough(0);
  while (kernel.tick < args.ticksPerRun) {
    const stepEnd = Math.min(kernel.tick + args.stepSize, args.ticksPerRun);
    applyScheduledThrough(stepEnd);
    if (kernel.tick < stepEnd) {
      kernel.apply([{ type: 'advance', payload: { ticks: stepEnd - kernel.tick } }]);
    }
    kernel.apply(args.perStepCommands || []);
  }

  const state = kernel.exportState();
  let lastRandomValue = null;
  for (const event of state.journal) {
    if (event.type === 'random-drawn' && event.values.length > 0) {
      lastRandomValue = event.values[event.values.length - 1];
    }
  }
  return {
    seed,
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    metrics: {
      entityCount: Object.keys(state.entities).length,
      journalLength: state.journal.length,
      credits: Object.values(state.inventories).reduce(
        (sum, slot) => sum + (slot.credits || 0),
        0
      ),
      lastRandomValue,
    },
  };
}

function expectedStats(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    min: sorted[0],
    median,
    mean: sorted.reduce((sum, v) => sum + v, 0) / sorted.length,
    max: sorted[sorted.length - 1],
  };
}

test('MCP-18 sim_balance_sweep: 5-seed kernel sweep aggregates Min/Median/Mean/Max and matches a reference replay', async () => {
  const registry = makeRegistry();
  const args = sweepArgs();
  const res = await callTool(registry, 'sim_balance_sweep', args);

  assert.equal(res.isError, false, `sweep failed: ${JSON.stringify(res.payload)}`);
  const sweep = res.payload;

  assert.equal(sweep.ok, true);
  assert.equal(sweep.seedCount, 5);
  assert.equal(sweep.succeededCount, 5);
  assert.equal(sweep.failedCount, 0);
  assert.equal(sweep.ticksPerRun, 10);
  assert.equal(sweep.stepSize, 4);
  assert.equal(sweep.runs.length, 5);
  assert.deepEqual(
    sweep.runs.map((run) => run.seed),
    [100, 101, 102, 103, 104]
  );

  for (const run of sweep.runs) {
    const reference = referenceSweepRun(run.seed, args);
    assert.equal(run.ok, true, JSON.stringify(run.error));
    assert.equal(run.tick, 10, 'every run must end at ticksPerRun');
    assert.equal(run.stateHash, reference.stateHash, `stateHash parity for seed ${run.seed}`);

    assert.equal(run.metrics.tick, 10);
    assert.equal(run.metrics.entityCount, 2, 'setup entity + scheduled entity');
    // 3 (tick 0) - 2 (tick 3) + 7 (tick 6) + 3 x 5 (per-step at ticks 4, 8, 10)
    assert.equal(run.metrics.resourceTotals.credits, 23);
    assert.deepEqual(Object.keys(run.metrics.resourceTotals), ['credits']);
    assert.equal(run.metrics.journalLength, reference.metrics.journalLength);
    assert.equal(run.metrics.lastRandomValue, reference.metrics.lastRandomValue);
  }

  // The scheduled tick 3 and tick 6 batches fall inside stepSize=4 steps, so the
  // first two steps are each split into two `advance` commands (every kernel
  // command appends exactly one journal event):
  //   setup 3 + tick0 batch 2
  //   step 1 (0->4): advance 3, consume, advance 1, produce, draw-random  = 5
  //   step 2 (4->8): advance 2, produce, advance 2, produce, draw-random  = 5
  //   step 3 (8->10): advance 2, produce, draw-random                     = 3
  assert.equal(sweep.runs[0].metrics.journalLength, 18);

  // Seeds actually drive the RNG: distinct seeds give distinct worlds.
  const hashes = new Set(sweep.runs.map((run) => run.stateHash));
  assert.equal(hashes.size, 5, 'each seed must produce a distinct stateHash');
  const randomValues = sweep.runs.map((run) => run.metrics.lastRandomValue);
  assert.equal(new Set(randomValues).size, randomValues.length, 'lastRandomValue differs per seed');

  // Min / Median / Mean / Max aggregation.
  const aggregates = sweep.aggregates;
  const expectedRandom = expectedStats(randomValues);
  assert.deepEqual(aggregates.lastRandomValue, { count: 5, ...expectedRandom });
  for (const name of ['tick', 'entityCount', 'journalLength']) {
    assert.deepEqual(aggregates[name], {
      count: 5,
      min: sweep.runs[0].metrics[name],
      median: sweep.runs[0].metrics[name],
      mean: sweep.runs[0].metrics[name],
      max: sweep.runs[0].metrics[name],
    });
  }
  assert.deepEqual(aggregates.resourceTotals.credits, { count: 5, min: 23, median: 23, mean: 23, max: 23 });
  assert.ok(aggregates.lastRandomValue.min < aggregates.lastRandomValue.max);

  // reportDigest is the SHA-256 over the canonical summary (including per-seed
  // { seed, tick, stateHash, metrics }).
  assert.match(sweep.reportDigest, /^[0-9a-f]{64}$/);
  const canonicalSummary = {
    seeds: sweep.runs.map((run) => run.seed),
    ticksPerRun: sweep.ticksPerRun,
    stepSize: sweep.stepSize,
    seedCount: sweep.seedCount,
    succeededCount: sweep.succeededCount,
    failedCount: sweep.failedCount,
    aggregates: sweep.aggregates,
    runs: sweep.runs,
  };
  assert.equal(
    sweep.reportDigest,
    kernelModule.sha256Hex(kernelModule.canonicalJson(canonicalSummary))
  );
});

test('MCP-18 sim_balance_sweep: identical sweeps are bit-identical (reportDigest + per-seed stateHash)', async () => {
  const registry = makeRegistry();
  const args = sweepArgs({ scheduledCommands: SWEEP_SCHEDULED });

  const first = (await callTool(registry, 'sim_balance_sweep', args)).payload;
  const second = (await callTool(registry, 'sim_balance_sweep', JSON.parse(JSON.stringify(args)))).payload;

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(first.reportDigest, second.reportDigest);
  assert.deepEqual(
    second.runs.map((run) => run.stateHash),
    first.runs.map((run) => run.stateHash)
  );
  assert.deepEqual(second.aggregates, first.aggregates);

  // An explicit seed list and seedCount/startSeed describe the same sweep.
  const explicit = (
    await callTool(registry, 'sim_balance_sweep', sweepArgs({ seeds: [100, 101, 102, 103, 104] }))
  ).payload;
  assert.equal(explicit.seedCount, 5);
  assert.equal(explicit.reportDigest, first.reportDigest);

  // Changing the scenario changes the digest.
  const longer = (await callTool(registry, 'sim_balance_sweep', sweepArgs({ ticksPerRun: 11 }))).payload;
  assert.notEqual(longer.reportDigest, first.reportDigest);
  assert.notEqual(
    longer.runs[0].stateHash,
    first.runs[0].stateHash,
    'an extra tick must change the per-seed stateHash'
  );
});

test('MCP-18 sim_balance_sweep: aligned schedule equals one advance per step, defaults and caps are enforced', async () => {
  const registry = makeRegistry();

  // Default metrics, no commands at all: 3 seeds, stepSize 5, ticks 10.
  const aligned = (
    await callTool(
      registry,
      'sim_balance_sweep',
      sweepArgs({
        seeds: [7, 8, 9],
        stepSize: 5,
        ticksPerRun: 10,
        setupCommands: undefined,
        perStepCommands: undefined,
        scheduledCommands: undefined,
        metrics: undefined,
      })
    )
  ).payload;

  assert.equal(aligned.ok, true);
  assert.deepEqual(Object.keys(aligned.runs[0].metrics).sort(), [
    'entityCount',
    'journalLength',
    'resourceTotals',
    'tick',
  ]);
  for (const run of aligned.runs) {
    const kernel = kernelModule.createKernel({ seed: run.seed });
    kernel.apply([{ type: 'advance', payload: { ticks: 5 } }]);
    kernel.apply([{ type: 'advance', payload: { ticks: 5 } }]);
    assert.equal(run.stateHash, kernel.stateHash());
    assert.equal(run.tick, 10);
  }

  // Scheduled batches at tick 0 run before any advance.
  const atZero = (
    await callTool(
      registry,
      'sim_balance_sweep',
      sweepArgs({
        seeds: [1],
        ticksPerRun: 0,
        setupCommands: SWEEP_SETUP,
        scheduledCommands: [{ atTick: 0, commands: SWEEP_SCHEDULED[0].commands }],
        perStepCommands: [],
        metrics: undefined,
      })
    )
  ).payload;
  assert.equal(atZero.ok, true);
  assert.equal(atZero.runs[0].tick, 0);
  assert.equal(atZero.runs[0].metrics.entityCount, 2);
  assert.equal(atZero.runs[0].metrics.resourceTotals.credits, 3);

  // String seeds are valid.
  const stringSeeds = (
    await callTool(registry, 'sim_balance_sweep', sweepArgs({ seeds: ['alpha', 'beta'], ticksPerRun: 3 }))
  ).payload;
  assert.equal(stringSeeds.ok, true);
  assert.deepEqual(
    stringSeeds.runs.map((run) => run.seed),
    ['alpha', 'beta']
  );
  assert.notEqual(stringSeeds.runs[0].stateHash, stringSeeds.runs[1].stateHash);

  // Caps and argument validation.
  const overSeeds = await callTool(registry, 'sim_balance_sweep', sweepArgs({ seedCount: MAX_SWEEP_SEEDS + 1 }));
  assert.equal(overSeeds.isError, true);
  assert.equal(overSeeds.payload.code, 'INVALID_PARAMS');

  const overTicks = await callTool(registry, 'sim_balance_sweep', sweepArgs({ ticksPerRun: MAX_SWEEP_TICKS + 1 }));
  assert.equal(overTicks.isError, true);
  assert.equal(overTicks.payload.code, 'INVALID_PARAMS');

  const emptySeeds = await callTool(registry, 'sim_balance_sweep', sweepArgs({ seeds: [] }));
  assert.equal(emptySeeds.isError, true);
  assert.equal(emptySeeds.payload.code, 'INVALID_PARAMS');

  const badMetric = await callTool(registry, 'sim_balance_sweep', sweepArgs({ metrics: ['happiness'] }));
  assert.equal(badMetric.isError, true);
  assert.equal(badMetric.payload.code, 'INVALID_PARAMS');

  const maxSeeds = await callTool(registry, 'sim_balance_sweep', sweepArgs({ seedCount: MAX_SWEEP_SEEDS, ticksPerRun: 2 }));
  assert.equal(maxSeeds.payload.seedCount, MAX_SWEEP_SEEDS);

  // A rejected kernel command marks only that seed as failed and reports the kernel error code.
  const failing = (
    await callTool(
      registry,
      'sim_balance_sweep',
      sweepArgs({
        seeds: [100, 101],
        setupCommands: [...SWEEP_SETUP, { type: 'consume', payload: { id: 'e1', resource: 'credits', amount: 1 } }],
        metrics: undefined,
      })
    )
  ).payload;
  assert.equal(failing.ok, false);
  assert.equal(failing.succeededCount, 0);
  assert.equal(failing.failedCount, 2);
  assert.ok(failing.runs.every((run) => run.ok === false && run.error.code === 'insufficient-stock'));
  assert.match(failing.reportDigest, /^[0-9a-f]{64}$/);
});

test('MCP-18 sim_balance_sweep: perStepCommands run after every step including a partial final step', async () => {
  const registry = makeRegistry();
  const res = await callTool(registry, 'sim_balance_sweep', {
    seeds: [42],
    ticksPerRun: 7,
    stepSize: 3,
    setupCommands: SWEEP_SETUP,
    perStepCommands: [{ type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 2 } }],
  });

  const run = res.payload.runs[0];
  assert.equal(res.payload.ok, true);
  assert.equal(run.tick, 7);
  // Steps end at ticks 3, 6 and 7 -> three per-step applications.
  assert.equal(run.metrics.resourceTotals.credits, 6);
  assert.equal(run.metrics.tick, 7);
});
