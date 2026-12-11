'use strict';

/**
 * Craftera Studio — MCP Sync UI (MCP-17).
 *
 * Verbindet die Studio-Oberfläche mit der Craftera-MCP-Studio-Bridge:
 * Live-Events (SSE) für MCP-Änderungen plus geteilte Undo/Redo-Historie
 * über die Bridge-Endpunkte. Läuft als Browser-Script (window.craftera.mcpSyncUi)
 * und als CommonJS-Modul für Tests.
 */

(function () {
  const DEFAULT_STATUS = 'MCP: Getrennt';

  function text(el, value) {
    if (el && typeof el.textContent !== 'undefined') el.textContent = value;
  }

  function setDisabled(el, disabled) {
    if (el) el.disabled = disabled;
  }

  /**
   * @param {object} deps
   * @param {function} deps.clientFactory - (options) => createMcpSyncClient result.
   * @param {object} deps.elements - { urlInput, dirInput, connectBtn, disconnectBtn, undoBtn, redoBtn, statusEl }
   * @param {function} [deps.onLog] - (message, level) => void.
   * @param {function} [deps.onEvent] - (event) => void (for tests).
   */
  function createMcpSyncUi(deps) {
    if (!deps || typeof deps.clientFactory !== 'function') {
      throw new Error('createMcpSyncUi: clientFactory is required');
    }
    const els = deps.elements || {};
    let client = null;
    let projectDir = '';
    let destroyed = false;

    function status(value) {
      text(els.statusEl, value);
    }

    function log(message, level) {
      if (typeof deps.onLog === 'function') deps.onLog(message, level);
    }

    async function refreshState() {
      if (!client || !client.isConnected()) return;
      try {
        const state = await client.getState();
        const undoMark = state.canUndo ? '✓' : '✗';
        const redoMark = state.canRedo ? '✓' : '✗';
        status(
          `MCP: Verbunden · Rev ${state.revision ?? 0} · Undo ${undoMark} · Redo ${redoMark}`
        );
      } catch (err) {
        status('MCP: Verbunden (Status nicht lesbar)');
      }
    }

    function handleEvent(event) {
      if (!event || typeof event !== 'object') return;
      log(
        `MCP ${event.type} · ${event.projectDir || '—'} · Rev ${event.revision}`,
        event.type === 'command.applied' ? 'info' : 'info'
      );
      if (typeof deps.onEvent === 'function') deps.onEvent(event);
      refreshState();
    }

    async function connect() {
      if (client && client.isConnected()) return { ok: true, alreadyConnected: true };
      const baseUrl = (els.urlInput && els.urlInput.value ? els.urlInput.value : '').trim();
      if (!baseUrl) {
        status('MCP: Bridge-URL fehlt');
        return { ok: false, error: 'baseUrl required' };
      }
      projectDir = (els.dirInput && els.dirInput.value ? els.dirInput.value : '').trim();
      try {
        client = deps.clientFactory({
          baseUrl,
          projectDir: projectDir || undefined,
          onEvent: handleEvent,
          onError: (err) => status('MCP: Verbindungsfehler'),
        });
        const result = await client.connect();
        status('MCP: Verbunden · warte auf Events…');
        setDisabled(els.connectBtn, true);
        setDisabled(els.disconnectBtn, false);
        setDisabled(els.undoBtn, false);
        setDisabled(els.redoBtn, false);
        log(`MCP-Sync verbunden (${result && result.transport ? result.transport : 'sse'}).`, 'info');
        await refreshState();
        return { ok: true, transport: result && result.transport };
      } catch (err) {
        status('MCP: Verbindung fehlgeschlagen');
        log('MCP-Sync-Verbindung fehlgeschlagen: ' + (err && err.message ? err.message : String(err)), 'error');
        client = null;
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }

    function disconnect() {
      if (client) {
        client.disconnect();
        client = null;
      }
      status(DEFAULT_STATUS);
      setDisabled(els.connectBtn, false);
      setDisabled(els.disconnectBtn, true);
      setDisabled(els.undoBtn, true);
      setDisabled(els.redoBtn, true);
      log('MCP-Sync getrennt.', 'info');
    }

    async function undo() {
      if (!client) return { ok: false, error: 'not connected' };
      const result = await client.undo({});
      await refreshState();
      log('MCP Undo ausgeführt.', 'info');
      return result;
    }

    async function redo() {
      if (!client) return { ok: false, error: 'not connected' };
      const result = await client.redo({});
      await refreshState();
      log('MCP Redo ausgeführt.', 'info');
      return result;
    }

    function wire() {
      if (els.connectBtn && typeof els.connectBtn.addEventListener === 'function') {
        els.connectBtn.addEventListener('click', () => {
          connect();
        });
      }
      if (els.disconnectBtn && typeof els.disconnectBtn.addEventListener === 'function') {
        els.disconnectBtn.addEventListener('click', () => {
          disconnect();
        });
      }
      if (els.undoBtn && typeof els.undoBtn.addEventListener === 'function') {
        els.undoBtn.addEventListener('click', () => {
          undo();
        });
      }
      if (els.redoBtn && typeof els.redoBtn.addEventListener === 'function') {
        els.redoBtn.addEventListener('click', () => {
          redo();
        });
      }
      status(DEFAULT_STATUS);
      setDisabled(els.disconnectBtn, true);
      setDisabled(els.undoBtn, true);
      setDisabled(els.redoBtn, true);
    }

    wire();

    return {
      connect,
      disconnect,
      undo,
      redo,
      handleEvent,
      refreshState,
      isConnected: () => Boolean(client && client.isConnected()),
      destroy() {
        destroyed = true;
        disconnect();
      },
    };
  }

  function autoInit(options) {
    if (typeof document === 'undefined') return null;
    const byId = (id) => document.getElementById(id);
    const elements = {
      urlInput: byId('mcp-sync-url'),
      dirInput: byId('mcp-sync-dir'),
      connectBtn: byId('mcp-sync-connect'),
      disconnectBtn: byId('mcp-sync-disconnect'),
      undoBtn: byId('mcp-sync-undo'),
      redoBtn: byId('mcp-sync-redo'),
      statusEl: byId('mcp-sync-status'),
    };
    if (!elements.connectBtn) return null;
    const factory = window.craftera && window.craftera.mcpSync
      ? window.craftera.mcpSync.createMcpSyncClient
      : null;
    if (!factory) return null;
    return createMcpSyncUi({
      clientFactory: factory,
      elements,
      onLog: options && typeof options.onLog === 'function' ? options.onLog : null,
    });
  }

  const api = { createMcpSyncUi, autoInit, DEFAULT_STATUS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.craftera = window.craftera || {};
    window.craftera.mcpSyncUi = api;
  }
})();
