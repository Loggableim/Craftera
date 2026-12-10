'use strict';

/**
 * MCP-14: Migrations-Audit & Core Engine Boundary Guard for extracting
 * `games/the-last-100` into `Loggableim/the-last-100`.
 *
 * Verifies:
 *  1. `docs/THE_LAST_100_EXTRACTION_PLAN.md` exists and documents all required
 *     inventory sections, coupling points, reverse dependencies, size metrics,
 *     and MCP-15 / MCP-16 execution plans.
 *  2. Core engine, simulation kernel, MCP server, and generic platform/runtime
 *     directories have ZERO runtime `require()` / `import` or path references
 *     into `games/the-last-100/`.
 *  3. `simulation/harness/` has ZERO `require()` imports into `games/the-last-100/`
 *     and no undocumented path references beyond the audited `liveReport.js` default.
 *  4. `platform/entitlements/` and `platform/records/` only import Node built-ins
 *     and remain game-agnostic Craftera platform modules.
 *  5. Every `theLast100*.test.js` file in `tests/` and every Last 100 script in
 *     `scripts/` present in the checkout is explicitly inventoried in the plan.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PLAN_PATH = path.join(ROOT, 'docs', 'THE_LAST_100_EXTRACTION_PLAN.md');

const JS_EXT_RE = /\.(?:js|cjs|mjs)$/i;
const REQUIRE_OR_IMPORT_RE = /(?:require\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:import\s+[^'"]*?\s+from|import)\s+['"]([^'"]+)['"])/g;
const PATH_CALL_LAST100_RE = /path\.(?:join|resolve)\s*\([^)]*the-last-100/i;
const LAST100_SPECIFIER_RE = /(?:games[\\/])?the-last-100/i;

function walkJsFiles(relDir) {
  const absDir = path.join(ROOT, relDir);
  if (!fs.existsSync(absDir)) return [];
  const results = [];
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (JS_EXT_RE.test(entry.name)) {
        results.push(full);
      }
    }
  }
  visit(absDir);
  return results.sort();
}

function extractModuleSpecifiers(source) {
  const specifiers = [];
  for (const match of source.matchAll(REQUIRE_OR_IMPORT_RE)) {
    const spec = match[1] || match[2];
    if (spec) specifiers.push(spec);
  }
  return specifiers;
}

test('MCP-14: extraction plan exists and covers all required audit sections and findings', () => {
  assert.equal(
    fs.existsSync(PLAN_PATH),
    true,
    'docs/THE_LAST_100_EXTRACTION_PLAN.md must exist',
  );

  const plan = fs.readFileSync(PLAN_PATH, 'utf8');
  assert.ok(plan.length > 5000, 'extraction plan should contain a thorough audited inventory');

  const requiredMarkers = [
    // Sections & scope
    'MCP-14',
    'MCP-15',
    'MCP-16',
    'Loggableim/the-last-100',
    'craftera.json',
    // Size & file-count measurements
    'games/the-last-100/',
    'MB',
    // All 10 scanned directories
    'engine/',
    'runtime/',
    'platform/',
    'ai/',
    'server/',
    'studio/',
    'client/',
    'simulation/',
    'mcp/',
    'content-tools/',
    // Documented coupling points & platform audit
    'simulation/harness/liveReport.js',
    'platform/entitlements/localEntitlements.js',
    'platform/records/localSurvivalRecords.js',
    // Borderline & split tests
    'tests/dualPackIsolation.test.js',
    'tests/packRegistry.test.js',
    'tests/demoOutpostPack.test.js',
    'tests/simulationHarness.test.js',
    'tests/theLast100LocalEntitlements.test.js',
    'tests/theLast100Records.test.js',
    // Non-obvious script & package.json script coupling
    'scripts/sim-difficulty-report.js',
    'sim:difficulty',
    'scripts/sim-accept.js',
    // Reference pack & external SDK contract
    'games/demo-outpost',
    'mcp/externalGame.js',
  ];

  for (const marker of requiredMarkers) {
    assert.ok(
      plan.includes(marker),
      `docs/THE_LAST_100_EXTRACTION_PLAN.md must document "${marker}"`,
    );
  }
});

test('MCP-14: core engine, simulation kernel, MCP, and generic layers have ZERO runtime imports into games/the-last-100', () => {
  const strictCleanDirs = [
    'engine',
    'simulation/kernel',
    'simulation/hosts',
    'simulation/package',
    'mcp',
    'runtime',
    'platform',
    'ai',
    'server',
    'studio',
    'client',
    'content-tools',
    'bin',
  ];

  const files = [];
  for (const relDir of strictCleanDirs) {
    files.push(...walkJsFiles(relDir));
  }
  const contractFile = path.join(ROOT, 'simulation', 'contract.js');
  if (fs.existsSync(contractFile)) files.push(contractFile);

  assert.ok(files.length >= 100, `expected >= 100 core/platform JS files, scanned ${files.length}`);

  const importViolations = [];
  const pathViolations = [];

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const source = fs.readFileSync(file, 'utf8');

    for (const spec of extractModuleSpecifiers(source)) {
      if (LAST100_SPECIFIER_RE.test(spec)) {
        importViolations.push(`${rel} -> ${spec}`);
      }
    }

    const lines = source.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (PATH_CALL_LAST100_RE.test(line)) {
        pathViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
  }

  assert.deepEqual(
    importViolations,
    [],
    `Core/engine/MCP/platform JS must have ZERO require/import into games/the-last-100: ${importViolations.join('; ')}`,
  );
  assert.deepEqual(
    pathViolations,
    [],
    `Core/engine/MCP/platform JS must have ZERO path.join/resolve into games/the-last-100: ${pathViolations.join('; ')}`,
  );
});

test('MCP-14: simulation/harness has ZERO require() imports into games/the-last-100 and no undocumented path refs', () => {
  const harnessFiles = walkJsFiles('simulation/harness');
  assert.ok(harnessFiles.length > 0, 'simulation/harness/ should contain JS files');

  const importViolations = [];
  const undocumentedPathRefs = [];
  const allowedAuditedFiles = new Set(['simulation/harness/liveReport.js']);

  for (const file of harnessFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const source = fs.readFileSync(file, 'utf8');

    for (const spec of extractModuleSpecifiers(source)) {
      if (LAST100_SPECIFIER_RE.test(spec)) {
        importViolations.push(`${rel} -> ${spec}`);
      }
    }

    if (!allowedAuditedFiles.has(rel) && /the-last-100/i.test(source)) {
      undocumentedPathRefs.push(rel);
    }
  }

  assert.deepEqual(
    importViolations,
    [],
    `simulation/harness must not require() games/the-last-100: ${importViolations.join('; ')}`,
  );
  assert.deepEqual(
    undocumentedPathRefs,
    [],
    `Unexpected the-last-100 reference in simulation/harness (outside audited liveReport.js): ${undocumentedPathRefs.join(', ')}`,
  );
});

test('MCP-14: platform/entitlements and platform/records are generic (Node built-in imports only)', () => {
  const modules = [
    {
      rel: 'platform/entitlements/localEntitlements.js',
      expectedExport: 'createLocalEntitlements',
    },
    {
      rel: 'platform/records/localSurvivalRecords.js',
      expectedExport: 'createLocalSurvivalRecords',
    },
  ];

  for (const mod of modules) {
    const full = path.join(ROOT, mod.rel);
    assert.equal(fs.existsSync(full), true, `${mod.rel} must exist`);

    const source = fs.readFileSync(full, 'utf8');
    const specifiers = extractModuleSpecifiers(source);
    assert.ok(specifiers.length > 0, `${mod.rel} should import Node built-ins`);
    for (const spec of specifiers) {
      assert.match(
        spec,
        /^node:/,
        `${mod.rel} must only import Node built-ins to remain generic (found "${spec}")`,
      );
    }

    const loaded = require(full);
    assert.equal(
      typeof loaded[mod.expectedExport],
      'function',
      `${mod.rel} must export ${mod.expectedExport}`,
    );
  }
});

test('MCP-14: every present theLast100 test and game script is explicitly inventoried in the extraction plan', () => {
  const plan = fs.readFileSync(PLAN_PATH, 'utf8');

  const testsDir = path.join(ROOT, 'tests');
  const last100Tests = fs.readdirSync(testsDir)
    .filter((name) => /^theLast100.*\.test\.js$/i.test(name))
    .sort();

  const missingTests = last100Tests.filter((name) => !plan.includes(`tests/${name}`));
  assert.deepEqual(
    missingTests,
    [],
    `Uninventoried Last 100 test files in docs/THE_LAST_100_EXTRACTION_PLAN.md: ${missingTests.join(', ')}`,
  );

  const scriptsDir = path.join(ROOT, 'scripts');
  const last100Scripts = fs.readdirSync(scriptsDir)
    .filter((name) => /last100/i.test(name) || name === 'sim-difficulty-report.js')
    .sort();

  const missingScripts = last100Scripts.filter((name) => !plan.includes(`scripts/${name}`));
  assert.deepEqual(
    missingScripts,
    [],
    `Uninventoried Last 100 scripts in docs/THE_LAST_100_EXTRACTION_PLAN.md: ${missingScripts.join(', ')}`,
  );
});
