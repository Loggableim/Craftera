'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

test('MCP-01: ADR-MCP-001 and PERSISTENT_GOAL_MCP exist with all 20 work items', () => {
  const adrPath = path.join(ROOT, 'docs', 'adr', 'ADR-MCP-001-universal-mcp-engine.md');
  const goalPath = path.join(ROOT, 'docs', 'PERSISTENT_GOAL_MCP.md');
  const consistentPath = path.join(ROOT, 'docs', 'CONSISTENT_GOAL.md');
  const readmePath = path.join(ROOT, 'README.md');

  assert.equal(fs.existsSync(adrPath), true, 'ADR-MCP-001 must exist');
  assert.equal(fs.existsSync(goalPath), true, 'PERSISTENT_GOAL_MCP must exist');

  const adr = fs.readFileSync(adrPath, 'utf8');
  const goal = fs.readFileSync(goalPath, 'utf8');
  const consistent = fs.readFileSync(consistentPath, 'utf8');
  const readme = fs.readFileSync(readmePath, 'utf8');

  assert.match(adr, /Plan B/i);
  assert.match(adr, /MCP/i);
  assert.match(consistent, /PERSISTENT_GOAL_MCP\.md/);
  assert.match(readme, /PERSISTENT_GOAL_MCP\.md/);
  assert.match(readme, /ADR-MCP-001-universal-mcp-engine\.md/);

  for (let i = 1; i <= 20; i += 1) {
    const id = `MCP-${String(i).padStart(2, '0')}`;
    assert.ok(goal.includes(`| \`${id}\` |`), `PERSISTENT_GOAL_MCP must include ${id}`);
  }
});
