'use strict';

/**
 * Craftera MCP Stdio Protocol Layer (MCP-02).
 *
 * Zero-dependency JSON-RPC 2.0 framing for Model Context Protocol (MCP).
 * Supports both newline-delimited JSON (MCP stdio standard) and
 * Content-Length header framing (LSP-style) on input, replying in the
 * matching framing format.
 */

const JSONRPC_VERSION = '2.0';
const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze(['2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

const ERROR_CODES = Object.freeze({
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
});

function jsonResult(id, result) {
  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    result,
  };
}

function jsonError(id, code, message, data) {
  const error = { code, message: String(message || 'Unknown error') };
  if (data !== undefined) {
    error.data = data;
  }
  return {
    jsonrpc: JSONRPC_VERSION,
    id: id === undefined ? null : id,
    error,
  };
}

function encodeMessage(payload, framing = 'ndjson') {
  const json = JSON.stringify(payload);
  if (framing === 'content-length') {
    const byteLength = Buffer.byteLength(json, 'utf8');
    return `Content-Length: ${byteLength}\r\n\r\n${json}`;
  }
  return `${json}\n`;
}

function toolTextResult(value, isError = false) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const res = {
    content: [{ type: 'text', text }],
  };
  if (isError) {
    res.isError = true;
  }
  return res;
}

function toolImageResult(base64Data, mimeType = 'image/png', summaryText = null) {
  const content = [];
  if (summaryText !== null && summaryText !== undefined) {
    content.push({
      type: 'text',
      text: typeof summaryText === 'string' ? summaryText : JSON.stringify(summaryText, null, 2),
    });
  }
  content.push({
    type: 'image',
    data: base64Data,
    mimeType,
  });
  return { content };
}

/**
 * Incremental buffer parser supporting both NDJSON and Content-Length framing.
 */
class MessageReader {
  constructor(onMessage, onParseError) {
    this._buffer = Buffer.alloc(0);
    this._onMessage = onMessage;
    this._onParseError = onParseError;
    this.detectedFraming = 'ndjson';
  }

  push(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    this._buffer = Buffer.concat([this._buffer, buf]);
    this._drain();
  }

  _drain() {
    while (this._buffer.length > 0) {
      // Skip leading CR/LF/spaces between messages.
      let start = 0;
      while (
        start < this._buffer.length &&
        (this._buffer[start] === 0x0d ||
          this._buffer[start] === 0x0a ||
          this._buffer[start] === 0x20 ||
          this._buffer[start] === 0x09)
      ) {
        start += 1;
      }
      if (start > 0) {
        this._buffer = this._buffer.subarray(start);
      }
      if (this._buffer.length === 0) {
        return;
      }

      // Check for Content-Length header framing.
      const prefix = this._buffer.subarray(0, Math.min(32, this._buffer.length)).toString('ascii');
      if (/^content-length:/i.test(prefix)) {
        const headerEndCrlf = this._buffer.indexOf('\r\n\r\n');
        const headerEndLf = this._buffer.indexOf('\n\n');
        let headerEnd = -1;
        let sepLen = 0;
        if (headerEndCrlf !== -1 && (headerEndLf === -1 || headerEndCrlf < headerEndLf)) {
          headerEnd = headerEndCrlf;
          sepLen = 4;
        } else if (headerEndLf !== -1) {
          headerEnd = headerEndLf;
          sepLen = 2;
        }
        if (headerEnd === -1) {
          return; // Wait for complete headers.
        }

        const headerText = this._buffer.subarray(0, headerEnd).toString('ascii');
        const match = /content-length:\s*(\d+)/i.exec(headerText);
        if (!match) {
          this._buffer = this._buffer.subarray(headerEnd + sepLen);
          this._onParseError(new Error('Invalid Content-Length header'), 'content-length');
          continue;
        }
        const length = Number.parseInt(match[1], 10);
        const bodyStart = headerEnd + sepLen;
        if (this._buffer.length < bodyStart + length) {
          return; // Wait for full body.
        }
        const bodyText = this._buffer.subarray(bodyStart, bodyStart + length).toString('utf8');
        this._buffer = this._buffer.subarray(bodyStart + length);
        this.detectedFraming = 'content-length';
        this._parseAndEmit(bodyText, 'content-length');
        continue;
      }

      // Otherwise treat as NDJSON (newline-delimited JSON).
      const newlineIdx = this._buffer.indexOf(0x0a);
      if (newlineIdx === -1) {
        return; // Wait for complete line.
      }
      const line = this._buffer.subarray(0, newlineIdx).toString('utf8').trim();
      this._buffer = this._buffer.subarray(newlineIdx + 1);
      if (!line) {
        continue;
      }
      this.detectedFraming = 'ndjson';
      this._parseAndEmit(line, 'ndjson');
    }
  }

  _parseAndEmit(rawText, framing) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch (err) {
      this._onParseError(err, framing);
      return;
    }
    this._onMessage(msg, framing);
  }
}

module.exports = {
  JSONRPC_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  DEFAULT_PROTOCOL_VERSION,
  ERROR_CODES,
  jsonResult,
  jsonError,
  encodeMessage,
  toolTextResult,
  toolImageResult,
  MessageReader,
};
