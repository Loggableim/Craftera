#!/usr/bin/env node
'use strict';

/**
 * Craftera Universal MCP CLI Entrypoint (MCP-10).
 *
 * Launches Craftera's zero-dependency stdio JSON-RPC 2.0 MCP server by default,
 * and provides setup/diagnostic helpers for OpenCode, Claude Desktop, Cursor,
 * and generic stdio MCP clients.
 *
 * Pure Node.js >= 18 CommonJS, zero external dependencies.
 */

const path = require('node:path');
const pkg = require('../package.json');
const {
  SUPPORTED_PROTOCOL_VERSIONS,
  DEFAULT_PROTOCOL_VERSION,
} = require('../mcp/protocol.js');

const CLI_PATH = path.resolve(__filename);
const ENGINE_ROOT = path.resolve(__dirname, '..');

function loadMcpServerModule() {
  return require('../mcp/server.js');
}
const SUPPORTED_CLIENTS = Object.freeze(['opencode', 'claude', 'cursor', 'generic']);
const CLIENT_ALIASES = Object.freeze({
  opencode: 'opencode',
  claude: 'claude',
  'claude-desktop': 'claude',
  cursor: 'cursor',
  generic: 'generic',
});

function createCliError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function normalizeClientName(rawClient) {
  if (rawClient === undefined || rawClient === null || rawClient === '') {
    return 'generic';
  }
  const key = String(rawClient).trim().toLowerCase();
  if (Object.hasOwn(CLIENT_ALIASES, key)) {
    return CLIENT_ALIASES[key];
  }
  throw createCliError(
    `Unsupported --print-config client "${rawClient}". Expected one of: ${SUPPORTED_CLIENTS.join(', ')}.`,
    'INVALID_CLIENT'
  );
}

/**
 * Parses CLI arguments for `craftera-mcp`.
 *
 * @param {string[]} argv
 * @returns {{ mode: 'serve'|'help'|'version'|'check'|'print-config', client: string|null, workspaces: string[] }}
 */
function parseCliArgs(argv = []) {
  const args = Array.isArray(argv) ? argv : [];
  let mode = 'serve';
  let client = null;
  const workspaces = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      mode = 'help';
      continue;
    }

    if (arg === '--version' || arg === '-v') {
      if (mode === 'serve') {
        mode = 'version';
      }
      continue;
    }

    if (arg === '--check') {
      if (mode === 'serve') {
        mode = 'check';
      }
      continue;
    }

    if (arg === '--print-config') {
      mode = 'print-config';
      const next = i + 1 < args.length ? args[i + 1] : null;
      if (next !== null && !next.startsWith('-')) {
        client = normalizeClientName(next);
        i += 1;
      } else {
        client = 'generic';
      }
      continue;
    }

    if (arg.startsWith('--print-config=')) {
      mode = 'print-config';
      const value = arg.slice('--print-config='.length);
      client = normalizeClientName(value);
      continue;
    }

    if (arg === '--workspace' || arg === '-w') {
      const next = i + 1 < args.length ? args[i + 1] : null;
      if (!next || next.startsWith('-')) {
        throw createCliError('--workspace requires a directory path argument.', 'INVALID_WORKSPACE');
      }
      workspaces.push(path.resolve(next));
      i += 1;
      continue;
    }

    if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length).trim();
      if (!value) {
        throw createCliError('--workspace requires a non-empty directory path.', 'INVALID_WORKSPACE');
      }
      workspaces.push(path.resolve(value));
      continue;
    }

    throw createCliError(
      `Unknown argument: "${arg}". Run with --help for usage.`,
      'UNKNOWN_ARG'
    );
  }

  return {
    mode,
    client,
    workspaces,
  };
}

function resolveEffectiveWorkspaces(cliWorkspaces = []) {
  if (Array.isArray(cliWorkspaces) && cliWorkspaces.length > 0) {
    return cliWorkspaces.map((dir) => path.resolve(dir));
  }
  const envWorkspace = process.env.CRAFTERA_WORKSPACE;
  if (typeof envWorkspace === 'string' && envWorkspace.trim()) {
    return [path.resolve(envWorkspace.trim())];
  }
  return [];
}

function buildServerOptions(cli = {}) {
  const workspaces = resolveEffectiveWorkspaces(cli.workspaces);
  if (workspaces.length === 0) {
    return {};
  }
  return {
    allowedRoots: workspaces,
    baseDir: workspaces[0],
    workspace: workspaces[0],
  };
}

function formatUsage() {
  return [
    'Craftera Universal MCP Server CLI',
    '',
    'Usage:',
    '  craftera-mcp [options]',
    '  node bin/craftera-mcp.js [options]',
    '',
    'Default (no mode flags):',
    '  Starts the Craftera stdio MCP server (JSON-RPC 2.0 over stdin/stdout).',
    '',
    'Options:',
    '  -h, --help                         Show this usage message and exit 0',
    '  -v, --version                      Print server version JSON and exit 0',
    '  --check                            Run self-diagnostic (server, counts, Godot) as JSON and exit 0',
    '  --print-config [client]            Print ready-to-paste MCP client JSON config',
    '                                     Clients: opencode | claude | cursor | generic (default: generic)',
    '  -w, --workspace <dir>              Restrict/prefer project workspace root directory (repeatable)',
    '',
    'Environment:',
    '  GODOT_BIN                          Override path to Godot 4 binary',
    '  CRAFTERA_WORKSPACE                 Default workspace root when --workspace is omitted',
    '  CRAFTERA_ENGINE_DIR                Override Craftera engine path for external games',
    '',
    'Examples:',
    '  node bin/craftera-mcp.js --check',
    '  node bin/craftera-mcp.js --print-config opencode',
    '  node bin/craftera-mcp.js --print-config claude --workspace /path/to/my-game',
    '  node bin/craftera-mcp.js --workspace /path/to/my-game',
    '',
  ].join('\n');
}

function getVersionInfo() {
  return {
    name: 'craftera-mcp',
    version: pkg.version || '0.1.0',
    engine: pkg.name || 'craftera',
    node: process.version,
    platform: process.platform,
    protocolVersions: Array.from(SUPPORTED_PROTOCOL_VERSIONS),
    engineRoot: ENGINE_ROOT,
    cliPath: CLI_PATH,
  };
}

/**
 * Generates a ready-to-paste MCP client configuration snippet pointing to the
 * exact local `bin/craftera-mcp.js` absolute path.
 *
 * @param {'opencode'|'claude'|'cursor'|'generic'} client
 * @param {object} [options]
 * @param {string} [options.cliPath]
 * @param {string[]} [options.workspaces]
 */
function buildClientConfig(client = 'generic', options = {}) {
  const normalized = normalizeClientName(client);
  const cliPath = options.cliPath ? path.resolve(options.cliPath) : CLI_PATH;
  const workspaces = Array.isArray(options.workspaces)
    ? options.workspaces.map((dir) => path.resolve(dir))
    : [];

  const cliArgs = [cliPath];
  for (const dir of workspaces) {
    cliArgs.push('--workspace', dir);
  }

  if (normalized === 'opencode') {
    return {
      $schema: 'https://opencode.ai/config.json',
      mcp: {
        craftera: {
          type: 'local',
          command: ['node', ...cliArgs],
          enabled: true,
        },
      },
    };
  }

  // Claude Desktop, Cursor, and generic stdio MCP clients all use `mcpServers`.
  return {
    mcpServers: {
      craftera: {
        command: 'node',
        args: cliArgs,
      },
    },
  };
}

/**
 * Runs a fast self-diagnostic covering MCP server initialization, capability
 * counts (tools, resources, prompts), and local Godot 4 detection.
 *
 * @param {object} [options]
 */
async function runSelfCheck(options = {}) {
  const { createMcpServer } = loadMcpServerModule();
  const serverOptions = buildServerOptions(options);
  const server = createMcpServer(serverOptions);

  const initResponse = await server.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      clientInfo: { name: 'craftera-mcp-check', version: pkg.version || '0.1.0' },
    },
  });

  const initializeOk = Boolean(
    initResponse &&
      initResponse.result &&
      initResponse.result.serverInfo &&
      initResponse.result.serverInfo.name === server.serverInfo.name
  );

  const counts = server.registry.counts();
  const tools = server.registry.listTools().map((item) => item.name);
  const resources = server.registry.listResources().map((item) => item.uri);
  const prompts = server.registry.listPrompts().map((item) => item.name);

  let godot = { found: false, binaryPath: null, version: null };
  if (server.registry.hasTool('godot_detect')) {
    try {
      const detectResult = await server.registry.callTool('godot_detect', {});
      const firstText =
        detectResult &&
        Array.isArray(detectResult.content) &&
        detectResult.content[0] &&
        typeof detectResult.content[0].text === 'string'
          ? detectResult.content[0].text
          : null;
      if (firstText) {
        const parsed = JSON.parse(firstText);
        godot = {
          found: Boolean(parsed.found),
          binaryPath: parsed.binaryPath || null,
          version: parsed.version || null,
        };
      }
    } catch {
      godot = { found: false, binaryPath: null, version: null };
    }
  }

  const checks = {
    serverCreated: true,
    initializeOk,
    hasTools: counts.tools > 0,
    hasResources: counts.resources > 0,
    hasPrompts: counts.prompts > 0,
    godotDetected: godot.found,
  };

  return {
    ok: checks.serverCreated && checks.initializeOk && checks.hasTools,
    server: {
      name: server.serverInfo.name,
      version: server.serverInfo.version,
      protocolVersion: server.getProtocolVersion(),
      supportedProtocolVersions: Array.from(SUPPORTED_PROTOCOL_VERSIONS),
    },
    runtime: {
      node: process.version,
      platform: process.platform,
      engineRoot: ENGINE_ROOT,
      cliPath: CLI_PATH,
      workspaces: serverOptions.allowedRoots || [],
    },
    counts,
    tools,
    resources,
    prompts,
    godot,
    checks,
  };
}

function startStdioServer(cli = {}, io = {}) {
  const { createMcpServer } = loadMcpServerModule();
  const input = io.input || process.stdin;
  const output = io.output || process.stdout;
  const serverOptions = buildServerOptions(cli);
  const server = createMcpServer(serverOptions);
  const stdio = server.attachStdio(input, output);

  output.on('error', (err) => {
    if (err && err.code === 'EPIPE') {
      process.exit(0);
    }
  });

  input.once('end', () => {
    stdio.whenIdle().catch(() => {});
  });

  if (typeof input.resume === 'function') {
    input.resume();
  }

  return { server, stdio, serverOptions };
}

async function runCli(argv = process.argv.slice(2)) {
  let cli;
  try {
    cli = parseCliArgs(argv);
  } catch (err) {
    process.stderr.write(`Error: ${err && err.message ? err.message : String(err)}\n`);
    process.exitCode = 1;
    return 1;
  }

  if (cli.mode === 'help') {
    process.stdout.write(formatUsage());
    return 0;
  }

  if (cli.mode === 'version') {
    process.stdout.write(`${JSON.stringify(getVersionInfo(), null, 2)}\n`);
    return 0;
  }

  if (cli.mode === 'print-config') {
    const config = buildClientConfig(cli.client || 'generic', {
      cliPath: CLI_PATH,
      workspaces: cli.workspaces,
    });
    process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
    return 0;
  }

  if (cli.mode === 'check') {
    try {
      const report = await runSelfCheck(cli);
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      const code = report.ok ? 0 : 1;
      process.exitCode = code;
      return code;
    } catch (err) {
      const errorReport = {
        ok: false,
        error: err && err.message ? err.message : String(err),
      };
      process.stdout.write(`${JSON.stringify(errorReport, null, 2)}\n`);
      process.exitCode = 1;
      return 1;
    }
  }

  startStdioServer(cli);
  return 0;
}

if (require.main === module) {
  runCli(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`Fatal error: ${err && err.message ? err.message : String(err)}\n`);
    process.exit(1);
  });
}

module.exports = {
  CLI_PATH,
  ENGINE_ROOT,
  SUPPORTED_CLIENTS,
  parseCliArgs,
  buildServerOptions,
  buildClientConfig,
  formatUsage,
  getVersionInfo,
  runSelfCheck,
  startStdioServer,
  runCli,
};
