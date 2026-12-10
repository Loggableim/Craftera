'use strict';

/**
 * Craftera Universal MCP Server (MCP-02).
 *
 * Exposes Craftera's game engine, Godot 4 verification/rendering tools,
 * deterministic simulation kernel, and game-dev playbooks to any MCP-compatible
 * LLM client over stdio (JSON-RPC 2.0).
 *
 * Run directly:
 *   node mcp/server.js
 */

const path = require('node:path');
const pkg = require('../package.json');
const {
  SUPPORTED_PROTOCOL_VERSIONS,
  DEFAULT_PROTOCOL_VERSION,
  ERROR_CODES,
  jsonResult,
  jsonError,
  encodeMessage,
  MessageReader,
} = require('./protocol.js');
const { McpRegistry } = require('./registry.js');
const { registerProjectTools, createProjectSessionStore } = require('./tools/projectTools.js');
const { registerGodotTools } = require('./tools/godotTools.js');
const { registerGodotEditTools } = require('./tools/godotEditTools.js');
const { registerAssetTools } = require('./tools/assetTools.js');
const { registerSimulationTools } = require('./tools/simulationTools.js');
const { registerExportTools } = require('./tools/exportTools.js');
const { registerPlaytestTools } = require('./tools/playtestTools.js');
const { registerTemplateTools } = require('./tools/templateTools.js');
const { registerStudioBridgeTools } = require('./studioBridge.js');
const { registerGuideResources } = require('./resources/guides.js');
const { registerPlaybookPrompts } = require('./prompts/playbooks.js');

const ENGINE_ROOT = path.resolve(__dirname, '..');

// Project tools that change project state, mapped to the Studio event they raise.
const MCP_PROJECT_EVENTS = Object.freeze({
  project_init: 'project.saved',
  command_apply: 'command.applied',
  command_batch: 'command.applied',
  command_undo: 'command.undone',
  command_redo: 'command.redone',
  project_save: 'project.saved',
});

function registerDefaultCapabilities(registry, options = {}) {
  // One session store shared by the MCP project tools and the Studio bridge,
  // so both sides operate on the same project state and undo history.
  const sessionStore =
    options.sessionStore || createProjectSessionStore({ maxHistory: options.maxHistory });

  registerProjectTools(registry, { ...(options.projectTools || options), sessionStore });
  registerGodotTools(registry, options.godotTools || options);
  registerGodotEditTools(registry, options.godotEditTools || options);
  registerAssetTools(registry, options.assetTools || options);
  registerSimulationTools(registry, options.simulationTools || options);
  registerExportTools(registry, options.exportTools || options);
  registerPlaytestTools(registry, options.playtestTools || options);
  registerTemplateTools(registry, options.templateTools || options);
  const { bridge } = registerStudioBridgeTools(registry, {
    sessionStore,
    allowedRoots: options.allowedRoots,
  });
  registry.studioBridge = bridge;
  registerGuideResources(registry, options.guideResources || options);
  registerPlaybookPrompts(registry, options.playbookPrompts || options);
}

function registerCoreTools(registry, serverInfo) {
  registry.registerTool({
    name: 'craftera_server_info',
    description:
      'Returns Craftera MCP server version, engine root path, supported protocol versions, and registered tool/resource/prompt counts.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: async () => ({
      ok: true,
      server: serverInfo,
      engineRoot: ENGINE_ROOT,
      nodeVersion: process.version,
      platform: process.platform,
      protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
      counts: registry.counts(),
    }),
  });
}

function createMcpServer(options = {}) {
  const serverInfo = {
    name: options.name || 'craftera-mcp',
    version: options.version || pkg.version || '0.1.0',
  };
  const instructions =
    options.instructions ||
    'Craftera MCP Engine: build, validate, visually inspect (Godot 4), and simulate deterministic games on external game repositories.';

  const registry = options.registry || new McpRegistry();
  if (options.registerCore !== false && !registry.hasTool('craftera_server_info')) {
    registerCoreTools(registry, serverInfo);
  }
  if (options.registerDefaults !== false && !options.registry) {
    registerDefaultCapabilities(registry, options);
  }

  let initialized = false;
  let negotiatedProtocol = DEFAULT_PROTOCOL_VERSION;

  async function handleMessage(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) {
      return jsonError(null, ERROR_CODES.INVALID_REQUEST, 'Request must be a JSON object');
    }
    const { id, method, params } = message;
    const isNotification = id === undefined;

    if (message.jsonrpc !== '2.0' || typeof method !== 'string') {
      if (isNotification) return null;
      return jsonError(id, ERROR_CODES.INVALID_REQUEST, 'Invalid JSON-RPC 2.0 request');
    }

    // Notifications produce no response.
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      if (method === 'notifications/initialized') {
        initialized = true;
      }
      return null;
    }

    try {
      switch (method) {
        case 'initialize': {
          const requested = params && typeof params.protocolVersion === 'string'
            ? params.protocolVersion
            : DEFAULT_PROTOCOL_VERSION;
          negotiatedProtocol = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
            ? requested
            : DEFAULT_PROTOCOL_VERSION;
          return jsonResult(id, {
            protocolVersion: negotiatedProtocol,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo,
            instructions,
          });
        }

        case 'ping':
          return jsonResult(id, {});

        case 'logging/setLevel':
          return jsonResult(id, {});

        case 'tools/list':
          return jsonResult(id, { tools: registry.listTools() });

        case 'tools/call': {
          if (!params || typeof params.name !== 'string') {
            return jsonError(id, ERROR_CODES.INVALID_PARAMS, 'tools/call requires params.name');
          }
          try {
            const result = await registry.callTool(params.name, params.arguments || {});
            // Tell the Studio about project changes made through MCP.
            const eventType = MCP_PROJECT_EVENTS[params.name];
            const bridge = registry.studioBridge;
            if (eventType && bridge && !result.isError && params.arguments && params.arguments.projectDir) {
              bridge.notify({
                type: eventType,
                projectDir: params.arguments.projectDir,
                command: params.arguments.command,
                source: 'mcp',
              });
            }
            return jsonResult(id, result);
          } catch (err) {
            if (err && err.code === 'UNKNOWN_TOOL') {
              return jsonError(id, ERROR_CODES.INVALID_PARAMS, err.message);
            }
            throw err;
          }
        }

        case 'resources/list':
          return jsonResult(id, { resources: registry.listResources() });

        case 'resources/read': {
          if (!params || typeof params.uri !== 'string') {
            return jsonError(id, ERROR_CODES.INVALID_PARAMS, 'resources/read requires params.uri');
          }
          try {
            const result = await registry.readResource(params.uri);
            return jsonResult(id, result);
          } catch (err) {
            if (err && err.code === 'UNKNOWN_RESOURCE') {
              return jsonError(id, ERROR_CODES.INVALID_PARAMS, err.message);
            }
            throw err;
          }
        }

        case 'prompts/list':
          return jsonResult(id, { prompts: registry.listPrompts() });

        case 'prompts/get': {
          if (!params || typeof params.name !== 'string') {
            return jsonError(id, ERROR_CODES.INVALID_PARAMS, 'prompts/get requires params.name');
          }
          try {
            const result = await registry.getPrompt(params.name, params.arguments || {});
            return jsonResult(id, result);
          } catch (err) {
            if (err && err.code === 'UNKNOWN_PROMPT') {
              return jsonError(id, ERROR_CODES.INVALID_PARAMS, err.message);
            }
            throw err;
          }
        }

        default:
          if (isNotification) return null;
          return jsonError(id, ERROR_CODES.METHOD_NOT_FOUND, `Method not found: ${method}`);
      }
    } catch (err) {
      if (isNotification) return null;
      return jsonError(
        id,
        ERROR_CODES.INTERNAL_ERROR,
        err && err.message ? err.message : String(err)
      );
    }
  }

  function attachStdio(input = process.stdin, output = process.stdout) {
    let pending = Promise.resolve();

    const reader = new MessageReader(
      (msg, framing) => {
        pending = pending.then(async () => {
          const response = await handleMessage(msg);
          if (response) {
            output.write(encodeMessage(response, framing));
          }
        });
      },
      (err, framing) => {
        const response = jsonError(
          null,
          ERROR_CODES.PARSE_ERROR,
          `Parse error: ${err && err.message ? err.message : String(err)}`
        );
        output.write(encodeMessage(response, framing));
      }
    );

    const onData = (chunk) => reader.push(chunk);
    input.on('data', onData);
    return {
      detach: () => input.off('data', onData),
      whenIdle: () => pending,
    };
  }

  return {
    serverInfo,
    registry,
    handleMessage,
    attachStdio,
    isInitialized: () => initialized,
    getProtocolVersion: () => negotiatedProtocol,
  };
}

if (require.main === module) {
  const server = createMcpServer();
  server.attachStdio(process.stdin, process.stdout);
  process.stdin.resume();
}

module.exports = {
  createMcpServer,
  registerDefaultCapabilities,
  McpRegistry,
  ENGINE_ROOT,
};
