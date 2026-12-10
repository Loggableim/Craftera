'use strict';

/**
 * Craftera MCP Capability Registry (MCP-02).
 *
 * Holds registered tools, resources, and prompts so each Craftera module
 * (project commands, Godot verification, simulation kernel, guides) can
 * plug into the MCP server cleanly without tight coupling.
 */

const { toolTextResult } = require('./protocol.js');

class McpRegistry {
  constructor() {
    this._tools = new Map();
    this._resources = new Map();
    this._prompts = new Map();
  }

  registerTool(def) {
    if (!def || typeof def.name !== 'string' || !def.name.trim()) {
      throw new Error('registerTool: tool name is required');
    }
    if (typeof def.handler !== 'function') {
      throw new Error(`registerTool(${def.name}): handler function is required`);
    }
    this._tools.set(def.name, {
      name: def.name,
      description: String(def.description || ''),
      inputSchema: def.inputSchema || { type: 'object', properties: {} },
      handler: def.handler,
    });
    return this;
  }

  registerResource(def) {
    if (!def || typeof def.uri !== 'string' || !def.uri.trim()) {
      throw new Error('registerResource: uri is required');
    }
    if (typeof def.reader !== 'function') {
      throw new Error(`registerResource(${def.uri}): reader function is required`);
    }
    this._resources.set(def.uri, {
      uri: def.uri,
      name: String(def.name || def.uri),
      description: String(def.description || ''),
      mimeType: String(def.mimeType || 'text/plain'),
      reader: def.reader,
    });
    return this;
  }

  registerPrompt(def) {
    if (!def || typeof def.name !== 'string' || !def.name.trim()) {
      throw new Error('registerPrompt: prompt name is required');
    }
    if (typeof def.handler !== 'function') {
      throw new Error(`registerPrompt(${def.name}): handler function is required`);
    }
    this._prompts.set(def.name, {
      name: def.name,
      description: String(def.description || ''),
      arguments: Array.isArray(def.arguments) ? def.arguments : [],
      handler: def.handler,
    });
    return this;
  }

  listTools() {
    return Array.from(this._tools.values()).map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    }));
  }

  hasTool(name) {
    return this._tools.has(name);
  }

  async callTool(name, args = {}) {
    const tool = this._tools.get(name);
    if (!tool) {
      const err = new Error(`Unknown tool: ${name}`);
      err.code = 'UNKNOWN_TOOL';
      throw err;
    }
    try {
      const result = await tool.handler(args || {});
      if (result && Array.isArray(result.content)) {
        return result;
      }
      return toolTextResult(result === undefined ? { ok: true } : result, false);
    } catch (err) {
      return toolTextResult(
        {
          ok: false,
          error: err && err.message ? err.message : String(err),
          code: err && err.code ? err.code : 'TOOL_ERROR',
        },
        true
      );
    }
  }

  listResources() {
    return Array.from(this._resources.values()).map(({ uri, name, description, mimeType }) => ({
      uri,
      name,
      description,
      mimeType,
    }));
  }

  async readResource(uri) {
    const resource = this._resources.get(uri);
    if (!resource) {
      const err = new Error(`Unknown resource: ${uri}`);
      err.code = 'UNKNOWN_RESOURCE';
      throw err;
    }
    const content = await resource.reader();
    if (typeof content === 'string') {
      return {
        contents: [
          {
            uri: resource.uri,
            mimeType: resource.mimeType,
            text: content,
          },
        ],
      };
    }
    if (content && Array.isArray(content.contents)) {
      return content;
    }
    return {
      contents: [
        {
          uri: resource.uri,
          mimeType: resource.mimeType,
          text: JSON.stringify(content, null, 2),
        },
      ],
    };
  }

  listPrompts() {
    return Array.from(this._prompts.values()).map(({ name, description, arguments: promptArgs }) => ({
      name,
      description,
      arguments: promptArgs,
    }));
  }

  async getPrompt(name, args = {}) {
    const prompt = this._prompts.get(name);
    if (!prompt) {
      const err = new Error(`Unknown prompt: ${name}`);
      err.code = 'UNKNOWN_PROMPT';
      throw err;
    }
    const result = await prompt.handler(args || {});
    if (result && Array.isArray(result.messages)) {
      return result;
    }
    return {
      description: prompt.description,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: String(result || ''),
          },
        },
      ],
    };
  }

  counts() {
    return {
      tools: this._tools.size,
      resources: this._resources.size,
      prompts: this._prompts.size,
    };
  }
}

module.exports = { McpRegistry };
