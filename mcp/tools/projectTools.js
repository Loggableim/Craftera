'use strict';

/**
 * Craftera MCP Project & Command Tools (MCP-03).
 *
 * Exposes Craftera's GameProject lifecycle, structured JSON Command-API,
 * snapshot-based Undo/Redo history, and Godot 4 ProjectBuilder over MCP
 * for any external project directory (e.g., ProjectBlack) without assuming
 * files live inside the Craftera repository.
 */

const fs = require('node:fs/promises');
const path = require('node:path');

const { toolTextResult } = require('../protocol.js');
const { createProject } = require('../../engine/project.js');
const { saveProject, loadProject, PROJECT_FILENAME } = require('../../engine/serialization.js');
const { executeJsonCommand, registerAllCommands } = require('../../engine/commands/commandApi.js');
const { ProjectBuilder } = require('../../runtime/godot/projectBuilder.js');

const DEFAULT_MAX_HISTORY = 100;

const AVAILABLE_COMMANDS = Object.freeze([
  'CreateScene',
  'DeleteScene',
  'CreateEntity',
  'DeleteEntity',
  'MoveEntity',
  'ScaleEntity',
  'AddComponent',
  'RemoveComponent',
  'SetProperty',
]);

let commandsRegistered = false;

function ensureCommandsRegistered() {
  if (!commandsRegistered) {
    registerAllCommands();
    commandsRegistered = true;
  }
}

function createCodedError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function cloneData(value) {
  return structuredClone(value);
}

/**
 * Removes non-serializable fields (such as command handler `undo` closures)
 * and deep-clones the result so callers receive detached JSON-safe data.
 */
function sanitizeCommandResult(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'function') {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeCommandResult(item));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (typeof val === 'function') continue;
      out[key] = sanitizeCommandResult(val);
    }
    return out;
  }
  return value;
}

function isWithinRoot(targetPath, rootPath) {
  const compareTarget = process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
  const compareRoot = process.platform === 'win32' ? rootPath.toLowerCase() : rootPath;
  const rel = path.relative(compareRoot, compareTarget);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function assertAllowedRoot(resolvedPath, allowedRoots, label) {
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) {
    return;
  }
  const normalizedRoots = allowedRoots
    .filter((root) => typeof root === 'string' && root.trim().length > 0)
    .map((root) => path.resolve(root.trim()));
  if (normalizedRoots.length === 0) {
    return;
  }
  const allowed = normalizedRoots.some((root) => isWithinRoot(resolvedPath, root));
  if (!allowed) {
    throw createCodedError(
      `${label} "${resolvedPath}" is outside allowedRoots`,
      'PATH_NOT_ALLOWED'
    );
  }
}

/**
 * Validates and normalizes a filesystem path to an absolute path.
 * Rejects non-strings, empty strings, null bytes, and paths outside allowedRoots.
 */
function normalizePathInput(rawPath, options = {}) {
  const label = options.label || 'projectDir';
  if (typeof rawPath !== 'string') {
    throw createCodedError(`${label} must be a non-empty string`, 'INVALID_PATH');
  }
  if (rawPath.includes('\0')) {
    throw createCodedError(`${label} must not contain null bytes`, 'INVALID_PATH');
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw createCodedError(`${label} must be a non-empty string`, 'INVALID_PATH');
  }
  const resolved = options.baseDir
    ? path.resolve(options.baseDir, trimmed)
    : path.resolve(trimmed);
  assertAllowedRoot(resolved, options.allowedRoots, label);
  return resolved;
}

function normalizeProjectDir(projectDir, allowedRoots) {
  return normalizePathInput(projectDir, { label: 'projectDir', allowedRoots });
}

function sessionKeyFor(resolvedDir) {
  return process.platform === 'win32' ? resolvedDir.toLowerCase() : resolvedDir;
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function parseCommandInput(rawCommand) {
  let command = rawCommand;
  if (typeof rawCommand === 'string') {
    try {
      command = JSON.parse(rawCommand);
    } catch (err) {
      throw createCodedError(
        `Invalid command JSON: ${err && err.message ? err.message : String(err)}`,
        'INVALID_COMMAND'
      );
    }
  }
  if (!command || typeof command !== 'object' || Array.isArray(command)) {
    throw createCodedError('command must be a JSON object with a "command" field', 'INVALID_COMMAND');
  }
  if (typeof command.command !== 'string' || !command.command.trim()) {
    throw createCodedError('command.command must be a non-empty string', 'INVALID_COMMAND');
  }
  return command;
}

function collectComponents(project) {
  const components = [];
  const seenIds = new Set();

  for (const entity of project.entities || []) {
    for (const comp of entity.components || []) {
      components.push({
        componentId: comp.componentId,
        entityId: entity.entityId,
        entityName: entity.name || '',
        type: comp.type,
        props: cloneData(comp.props || {}),
      });
      if (comp.componentId) {
        seenIds.add(comp.componentId);
      }
    }
  }

  for (const comp of project.components || []) {
    if (comp && (!comp.componentId || !seenIds.has(comp.componentId))) {
      components.push(cloneData(comp));
    }
  }

  return components;
}

/**
 * Creates an in-memory project session store mapping normalized projectDirs
 * to `{ projectDir, project, undoStack, redoStack, dirty }`.
 */
function createProjectSessionStore(options = {}) {
  const maxHistory =
    Number.isInteger(options.maxHistory) && options.maxHistory > 0
      ? options.maxHistory
      : DEFAULT_MAX_HISTORY;
  const sessions = new Map();

  function get(projectDir) {
    const resolved = path.resolve(projectDir);
    return sessions.get(sessionKeyFor(resolved)) || null;
  }

  function set(projectDir, session) {
    const resolved = path.resolve(projectDir);
    const normalizedSession = {
      projectDir: resolved,
      project: session.project,
      undoStack: Array.isArray(session.undoStack) ? session.undoStack : [],
      redoStack: Array.isArray(session.redoStack) ? session.redoStack : [],
      dirty: Boolean(session.dirty),
    };
    sessions.set(sessionKeyFor(resolved), normalizedSession);
    return normalizedSession;
  }

  function has(projectDir) {
    const resolved = path.resolve(projectDir);
    return sessions.has(sessionKeyFor(resolved));
  }

  function remove(projectDir) {
    const resolved = path.resolve(projectDir);
    return sessions.delete(sessionKeyFor(resolved));
  }

  function clear() {
    sessions.clear();
  }

  function list() {
    return Array.from(sessions.values()).map((s) => s.projectDir);
  }

  function pushUndo(session, entry) {
    session.undoStack.push(entry);
    while (session.undoStack.length > maxHistory) {
      session.undoStack.shift();
    }
  }

  async function loadOrGet(projectDir, opts = {}) {
    const resolved = path.resolve(projectDir);
    if (!opts.reload) {
      const cached = get(resolved);
      if (cached) {
        return cached;
      }
    }

    let project;
    try {
      project = await loadProject(resolved);
    } catch (err) {
      throw createCodedError(
        `Failed to load ${PROJECT_FILENAME} in "${resolved}": ${err && err.message ? err.message : String(err)}`,
        err && err.code ? err.code : 'PROJECT_LOAD_FAILED'
      );
    }

    if (!project) {
      throw createCodedError(
        `No ${PROJECT_FILENAME} found in projectDir "${resolved}". Run project_init first or check the path.`,
        'PROJECT_NOT_FOUND'
      );
    }

    return set(resolved, {
      project,
      undoStack: [],
      redoStack: [],
      dirty: false,
    });
  }

  return {
    get,
    set,
    has,
    delete: remove,
    clear,
    list,
    pushUndo,
    loadOrGet,
  };
}

/**
 * Registers all MCP-03 Craftera Project & Command tools on the given McpRegistry.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string[]} [options.allowedRoots] - Optional whitelist of allowed root directories.
 * @param {object} [options.sessionStore] - Optional shared session store from createProjectSessionStore().
 * @param {number} [options.maxHistory] - Optional maximum snapshot undo depth (default: 100).
 */
function registerProjectTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw new Error('registerProjectTools: a valid McpRegistry is required');
  }

  ensureCommandsRegistered();

  const allowedRoots = Array.isArray(options.allowedRoots) ? options.allowedRoots : null;
  const sessionStore = options.sessionStore || createProjectSessionStore({ maxHistory: options.maxHistory });

  const registeredTools = [];
  const register = (def) => {
    registry.registerTool(def);
    registeredTools.push(def.name);
  };

  // 1. project_init
  register({
    name: 'project_init',
    description:
      'Initializes a new Craftera GameProject (game.project.json) in projectDir, optionally creates an initial scene, persists it, and caches an active session.',
    inputSchema: {
      type: 'object',
      required: ['projectDir', 'name'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Target project directory path (created if it does not exist).',
        },
        name: {
          type: 'string',
          description: 'Name of the new Craftera game project.',
        },
        experienceId: {
          type: 'string',
          description: 'Optional experience identifier.',
        },
        initialSceneName: {
          type: 'string',
          description: 'Optional initial scene name to create immediately via CreateScene.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      if (typeof args.name !== 'string' || !args.name.trim()) {
        throw createCodedError('name must be a non-empty string', 'INVALID_PARAMS');
      }

      await fs.mkdir(resolvedDir, { recursive: true });

      const project = createProject({
        name: args.name.trim(),
        experienceId: typeof args.experienceId === 'string' ? args.experienceId.trim() : '',
      });

      let initialScene = null;
      if (typeof args.initialSceneName === 'string' && args.initialSceneName.trim()) {
        ensureCommandsRegistered();
        const created = executeJsonCommand(project, {
          command: 'CreateScene',
          name: args.initialSceneName.trim(),
        });
        initialScene = created && created.scene ? cloneData(created.scene) : null;
      }

      const projectFile = await saveProject(resolvedDir, project);
      sessionStore.set(resolvedDir, {
        project,
        undoStack: [],
        redoStack: [],
        dirty: false,
      });

      return {
        ok: true,
        projectDir: resolvedDir,
        projectFile,
        projectId: project.projectId,
        name: project.name,
        experienceId: project.experienceId,
        formatVersion: project.formatVersion,
        createdAt: project.createdAt,
        initialScene,
        sceneCount: project.scenes.length,
        entityCount: project.entities.length,
        dirty: false,
        canUndo: false,
        canRedo: false,
      };
    },
  });

  // 2. project_inspect
  register({
    name: 'project_inspect',
    description:
      'Inspects a Craftera project (from cached session or game.project.json), returning summary, scenes, entities, components, assets, dirty/undo/redo state, and Godot project presence.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        reload: {
          type: 'boolean',
          description: 'Optional: force reloading from disk instead of using the cached session.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir, { reload: args.reload === true });
      const { project } = session;

      const godotProjectPath = path.join(resolvedDir, 'godot', 'project.godot');
      const hasGodotProject = await pathExists(godotProjectPath);
      const components = collectComponents(project);
      const scenes = cloneData(project.scenes || []);
      const entities = cloneData(project.entities || []);
      const assets = cloneData(project.assets || []);

      return {
        ok: true,
        projectDir: resolvedDir,
        projectFile: path.join(resolvedDir, PROJECT_FILENAME),
        summary: {
          projectId: project.projectId,
          name: project.name,
          experienceId: project.experienceId,
          formatVersion: project.formatVersion,
          createdAt: project.createdAt,
          sceneCount: scenes.length,
          entityCount: entities.length,
          componentCount: components.length,
          assetCount: assets.length,
          hasGodotProject,
          godotProjectPath: hasGodotProject ? godotProjectPath : null,
        },
        scenes,
        entities,
        components,
        assets,
        dirty: session.dirty,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
        undoDepth: session.undoStack.length,
        redoDepth: session.redoStack.length,
        hasGodotProject,
        godotProjectPath: hasGodotProject ? godotProjectPath : null,
      };
    },
  });

  // 3. scene_list
  register({
    name: 'scene_list',
    description:
      'Lists all scenes in a Craftera project along with entity counts and entity IDs/names.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir);
      const { project } = session;

      const allEntities = project.entities || [];
      const sceneIds = new Set((project.scenes || []).map((s) => s.sceneId));

      const scenes = (project.scenes || []).map((scene) => {
        const sceneEntities = allEntities.filter((e) => e.sceneId === scene.sceneId);
        return {
          sceneId: scene.sceneId,
          name: scene.name,
          rootEntityId: scene.rootEntityId || '',
          entityCount: sceneEntities.length,
          entities: sceneEntities.map((e) => ({
            entityId: e.entityId,
            name: e.name,
            parentId: e.parentId || '',
            componentCount: Array.isArray(e.components) ? e.components.length : 0,
          })),
        };
      });

      const unassignedEntities = allEntities
        .filter((e) => !e.sceneId || !sceneIds.has(e.sceneId))
        .map((e) => ({
          entityId: e.entityId,
          name: e.name,
          sceneId: e.sceneId || '',
          parentId: e.parentId || '',
          componentCount: Array.isArray(e.components) ? e.components.length : 0,
        }));

      return {
        ok: true,
        projectDir: resolvedDir,
        sceneCount: scenes.length,
        totalEntities: allEntities.length,
        scenes,
        unassignedEntities,
      };
    },
  });

  // 4. command_apply
  register({
    name: 'command_apply',
    description:
      `Executes a single Craftera JSON command (${AVAILABLE_COMMANDS.join(', ')}) with snapshot-based undo/redo and optional auto-save.`,
    inputSchema: {
      type: 'object',
      required: ['projectDir', 'command'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        command: {
          type: 'object',
          description: 'Craftera JSON command object containing a "command" field and command-specific parameters.',
        },
        autoSave: {
          type: 'boolean',
          description: 'Whether to save game.project.json after applying the command (default: true).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const parsedCommand = parseCommandInput(args.command);
      const session = await sessionStore.loadOrGet(resolvedDir);

      ensureCommandsRegistered();

      const beforeSnapshot = cloneData(session.project);
      const workingProject = cloneData(session.project);

      let rawResult;
      try {
        rawResult = executeJsonCommand(workingProject, parsedCommand);
      } catch (err) {
        throw createCodedError(
          err && err.message ? err.message : String(err),
          err && err.code ? err.code : 'COMMAND_FAILED'
        );
      }

      sessionStore.pushUndo(session, {
        snapshot: beforeSnapshot,
        label: parsedCommand.command,
        commands: [cloneData(parsedCommand)],
        timestamp: new Date().toISOString(),
      });
      session.redoStack = [];
      session.project = workingProject;
      session.dirty = true;

      const shouldSave = args.autoSave !== false;
      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      return {
        ok: true,
        projectDir: resolvedDir,
        command: parsedCommand.command,
        result: sanitizeCommandResult(rawResult),
        saved: shouldSave,
        dirty: session.dirty,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
        undoDepth: session.undoStack.length,
        redoDepth: session.redoStack.length,
      };
    },
  });

  // 5. command_batch
  register({
    name: 'command_batch',
    description:
      'Applies an array of Craftera JSON commands as a single undoable batch. When atomic !== false (default), rolls back the entire snapshot if any command fails.',
    inputSchema: {
      type: 'object',
      required: ['projectDir', 'commands'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        commands: {
          type: 'array',
          description: 'Ordered array of Craftera JSON command objects to execute.',
          items: { type: 'object' },
        },
        autoSave: {
          type: 'boolean',
          description: 'Whether to save game.project.json after batch completion (default: true).',
        },
        atomic: {
          type: 'boolean',
          description: 'If true (default), roll back all changes if any command fails.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      if (!Array.isArray(args.commands)) {
        throw createCodedError('commands must be an array', 'INVALID_PARAMS');
      }

      const atomic = args.atomic !== false;
      const shouldSave = args.autoSave !== false;
      const session = await sessionStore.loadOrGet(resolvedDir);

      if (args.commands.length === 0) {
        return {
          ok: true,
          projectDir: resolvedDir,
          atomic,
          rolledBack: false,
          total: 0,
          applied: 0,
          results: [],
          errors: [],
          saved: false,
          dirty: session.dirty,
          canUndo: session.undoStack.length > 0,
          canRedo: session.redoStack.length > 0,
          undoDepth: session.undoStack.length,
          redoDepth: session.redoStack.length,
        };
      }

      ensureCommandsRegistered();

      const beforeSnapshot = cloneData(session.project);
      let workingProject = cloneData(session.project);
      const results = [];
      const errors = [];
      const appliedCommands = [];

      for (let i = 0; i < args.commands.length; i += 1) {
        const rawCmd = args.commands[i];
        const stepProject = atomic ? workingProject : cloneData(workingProject);

        try {
          const parsedCommand = parseCommandInput(rawCmd);
          const rawResult = executeJsonCommand(stepProject, parsedCommand);
          workingProject = stepProject;
          appliedCommands.push(cloneData(parsedCommand));
          results.push({
            index: i,
            command: parsedCommand.command,
            ok: true,
            result: sanitizeCommandResult(rawResult),
          });
        } catch (err) {
          const message = err && err.message ? err.message : String(err);
          const cmdName =
            rawCmd && typeof rawCmd === 'object' && typeof rawCmd.command === 'string'
              ? rawCmd.command
              : null;
          const failureEntry = {
            index: i,
            command: cmdName,
            error: message,
            code: err && err.code ? err.code : 'COMMAND_FAILED',
          };
          errors.push(failureEntry);

          if (atomic) {
            // Roll back by discarding workingProject; session.project remains beforeSnapshot.
            return toolTextResult(
              {
                ok: false,
                code: 'BATCH_ROLLED_BACK',
                error: `Batch aborted at command index ${i}: ${message}`,
                projectDir: resolvedDir,
                atomic: true,
                rolledBack: true,
                total: args.commands.length,
                applied: 0,
                appliedBeforeFailure: results.length,
                failedIndex: i,
                failedCommand: cmdName,
                results,
                errors,
                saved: false,
                dirty: session.dirty,
                canUndo: session.undoStack.length > 0,
                canRedo: session.redoStack.length > 0,
                undoDepth: session.undoStack.length,
                redoDepth: session.redoStack.length,
              },
              true
            );
          }

          results.push({
            index: i,
            command: cmdName,
            ok: false,
            error: message,
          });
        }
      }

      let saved = false;
      if (appliedCommands.length > 0) {
        sessionStore.pushUndo(session, {
          snapshot: beforeSnapshot,
          label: `batch(${appliedCommands.length})`,
          commands: appliedCommands,
          timestamp: new Date().toISOString(),
        });
        session.redoStack = [];
        session.project = workingProject;
        session.dirty = true;

        if (shouldSave) {
          await saveProject(resolvedDir, session.project);
          session.dirty = false;
          saved = true;
        }
      }

      const payload = {
        ok: errors.length === 0,
        projectDir: resolvedDir,
        atomic,
        rolledBack: false,
        total: args.commands.length,
        applied: appliedCommands.length,
        failed: errors.length,
        results,
        errors,
        saved,
        dirty: session.dirty,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
        undoDepth: session.undoStack.length,
        redoDepth: session.redoStack.length,
      };

      if (errors.length > 0) {
        payload.code = 'BATCH_PARTIAL_FAILURE';
        payload.error = `Batch completed with ${errors.length} failed command(s)`;
        return toolTextResult(payload, true);
      }

      return payload;
    },
  });

  // 6. command_undo
  register({
    name: 'command_undo',
    description:
      'Undoes the last applied command or batch using snapshot restoration and persists to disk when autoSave !== false.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        autoSave: {
          type: 'boolean',
          description: 'Whether to save game.project.json after undoing (default: true).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir);

      if (session.undoStack.length === 0) {
        return {
          ok: true,
          undone: false,
          message: 'Nothing to undo',
          projectDir: resolvedDir,
          saved: false,
          dirty: session.dirty,
          canUndo: false,
          canRedo: session.redoStack.length > 0,
          undoDepth: 0,
          redoDepth: session.redoStack.length,
        };
      }

      const entry = session.undoStack.pop();
      session.redoStack.push({
        snapshot: cloneData(session.project),
        label: entry.label,
        commands: entry.commands,
        timestamp: new Date().toISOString(),
      });
      session.project = cloneData(entry.snapshot);
      session.dirty = true;

      const shouldSave = args.autoSave !== false;
      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      return {
        ok: true,
        undone: true,
        label: entry.label,
        projectDir: resolvedDir,
        saved: shouldSave,
        dirty: session.dirty,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
        undoDepth: session.undoStack.length,
        redoDepth: session.redoStack.length,
      };
    },
  });

  // 7. command_redo
  register({
    name: 'command_redo',
    description:
      'Redoes the last undone command or batch using snapshot restoration and persists to disk when autoSave !== false.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        autoSave: {
          type: 'boolean',
          description: 'Whether to save game.project.json after redoing (default: true).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir);

      if (session.redoStack.length === 0) {
        return {
          ok: true,
          redone: false,
          message: 'Nothing to redo',
          projectDir: resolvedDir,
          saved: false,
          dirty: session.dirty,
          canUndo: session.undoStack.length > 0,
          canRedo: false,
          undoDepth: session.undoStack.length,
          redoDepth: 0,
        };
      }

      const entry = session.redoStack.pop();
      sessionStore.pushUndo(session, {
        snapshot: cloneData(session.project),
        label: entry.label,
        commands: entry.commands,
        timestamp: new Date().toISOString(),
      });
      session.project = cloneData(entry.snapshot);
      session.dirty = true;

      const shouldSave = args.autoSave !== false;
      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      return {
        ok: true,
        redone: true,
        label: entry.label,
        projectDir: resolvedDir,
        saved: shouldSave,
        dirty: session.dirty,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
        undoDepth: session.undoStack.length,
        redoDepth: session.redoStack.length,
      };
    },
  });

  // 8. project_save
  register({
    name: 'project_save',
    description: 'Explicitly saves the active GameProject session to game.project.json.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir);

      const projectFile = await saveProject(resolvedDir, session.project);
      session.dirty = false;

      return {
        ok: true,
        projectDir: resolvedDir,
        projectFile,
        projectId: session.project.projectId,
        name: session.project.name,
        saved: true,
        dirty: false,
        canUndo: session.undoStack.length > 0,
        canRedo: session.redoStack.length > 0,
      };
    },
  });

  // 9. project_build_godot
  register({
    name: 'project_build_godot',
    description:
      'Compiles the loaded Craftera GameProject into a real Godot 4 project (project.godot, scenes/*.tscn, scripts/*.gd, assets/) using ProjectBuilder.',
    inputSchema: {
      type: 'object',
      required: ['projectDir'],
      properties: {
        projectDir: {
          type: 'string',
          description: 'Project directory containing game.project.json.',
        },
        outputDir: {
          type: 'string',
          description: 'Optional output directory for the built Godot project (defaults to <projectDir>/godot-build).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const resolvedDir = normalizeProjectDir(args.projectDir, allowedRoots);
      const session = await sessionStore.loadOrGet(resolvedDir);

      let resolvedOutputDir;
      if (args.outputDir !== undefined && args.outputDir !== null && args.outputDir !== '') {
        resolvedOutputDir = normalizePathInput(args.outputDir, {
          label: 'outputDir',
          baseDir: resolvedDir,
          allowedRoots,
        });
      } else {
        resolvedOutputDir = path.join(resolvedDir, 'godot-build');
        assertAllowedRoot(resolvedOutputDir, allowedRoots, 'outputDir');
      }

      const builder = new ProjectBuilder({ outputDir: resolvedOutputDir });
      const buildResult = await builder.build(session.project);

      return {
        ok: true,
        projectDir: resolvedDir,
        outputDir: buildResult.outputDir,
        mainScene: buildResult.mainScene,
        scenes: buildResult.scenes,
        assets: buildResult.assets,
        scripts: buildResult.scripts,
      };
    },
  });

  return {
    sessionStore,
    tools: registeredTools,
  };
}

module.exports = {
  registerProjectTools,
  createProjectSessionStore,
  normalizeProjectDir,
  AVAILABLE_COMMANDS,
};
