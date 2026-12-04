'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const runNpm = require('./runNpm');
const manifest = require('./manifest.json');

function copy(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

function build(outDir) {
  const destination = fs.realpathSync(outDir);
  const simulation = path.dirname(__dirname);
  const repo = fs.realpathSync(path.dirname(simulation));
  const relative = path.relative(repo, destination);
  if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)) {
    throw new Error('Output directory must be outside the repository');
  }
  const stage = fs.mkdtempSync(path.join(destination, '.craftera-simulation-'));
  try {
    const pack = path.join(stage, 'package');
    fs.mkdirSync(pack);
    for (const entry of fs.readdirSync(path.join(simulation, 'kernel'), { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.js')) {
        copy(path.join(simulation, 'kernel', entry.name), path.join(pack, 'simulation', 'kernel', entry.name));
      }
    }
    for (const file of ['contract.js', 'harness/liveReport.js', 'harness/demoReport.js']) {
      copy(path.join(simulation, file), path.join(pack, 'simulation', file));
    }
    for (const file of ['ids.js', 'persistence.js', 'liveReport.js']) {
      copy(path.join(__dirname, 'api', file), path.join(pack, 'api', file));
    }
    copy(path.join(__dirname, 'README.md'), path.join(pack, 'README.md'));
    fs.writeFileSync(path.join(pack, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    const [report] = JSON.parse(runNpm([
      'pack', '--json', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
      '--cache', path.join(stage, 'cache'),
      '--pack-destination', stage,
    ], pack));
    const file = path.join(destination, report.filename);
    fs.copyFileSync(path.join(stage, report.filename), file, fs.constants.COPYFILE_EXCL);
    return {
      name: manifest.name,
      version: manifest.version,
      file,
      sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
      integrity: report.integrity,
    };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    const [option, destination, extra] = process.argv.slice(2);
    if (option !== '--out' || !destination || extra !== undefined) {
      throw new Error('Usage: node simulation/package/build.js --out <existing directory outside checkout>');
    }
    console.log(JSON.stringify(build(destination)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
