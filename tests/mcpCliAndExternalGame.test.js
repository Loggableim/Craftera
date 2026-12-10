'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const pkg = require('../package.json');
const { MessageReader, encodeMessage } = require('../mcp/protocol.js');
const {
  MANIFEST_FILENAME,
  MANIFEST_SCHEMA_VERSION,
  createExternalGameManifest,
  validateExternalGameManifest,
  writeExternalGameManifest,
  readExternalGameManifest,
  verifyCrafteraEngineRoot,
  resolveCrafteraEngineDetailed,
  resolveCrafteraEngine,
  resolveExternalGamePaths,
  loadCrafteraSdk,
} = require('../mcp/externalGame.js');

const ENGINE_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.resolve(ENGINE_ROOT, 'bin', 'craftera-mcp.js');
const SETUP_DOC_PATH = path.resolve(ENGINE_ROOT, 'docs', 'MCP_SETUP.md');

function runCliSubprocess(args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd: options.cwd || ENGINE_ROOT,
      env: options.env || process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (exitCode, signal) => {
      resolve({ exitCode, signal, stdout, stderr });
    });

    child.stdin.end();
  });
}

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const cleanup = () => {
    fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    const result = fn(dir);
    if (result && typeof result.then === 'function') {
      return result.finally(cleanup);
    }
    cleanup();
    return result;
  } catch (err) {
    cleanup();
    throw err;
  }
}

test('MCP-10 CLI: --help and --version exit 0 with structured output', async () => {
  const helpRes = await runCliSubprocess(['--help']);
  assert.equal(helpRes.exitCode, 0, `expected exit 0; stderr=${helpRes.stderr}`);
  assert.match(helpRes.stdout, /--check/);
  assert.match(helpRes.stdout, /--print-config/);
  assert.match(helpRes.stdout, /--workspace/);
  assert.match(helpRes.stdout, /--version/);

  const versionRes = await runCliSubprocess(['--version']);
  assert.equal(versionRes.exitCode, 0, `expected exit 0; stderr=${versionRes.stderr}`);
  const versionData = JSON.parse(versionRes.stdout);
  assert.equal(versionData.name, 'craftera-mcp');
  assert.equal(versionData.version, pkg.version);
  assert.equal(versionData.engine, pkg.name);
  assert.equal(versionData.cliPath, CLI_PATH);
  assert.equal(versionData.engineRoot, ENGINE_ROOT);
  assert.ok(Array.isArray(versionData.protocolVersions));
  assert.ok(versionData.protocolVersions.includes('2025-03-26'));

  const shortVersionRes = await runCliSubprocess(['-v']);
  assert.equal(shortVersionRes.exitCode, 0);
  assert.equal(JSON.parse(shortVersionRes.stdout).version, pkg.version);
});

test('MCP-10 CLI: --check runs self-diagnostic and prints valid JSON + exits 0', async () => {
  const res = await runCliSubprocess(['--check']);
  assert.equal(res.exitCode, 0, `expected exit 0; stderr=${res.stderr}`);
  assert.equal(res.stderr, '');

  const report = JSON.parse(res.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.server.name, 'craftera-mcp');
  assert.equal(report.server.version, pkg.version);
  assert.equal(report.runtime.engineRoot, ENGINE_ROOT);
  assert.equal(report.runtime.cliPath, CLI_PATH);

  assert.ok(report.counts.tools >= 20, `expected >= 20 tools, got ${report.counts.tools}`);
  assert.ok(report.counts.resources >= 5, `expected >= 5 resources, got ${report.counts.resources}`);
  assert.ok(report.counts.prompts >= 4, `expected >= 4 prompts, got ${report.counts.prompts}`);

  assert.equal(report.checks.serverCreated, true);
  assert.equal(report.checks.initializeOk, true);
  assert.equal(report.checks.hasTools, true);
  assert.equal(report.checks.hasResources, true);
  assert.equal(report.checks.hasPrompts, true);

  assert.equal(typeof report.godot.found, 'boolean');
  assert.ok(report.godot.binaryPath === null || typeof report.godot.binaryPath === 'string');
  assert.ok(report.godot.version === null || typeof report.godot.version === 'string');
});

test('MCP-10 CLI: --print-config outputs exact local CLI path for opencode, claude, cursor, and --workspace', async () => {
  const opencodeRes = await runCliSubprocess(['--print-config', 'opencode']);
  assert.equal(opencodeRes.exitCode, 0, `stderr=${opencodeRes.stderr}`);
  const opencodeCfg = JSON.parse(opencodeRes.stdout);
  assert.equal(opencodeCfg.mcp.craftera.type, 'local');
  assert.equal(opencodeCfg.mcp.craftera.enabled, true);
  assert.deepEqual(opencodeCfg.mcp.craftera.command, ['node', CLI_PATH]);

  const claudeRes = await runCliSubprocess(['--print-config', 'claude']);
  assert.equal(claudeRes.exitCode, 0, `stderr=${claudeRes.stderr}`);
  const claudeCfg = JSON.parse(claudeRes.stdout);
  assert.equal(claudeCfg.mcpServers.craftera.command, 'node');
  assert.deepEqual(claudeCfg.mcpServers.craftera.args, [CLI_PATH]);

  const cursorRes = await runCliSubprocess(['--print-config', 'cursor']);
  assert.equal(cursorRes.exitCode, 0, `stderr=${cursorRes.stderr}`);
  const cursorCfg = JSON.parse(cursorRes.stdout);
  assert.equal(cursorCfg.mcpServers.craftera.command, 'node');
  assert.deepEqual(cursorCfg.mcpServers.craftera.args, [CLI_PATH]);

  await withTempDir('craftera-cli-ws-', async (wsDir) => {
    const withWsRes = await runCliSubprocess(['--print-config', 'opencode', '--workspace', wsDir]);
    assert.equal(withWsRes.exitCode, 0);
    const withWsCfg = JSON.parse(withWsRes.stdout);
    assert.deepEqual(withWsCfg.mcp.craftera.command, [
      'node',
      CLI_PATH,
      '--workspace',
      path.resolve(wsDir),
    ]);
  });

  const invalidClientRes = await runCliSubprocess(['--print-config', 'unknown-client']);
  assert.equal(invalidClientRes.exitCode, 1);
  assert.match(invalidClientRes.stderr, /Unsupported --print-config client/i);
});

test('MCP-10 CLI stdio server: initialize -> tools/list (>=20) -> resources/list (>=5) -> prompts/list (>=4) -> clean EOF exit', async () => {
  const child = spawn(process.execPath, [CLI_PATH], {
    cwd: ENGINE_ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let stderr = '';
  const reader = new MessageReader(
    (msg) => responses.push(msg),
    (err) => {
      throw err;
    }
  );
  child.stdout.on('data', (chunk) => reader.push(chunk));
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const waitForCount = (count, timeoutMs = 8000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (responses.length >= count) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for ${count} MCP responses (got ${responses.length}); stderr=${stderr}`
            )
          );
        }
      }, 15);
    });

  child.stdin.write(
    encodeMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', clientInfo: { name: 'mcp10-test', version: '1.0' } },
    })
  );
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 3, method: 'resources/list' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 4, method: 'prompts/list' }));
  child.stdin.write(
    encodeMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'craftera_server_info', arguments: {} },
    })
  );

  await waitForCount(5);
  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on('close', resolve));

  assert.equal(exitCode, 0, `expected clean exit 0 on EOF; stderr=${stderr}`);
  assert.equal(stderr, '', `expected empty stderr during stdio session; stderr=${stderr}`);

  const byId = new Map(responses.map((msg) => [msg.id, msg]));
  assert.equal(byId.get(1).result.protocolVersion, '2025-03-26');
  assert.equal(byId.get(1).result.serverInfo.name, 'craftera-mcp');

  const tools = byId.get(2).result.tools;
  assert.ok(Array.isArray(tools));
  assert.ok(tools.length >= 20, `expected >= 20 default tools, got ${tools.length}`);
  const toolNames = new Set(tools.map((t) => t.name));
  for (const requiredTool of [
    'craftera_server_info',
    'project_init',
    'command_apply',
    'godot_detect',
    'godot_validate',
    'sim_session_create',
    'sim_bundle_quickjs',
  ]) {
    assert.ok(toolNames.has(requiredTool), `missing expected default tool "${requiredTool}"`);
  }

  const resources = byId.get(3).result.resources;
  assert.ok(Array.isArray(resources));
  assert.ok(resources.length >= 5, `expected >= 5 resources, got ${resources.length}`);

  const prompts = byId.get(4).result.prompts;
  assert.ok(Array.isArray(prompts));
  assert.ok(prompts.length >= 4, `expected >= 4 prompts, got ${prompts.length}`);

  const infoPayload = JSON.parse(byId.get(5).result.content[0].text);
  assert.equal(infoPayload.ok, true);
  assert.equal(infoPayload.counts.tools, tools.length);
  assert.equal(infoPayload.counts.resources, resources.length);
  assert.equal(infoPayload.counts.prompts, prompts.length);
});

test('MCP-10 CLI stdio server: --workspace restricts allowed project root cleanly', async () => {
  await withTempDir('craftera-ws-allowed-', async (allowedDir) => {
    await withTempDir('craftera-ws-outside-', async (outsideDir) => {
      const child = spawn(process.execPath, [CLI_PATH, '--workspace', allowedDir], {
        cwd: ENGINE_ROOT,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const responses = [];
      let stderr = '';
      const reader = new MessageReader(
        (msg) => responses.push(msg),
        (err) => {
          throw err;
        }
      );
      child.stdout.on('data', (chunk) => reader.push(chunk));
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });

      const waitForCount = (count, timeoutMs = 8000) =>
        new Promise((resolve, reject) => {
          const start = Date.now();
          const timer = setInterval(() => {
            if (responses.length >= count) {
              clearInterval(timer);
              resolve();
            } else if (Date.now() - start > timeoutMs) {
              clearInterval(timer);
              reject(new Error(`Timeout waiting for ${count} responses; stderr=${stderr}`));
            }
          }, 15);
        });

      const insideProjectDir = path.join(allowedDir, 'my-game');
      child.stdin.write(
        encodeMessage({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'project_init',
            arguments: { projectDir: insideProjectDir, name: 'Inside Game' },
          },
        })
      );
      child.stdin.write(
        encodeMessage({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'project_init',
            arguments: { projectDir: outsideDir, name: 'Outside Game' },
          },
        })
      );

      await waitForCount(2);
      child.stdin.end();
      const exitCode = await new Promise((resolve) => child.on('close', resolve));

      assert.equal(exitCode, 0, `stderr=${stderr}`);
      const byId = new Map(responses.map((msg) => [msg.id, msg]));

      const okRes = byId.get(1).result;
      assert.equal(okRes.isError, undefined);
      assert.equal(JSON.parse(okRes.content[0].text).ok, true);
      assert.ok(fs.existsSync(path.join(insideProjectDir, 'game.project.json')));

      const deniedRes = byId.get(2).result;
      assert.equal(deniedRes.isError, true);
      assert.equal(JSON.parse(deniedRes.content[0].text).code, 'PATH_NOT_ALLOWED');
    });
  });
});

test('MCP-10 externalGame: manifest contract, 4-tier engine resolution, and zero-copy SDK kernel session', async () => {
  // 1. Validation edge cases
  const invalidCases = [
    null,
    {},
    { schemaVersion: 99, id: 'valid-id', name: 'Valid Name' },
    { schemaVersion: MANIFEST_SCHEMA_VERSION, id: 'Bad ID!', name: 'Valid Name' },
    { schemaVersion: MANIFEST_SCHEMA_VERSION, id: 'valid-id', name: '   ' },
    { schemaVersion: MANIFEST_SCHEMA_VERSION, id: 'valid-id', name: 'Valid', enginePath: '' },
  ];
  for (const invalid of invalidCases) {
    const check = validateExternalGameManifest(invalid);
    assert.equal(check.valid, false);
    assert.ok(check.errors.length > 0);
  }

  // 2. Write, read, resolve, and run deterministic kernel session in a fresh external temp dir
  await withTempDir('craftera-ext-game-', async (tempGameDir) => {
    const prevEnv = process.env.CRAFTERA_ENGINE_DIR;
    delete process.env.CRAFTERA_ENGINE_DIR;

    try {
      const relativeToEngine = path.relative(tempGameDir, ENGINE_ROOT);
      const manifest = createExternalGameManifest({
        id: 'codename-black',
        name: 'Project Black',
        enginePath: relativeToEngine,
        projectDir: '.',
        godotDir: 'godot',
        rulesDir: 'rules',
        contentDir: 'content',
        entry: 'rules/godotEntry.js',
      });

      const validation = validateExternalGameManifest(manifest);
      assert.equal(validation.valid, true);
      assert.deepEqual(validation.errors, []);

      const writtenPath = writeExternalGameManifest(tempGameDir, manifest);
      assert.equal(writtenPath, path.join(tempGameDir, MANIFEST_FILENAME));
      assert.ok(fs.existsSync(writtenPath));

      const readBack = readExternalGameManifest(tempGameDir);
      assert.deepEqual(readBack, manifest);

      const gamePaths = resolveExternalGamePaths(tempGameDir, readBack);
      assert.equal(gamePaths.godotDir, path.join(tempGameDir, 'godot'));
      assert.equal(gamePaths.rulesDir, path.join(tempGameDir, 'rules'));
      assert.equal(gamePaths.contentDir, path.join(tempGameDir, 'content'));
      assert.equal(gamePaths.entry, 'rules/godotEntry.js');

      // Tier 2: manifest.enginePath resolves to ENGINE_ROOT
      const manifestResolution = resolveCrafteraEngineDetailed(tempGameDir);
      assert.equal(manifestResolution.engineRoot, ENGINE_ROOT);
      assert.equal(manifestResolution.source, 'manifest');
      assert.equal(resolveCrafteraEngine(tempGameDir), ENGINE_ROOT);

      // Verify required files check
      const rootVerify = verifyCrafteraEngineRoot(ENGINE_ROOT);
      assert.equal(rootVerify.valid, true);
      assert.deepEqual(rootVerify.missing, []);

      // Tier 1: CRAFTERA_ENGINE_DIR overrides manifest
      process.env.CRAFTERA_ENGINE_DIR = ENGINE_ROOT;
      const envResolution = resolveCrafteraEngineDetailed(tempGameDir);
      assert.equal(envResolution.engineRoot, ENGINE_ROOT);
      assert.equal(envResolution.source, 'env');

      // Invalid CRAFTERA_ENGINE_DIR fails loudly
      process.env.CRAFTERA_ENGINE_DIR = tempGameDir;
      assert.throws(() => resolveCrafteraEngine(tempGameDir), (err) => err.code === 'INVALID_ENGINE_DIR');
      delete process.env.CRAFTERA_ENGINE_DIR;

      // Tier 4: module fallback when manifest has no enginePath and no ../Craftera sibling
      const moduleFallback = resolveCrafteraEngineDetailed(tempGameDir, null);
      assert.equal(moduleFallback.engineRoot, ENGINE_ROOT);
      assert.equal(moduleFallback.source, 'module');

      // Load full Craftera SDK directly from resolved engine (zero copied engine files)
      const sdk = loadCrafteraSdk(tempGameDir);
      assert.equal(sdk.engineRoot, ENGINE_ROOT);
      assert.deepEqual(sdk.manifest, manifest);
      assert.equal(typeof sdk.kernel.createKernel, 'function');
      assert.equal(typeof sdk.kernel.replay, 'function');
      assert.equal(typeof sdk.hostContract.createKernelHost, 'function');
      assert.equal(typeof sdk.bundleKernel.bundleKernel, 'function');
      assert.equal(typeof sdk.projectApi.createProject, 'function');
      assert.equal(typeof sdk.projectApi.executeJsonCommand, 'function');
      assert.equal(typeof sdk.godotTools.detectGodotBinary, 'function');

      // Run a real deterministic simulation kernel session through the SDK
      const batches = [
        [
          { type: 'define-resource', payload: { name: 'ore', unit: 'kg' } },
          { type: 'create-entity', payload: { components: { kind: 'outpost', name: 'Alpha' } } },
        ],
        [
          { type: 'open-inventory', payload: { id: 'e1' } },
          { type: 'produce', payload: { id: 'e1', resource: 'ore', amount: 25 } },
          { type: 'advance', payload: { ticks: 3 } },
        ],
      ];

      const session = sdk.kernel.createKernel({ seed: 2026 });
      for (const batch of batches) {
        session.apply(batch);
      }
      const expectedHash = session.stateHash();
      assert.equal(session.tick, 3);
      assert.match(expectedHash, /^[0-9a-f]{64}$/);
      assert.equal(session.exportState().inventories.e1.ore, 25);

      // Replay through SDK kernel must yield bit-identical stateHash
      const replayed = sdk.kernel.replay(2026, batches);
      assert.equal(replayed.tick, 3);
      assert.equal(replayed.stateHash(), expectedHash);

      // Godot-parity hostContract session through SDK must also match bit-for-bit
      const host = sdk.hostContract.createKernelHost(sdk.kernel);
      host.create(JSON.stringify({ seed: 2026 }));
      for (const batch of batches) {
        host.apply(JSON.stringify(batch));
      }
      assert.equal(host.tick(), 3);
      assert.equal(host.stateHash(), expectedHash);

      // Zero copied engine files in temp external game directory (only craftera.json)
      assert.deepEqual(fs.readdirSync(tempGameDir), [MANIFEST_FILENAME]);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.CRAFTERA_ENGINE_DIR;
      } else {
        process.env.CRAFTERA_ENGINE_DIR = prevEnv;
      }
    }
  });

  // 3. Tier 3: sibling ../Craftera resolution
  await withTempDir('craftera-sibling-root-', (parentDir) => {
    const prevEnv = process.env.CRAFTERA_ENGINE_DIR;
    delete process.env.CRAFTERA_ENGINE_DIR;

    try {
      const siblingGameDir = path.join(parentDir, 'my-external-game');
      const siblingEngineDir = path.join(parentDir, 'Craftera');
      fs.mkdirSync(siblingGameDir, { recursive: true });
      fs.mkdirSync(path.join(siblingEngineDir, 'simulation', 'kernel'), { recursive: true });
      fs.mkdirSync(path.join(siblingEngineDir, 'mcp'), { recursive: true });
      fs.writeFileSync(path.join(siblingEngineDir, 'simulation', 'kernel', 'index.js'), "'use strict';\n", 'utf8');
      fs.writeFileSync(path.join(siblingEngineDir, 'mcp', 'server.js'), "'use strict';\n", 'utf8');

      const resolved = resolveCrafteraEngineDetailed(siblingGameDir, null);
      assert.equal(resolved.source, 'sibling');
      assert.equal(resolved.engineRoot, siblingEngineDir);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.CRAFTERA_ENGINE_DIR;
      } else {
        process.env.CRAFTERA_ENGINE_DIR = prevEnv;
      }
    }
  });
});

test('MCP-10 docs: docs/MCP_SETUP.md covers OpenCode, Claude Desktop, Cursor, CLI flags, and craftera.json', () => {
  assert.ok(fs.existsSync(SETUP_DOC_PATH), 'docs/MCP_SETUP.md should exist');
  const content = fs.readFileSync(SETUP_DOC_PATH, 'utf8');
  assert.match(content, /OpenCode/);
  assert.match(content, /Claude Desktop/);
  assert.match(content, /Cursor/);
  assert.match(content, /--check/);
  assert.match(content, /--print-config/);
  assert.match(content, /--workspace/);
  assert.match(content, /craftera\.json/);
  assert.match(content, /loadCrafteraSdk/);
});
