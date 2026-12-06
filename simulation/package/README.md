# Craftera simulation package

Build the local npm candidate with Node 18 or newer and npm. From the Craftera repository, run `node simulation/package/build.js --out <existing-directory-outside-checkout>`. The build packs offline, records the tarball path, SHA-256 and npm integrity, and refuses to replace an existing tarball. Change the version in manifest.json for each distinct published artifact.

Run `node --test simulation/package/package.test.js` to build twice, compare SHA-256 values and install in an isolated offline consumer. Keep Node/npm versions fixed when comparing tarball bytes.

To reproduce a local consumer, keep the versioned tarball alongside the consumer directory. In that directory, initialize npm and pin the artifact by its relative path.

```sh
npm init -y
npm install --offline --ignore-scripts --no-audit --no-fund --save-exact ../craftera-simulation-0.2.3.tgz
npm ci --offline --ignore-scripts --no-audit --no-fund
node -e "console.log(require('@craftera/simulation').createKernel().stateHash())"
```

Keep the tarball and its SHA-256 with the consumer's package.json and package-lock.json. To restore the consumer from those three files, put them back in the same relative layout and run the `npm ci` command.

## Start a game with your own content

Save this example as `glasshouse.cjs` in the consumer and run `node glasshouse.cjs`. The game defines its resource and opening stock, then initializes the world through commands. Use the ID from the `entity-created` event when opening the inventory.

<!-- independent-content-example -->
```js
const assert = require('node:assert/strict');
const {
  createKernel, createReplayLog, loadKernel, loadSnapshot, replayLog,
} = require('@craftera/simulation');
const { createCommandEnvelope, createSnapshotEnvelope } = require('@craftera/simulation/contract');

const seed = 'glasshouse-1';
const content = { resource: { name: 'cuttings', unit: 'count' }, openingStock: 5 };
const { name: resource } = content.resource;
const kernel = createKernel({ seed });
const bootstrap = [
  { type: 'define-resource', payload: content.resource },
  { type: 'create-entity', payload: { components: { label: 'seed tray' } } },
];
const events = kernel.applyEnvelope(createCommandEnvelope(kernel.tick, bootstrap));
const { entityId: id } = events.find((event) => event.type === 'entity-created');
const stock = [
  { type: 'open-inventory', payload: { id } },
  { type: 'produce', payload: { id, resource, amount: content.openingStock } },
];
kernel.applyEnvelope(createCommandEnvelope(kernel.tick, stock));

const save = kernel.saveJson();
const restored = loadKernel(save);
const fromSnapshot = loadSnapshot(createSnapshotEnvelope(kernel.snapshot()));
assert.equal(fromSnapshot.saveJson(), save);

const next = [
  { type: 'consume', payload: { id, resource, amount: 2 } },
  { type: 'advance', payload: { ticks: 3 } },
  { type: 'draw-random', payload: { count: 1 } },
];
const [consumed] = restored.applyEnvelope(createCommandEnvelope(restored.tick, next));
assert.equal(consumed.balance, 3);
assert.equal(restored.tick, 3);
fromSnapshot.apply(next);

const log = createReplayLog(seed, [bootstrap, stock, next]);
const hash = restored.stateHash();
assert.equal(fromSnapshot.stateHash(), hash);
assert.equal(replayLog(JSON.stringify(log)).stateHash(), hash);
console.log(hash);
```

The last line is `f2071ed9ec8a765bcdbc85cecc5db7382832d3611dc5449ee07dc87bab19e3d6`. The save holds the state at the end of setup. The replay starts from the seed and includes the setup batches in their original order.

| Import | Supported API |
| --- | --- |
| `@craftera/simulation`, `@craftera/simulation/kernel` | `createKernel`, `loadKernel`, `loadSnapshot`, `replay`, `replayLog`, `createReplayLog`, `canonicalJson`, `sha256Hex`, `nextUint32`, `KernelError`, `SCHEMA_VERSION`, `ID_STRATEGY`, `RNG_ALGORITHM`, `STATE_FIELDS`, `COMMAND_TYPES`, `SAVE_FORMAT` |
| `@craftera/simulation/contract` | Command, query, snapshot and error envelope constructors, host role validation and the constants exported by simulation/contract.js |
| `@craftera/simulation/kernel/ids` | `formatEntityId` for the game's authoritative arrival planner |
| `@craftera/simulation/kernel/persistence` | `createSaveDocument` for test fixtures that need to rebuild a canonical save and hash |
| `@craftera/simulation/harness/liveReport` | `writeSeededHostReport({ seed, outDir })` for the game's bridge smoke. Callers must supply the output directory. |

The package has no npm runtime dependencies. The full harness and Demo Outpost stay in the Craftera checkout. Game code, Godot, APK tools and device validation are outside this package.

The command contract and kernel save/replay format are both at version 1. The kernel state schema is at version 8. Save creation and loading require the entity and record allocation counters to match the creation events in the journal, including allocations for IDs that have since been removed. Game-side checkpoint and live HTTP snapshot compatibility remain the game host's responsibility.

Replay log creation accepts the same seeds as kernel creation and direct replay: safe integers or well-formed non-empty strings up to 1024 UTF-16 code units. An undefined seed or negative zero is recorded as `0`.

Envelope ticks must be non-negative safe integers. Command envelopes require a command at every index. An empty command batch at the current tick leaves the kernel unchanged.

To resume an authoritative kernel snapshot, pass the envelope from `createSnapshotEnvelope(kernel.snapshot())` to `loadSnapshot` as an object or JSON string. It returns a separate kernel after checking the original state hash, envelope tick and full event journal. Keep using `loadKernel` for saves. `createSaveDocument` computes a fresh hash for fixture state.

Save creation and both restore paths reject an all-zero xoshiro128** state, which would otherwise permanently return zero on every draw.
