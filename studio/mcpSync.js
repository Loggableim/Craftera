'use strict';

/**
 * Craftera Web Studio <-> MCP Live Sync Client (MCP-17).
 *
 * Browser-safe companion for the Studio bridge in `mcp/studioBridge.js`
 * (browser global: `window.craftera.mcpSync`, Node: `require('./mcpSync.js')`).
 * It subscribes to `/events`, pulls `/state` and sends `/command`, `/undo`,
 * `/redo` and `/save`, so the Studio edits the same project session and
 * undo/redo history the MCP tools use.
 *
 * Usage (Studio):
 *   const client = craftera.mcpSync.createMcpSyncClient({
 *     baseUrl: 'http://127.0.0.1:43123',
 *     projectDir: 'C:/games/my-game',
 *     onEvent: (event) => { if (event.source !== 'studio') refresh(event); },
 *   });
 *   await client.connect();
 *   const state = await client.getState();
 *   await client.sendCommand({ command: 'CreateEntity', sceneId, name: 'Player' });
 *
 * Every event is delivered to `onEvent`, including echoes of mutations this
 * client sent itself; they carry the client's `source` tag ('studio' by
 * default) so the Studio can tell them from MCP-side changes.
 */

(function () {
  /**
   * Splits an SSE text buffer into complete frames.
   *
   * @param {string} buffer
   * @returns {{ events: string[], remainder: string }} Raw `data:` payloads of all
   *   complete frames plus the trailing incomplete text.
   */
  function extractSseEvents(buffer) {
    const events = [];
    // SSE allows LF, CRLF or CR line endings; normalize them so frames end in "\n\n".
    // A trailing CR is kept back until the next chunk decides whether it was CRLF.
    let text = String(buffer || '');
    let pendingCr = '';
    if (text.endsWith('\r')) {
      text = text.slice(0, -1);
      pendingCr = '\r';
    }
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    let remainder = text;
    let separator = remainder.indexOf('\n\n');
    while (separator !== -1) {
      const lines = remainder.slice(0, separator).split('\n');
      remainder = remainder.slice(separator + 2);
      const dataLines = [];
      for (const line of lines) {
        if (!line || line.startsWith(':')) {
          continue; // Comment / heartbeat.
        }
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        let value = colon === -1 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) {
          value = value.slice(1);
        }
        if (field === 'data') {
          dataLines.push(value);
        }
      }
      if (dataLines.length > 0) {
        events.push(dataLines.join('\n'));
      }
      separator = remainder.indexOf('\n\n');
    }
    return { events, remainder: remainder + pendingCr };
  }

  function trimTrailingSlash(url) {
    return String(url).replace(/\/+$/, '');
  }

  /**
   * Creates a live sync client for a running Studio bridge.
   *
   * @param {object} options
   * @param {string} options.baseUrl - Bridge base URL, e.g. "http://127.0.0.1:43123".
   * @param {string} [options.projectDir] - Project used for /events, /state and mutations.
   * @param {function} [options.onEvent] - Called with every SSE event payload.
   * @param {function} [options.onError] - Called for transport failures and listener errors.
   * @param {Function} [options.EventSourceImpl] - EventSource constructor; defaults to the
   *   global EventSource, with a streaming-fetch fallback where it does not exist (Node).
   * @param {function} [options.fetchImpl] - fetch implementation; defaults to the global fetch.
   * @param {string} [options.source='studio'] - Source tag attached to mutations.
   */
  function createMcpSyncClient(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const baseUrl = trimTrailingSlash(opts.baseUrl || '');
    if (!baseUrl) {
      throw new Error('createMcpSyncClient: baseUrl is required');
    }

    let projectDir = typeof opts.projectDir === 'string' ? opts.projectDir : '';
    const source = typeof opts.source === 'string' && opts.source ? opts.source : 'studio';
    const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    const onError = typeof opts.onError === 'function' ? opts.onError : null;
    const subscribers = new Set();

    let transport = null;
    let connected = false;
    let lastEvent = null;
    let lastState = null;

    function getFetch() {
      const fetchFn = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (typeof fetchFn !== 'function') {
        throw new Error('createMcpSyncClient: fetch is not available; pass fetchImpl');
      }
      return fetchFn;
    }

    function reportError(err) {
      if (!onError) {
        return;
      }
      try {
        onError(err instanceof Error ? err : new Error(String(err)));
      } catch {
        // Error reporting must never break the client.
      }
    }

    function dispatch(rawEvent) {
      let event = rawEvent;
      if (typeof rawEvent === 'string') {
        try {
          event = JSON.parse(rawEvent);
        } catch (err) {
          reportError(err);
          return;
        }
      }
      lastEvent = event;
      const callbacks = onEvent ? [onEvent, ...subscribers] : Array.from(subscribers);
      for (const callback of callbacks) {
        try {
          callback(event);
        } catch (err) {
          reportError(err);
        }
      }
    }

    async function request(method, endpoint, body) {
      const init = { method, headers: { Accept: 'application/json' } };
      if (body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const res = await getFetch()(baseUrl + endpoint, init);
      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (!res.ok) {
        const err = new Error(
          data && typeof data === 'object' && data.error ? String(data.error) : `Bridge request failed: HTTP ${res.status}`
        );
        err.status = res.status;
        err.code = data && typeof data === 'object' ? data.code : undefined;
        throw err;
      }
      return data;
    }

    function eventsUrl() {
      return projectDir
        ? `${baseUrl}/events?projectDir=${encodeURIComponent(projectDir)}`
        : `${baseUrl}/events`;
    }

    function connectWithEventSource(EventSourceImpl, url) {
      return new Promise((resolve, reject) => {
        let es;
        try {
          es = new EventSourceImpl(url);
        } catch (err) {
          reject(err);
          return;
        }
        transport = {
          kind: 'eventsource',
          close() {
            if (typeof es.close === 'function') {
              es.close();
            }
          },
        };

        const onOpen = () => {
          connected = true;
          resolve({ connected: true, transport: 'eventsource', eventsUrl: url });
        };
        const onMessage = (msg) => {
          dispatch(msg && typeof msg === 'object' && 'data' in msg ? msg.data : msg);
        };
        const onErrorEvent = (err) => {
          const error = err instanceof Error ? err : new Error('Studio bridge event stream failed');
          if (!connected) {
            transport.close();
            transport = null;
            reject(error);
            return;
          }
          // EventSource reconnects on its own; surface the drop for the Studio UI.
          reportError(error);
        };

        if (typeof es.addEventListener === 'function') {
          es.addEventListener('open', onOpen);
          es.addEventListener('message', onMessage);
          es.addEventListener('error', onErrorEvent);
        } else {
          es.onopen = onOpen;
          es.onmessage = onMessage;
          es.onerror = onErrorEvent;
        }
      });
    }

    async function connectWithFetchStream(url) {
      const controller = new AbortController();
      const res = await getFetch()(url, {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Studio bridge event stream failed: HTTP ${res.status}`);
      }
      if (!res.body || typeof res.body.getReader !== 'function') {
        throw new Error('createMcpSyncClient: fetch implementation does not support streaming responses');
      }

      transport = { kind: 'fetch-stream', close: () => controller.abort() };
      connected = true;

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) {
              break;
            }
            const parsed = extractSseEvents(buffer + decoder.decode(value, { stream: true }));
            buffer = parsed.remainder;
            for (const rawEvent of parsed.events) {
              dispatch(rawEvent);
            }
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            reportError(err);
          }
        } finally {
          connected = false;
        }
      })();

      return { connected: true, transport: 'fetch-stream', eventsUrl: url };
    }

    /** Opens the /events subscription; resolves once the stream is established. */
    async function connect() {
      if (connected) {
        return { connected: true, transport: transport ? transport.kind : null, eventsUrl: eventsUrl() };
      }
      const url = eventsUrl();
      const EventSourceImpl = typeof opts.EventSourceImpl === 'function' ? opts.EventSourceImpl : null;
      const NativeEventSource = typeof EventSource === 'function' ? EventSource : null;
      const Ctor = EventSourceImpl || NativeEventSource;
      if (Ctor) {
        return connectWithEventSource(Ctor, url);
      }
      return connectWithFetchStream(url);
    }

    function disconnect() {
      connected = false;
      if (transport) {
        const active = transport;
        transport = null;
        active.close();
      }
    }

    function requireProjectDir(overrideDir) {
      const dir = typeof overrideDir === 'string' && overrideDir.trim() ? overrideDir.trim() : projectDir;
      if (!dir) {
        throw new Error('createMcpSyncClient: projectDir is required');
      }
      return dir;
    }

    async function getState(overrideProjectDir) {
      const state = await request(
        'GET',
        `/state?projectDir=${encodeURIComponent(requireProjectDir(overrideProjectDir))}`
      );
      lastState = state;
      return state;
    }

    function mutationBody(overrides, extra) {
      return {
        projectDir: requireProjectDir(overrides && overrides.projectDir),
        source: (overrides && overrides.source) || source,
        ...extra,
      };
    }

    return {
      baseUrl,
      connect,
      disconnect,
      close: disconnect,
      isConnected: () => connected,
      health: () => request('GET', '/health'),
      getState,
      pullState: getState,
      sendCommand(command, cmdOptions) {
        const body = mutationBody(cmdOptions, { command });
        if (cmdOptions && cmdOptions.autoSave !== undefined) {
          body.autoSave = cmdOptions.autoSave;
        }
        return request('POST', '/command', body);
      },
      undo(undoOptions) {
        const body = mutationBody(undoOptions);
        if (undoOptions && undoOptions.autoSave !== undefined) {
          body.autoSave = undoOptions.autoSave;
        }
        return request('POST', '/undo', body);
      },
      redo(redoOptions) {
        const body = mutationBody(redoOptions);
        if (redoOptions && redoOptions.autoSave !== undefined) {
          body.autoSave = redoOptions.autoSave;
        }
        return request('POST', '/redo', body);
      },
      save(saveOptions) {
        return request('POST', '/save', mutationBody(saveOptions));
      },
      subscribe(listener) {
        if (typeof listener !== 'function') {
          throw new TypeError('subscribe: listener must be a function');
        }
        subscribers.add(listener);
        return () => subscribers.delete(listener);
      },
      getProjectDir: () => projectDir,
      setProjectDir(nextProjectDir) {
        projectDir = typeof nextProjectDir === 'string' ? nextProjectDir : '';
      },
      getLastEvent: () => lastEvent,
      getLastState: () => lastState,
    };
  }

  const exported = { createMcpSyncClient, extractSseEvents };

  if (typeof module !== 'undefined') {
    module.exports = exported;
  } else {
    window.craftera = window.craftera || {};
    window.craftera.mcpSync = exported;
    window.craftera.createMcpSyncClient = createMcpSyncClient;
  }
})();
