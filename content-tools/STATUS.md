# Content tools

Host-side helpers. Not the kernel. Not a product catalog.

| Path | Role |
| --- | --- |
| `validatePack.js` | Generic pack shape checks. No Last 100 grill answers. |
| `packRegistry.js` | `listPacks()`, `getPack(id)`, `loadManifest(id)` over `games/<id>/content/manifest.json` |

The registry discovers The Last 100 and Ridge Watch. It records `playable`, `product`, and `smoke` (`purpose === "smoke-scenario"`). Last 100 is data-only, not smoke. Ridge Watch is smoke and `product: false`. Neither pack is playable.

This does not load modules into a world, import hosts, or mark SIM-09 complete.

Tests: `tests/packRegistry.test.js`.
