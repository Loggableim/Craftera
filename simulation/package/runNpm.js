'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function findWindowsNpm() {
  const found = spawnSync('where.exe', ['npm.cmd'], { encoding: 'utf8' });
  const commands = [
    path.join(path.dirname(process.execPath), 'npm.cmd'),
    ...(found.stdout || '').split(/\r?\n/).filter(Boolean),
  ];
  for (const command of commands) {
    const cli = path.join(path.dirname(command), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (fs.existsSync(cli)) return cli;
  }
  throw new Error('npm-cli.js not found. Use an npm installation beside Node or set npm_execpath.');
}

function runNpm(args, cwd) {
  const cli = process.env.npm_execpath || (process.platform === 'win32' ? findWindowsNpm() : null);
  const result = cli
    ? spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
    : spawnSync('npm', args, { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.stdout.trim() || 'npm failed');
  return result.stdout.trim();
}

module.exports = runNpm;
