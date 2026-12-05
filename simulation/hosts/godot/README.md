# Craftera Godot 4 In-Process QuickJS Host (`UB-009` / `ADR-SIM-002`)

This directory implements the host-agnostic single-bundle packager, JSON bridge
contract, and thin `craftera-quickjs` C++/C99 GDExtension scaffold required to
run the authoritative Craftera JavaScript simulation kernel **in-process inside
Godot 4** without a Node.js subprocess and without porting rules to GDScript.

## Why QuickJS-NG (`C99`, Zero JIT)?

| Platform | Constraint | QuickJS-NG Fit |
| --- | --- | --- |
| **iOS / iPadOS (App Store)** | Strict W^X — runtime JIT compilation is forbidden | Pure C99 ES2023 interpreter, **zero JIT**, links statically into `.xcframework` |
| **Xbox Series X\|S / One (GDK)** | No Node subprocess, strict memory/JIT certification rules | Pure C99, **zero JIT**, ~1–3 MiB footprint, compiles with MSVC GDK |
| **Android (APK / AAB)** | No Node subprocess, offline-first authority required | Cross-compiles cleanly with Android NDK (`arm64-v8a`, `x86_64`) |
| **Windows / Linux / macOS** | Optional offline release parity with desktop sidecar | Same binary ABI and identical `stateHash` / `saveJson` as Node |

## Golden Architecture Rule

- **One authoritative simulation:** `simulation/kernel/*.js` (and optional
  pure-JS game packs bundled alongside it).
- **Zero rules in C++ or GDScript:** `CrafteraJsRuntime` owns only the
  sandboxed QuickJS-NG runtime (built with `QJS_BUILD_LIBC=OFF` — no `os`,
  `std`, filesystem, or network APIs) and forwards UTF-8 JSON payloads to
  `globalThis.CrafteraHost.call(method, argJson)`.

## Files

```text
simulation/hosts/godot/
├── hostContract.js              # Pure ES2020 JSON bridge (runs identically in QuickJS & Node)
├── bundleKernel.js              # Zero-dependency deterministic single-file bundler + CLI
├── README.md                    # This guide
└── gdextension/
    ├── CMakeLists.txt           # CMake build for quickjs-ng (v0.18.0) + godot-cpp (godot-4.5-stable)
    ├── craftera_quickjs.gdextension
    └── src/
        ├── craftera_js_runtime.hpp
        ├── craftera_js_runtime.cpp
        └── register_types.cpp
```

## 1. Deterministic Single-File Bundling

Generate a standalone ES2020 kernel bundle with zero Node.js builtins:

```bash
node simulation/hosts/godot/bundleKernel.js --out build/craftera-kernel.bundle.js --json
```

Bundle the kernel together with a game's pure-JS rule modules and JSON content
packs (e.g. a game's `rules/` and `content/` directories plus a thin entry file
that calls `globalThis.CrafteraHost.registerApp({ ... })`):

```bash
node simulation/hosts/godot/bundleKernel.js \
  --out build/my-game.bundle.js \
  --extra-dir rules=./path/to/game/rules \
  --extra-dir content=./path/to/game/content \
  --alias "../../vendor/craftera/simulation/kernel=simulation/kernel/index.js" \
  --entry rules/godotEntry.js \
  --json
```

The bundler enforces:
- **Zero Node.js builtins:** any `require('fs')`, `require('node:crypto')`,
  `require('path')`, etc. inside bundled modules fails at build time.
- **Byte-for-byte determinism:** LF line endings, lexicographically sorted
  module IDs, no timestamps, and no absolute host paths in the generated script.

## 2. JSON Host Contract (`hostContract.js`)

Evaluating the generated bundle mounts `globalThis.CrafteraHost` (plus frozen
`globalThis.CrafteraKernel` and `globalThis.CrafteraBundleMeta`).

### Direct JavaScript Methods

| Method | Input | Return |
| --- | --- | --- |
| `create(seedJson)` | `""`, `'7'`, `'"alpha"'`, or `'{"seed":7}'` | Canonical JSON `{ idStrategy, schemaVersion, stateHash, tick }` |
| `load(saveJson)` | Canonical save JSON string | Canonical JSON `{ idStrategy, schemaVersion, stateHash, tick }` |
| `apply(commandsJson)` | JSON array of kernel commands | Canonical JSON `{ events, stateHash, tick }` |
| `applyEnvelope(envelopeJson)` | JSON command envelope (`contract: 1`) | Canonical JSON `{ events, stateHash, tick }` |
| `stateHash()` | — | 64-char lowercase SHA-256 hex string |
| `saveJson()` | — | Exact canonical save JSON string |
| `exportStateJson()` | — | Exact canonical state JSON string |
| `snapshotJson()` | — | Exact canonical snapshot JSON string |
| `tick()` | — | Non-negative integer tick |
| `info()` | — | Canonical host metadata JSON |
| `reset()` | — | `'{"ok":true}'` |

### Unified Native Bridge (`call(method, argJson)`)

`CrafteraJsRuntime.call_host(method, arg_json)` invokes
`globalThis.CrafteraHost.call(method, argJson)` and always receives a UTF-8
JSON envelope:

```json
{"ok":true,"result":"<value>"}
```
or on error (without mutating authoritative world state):
```json
{"ok":false,"error":{"code":"tick-mismatch","message":"..."}}
```

Game packs can register additional game-level handlers via
`CrafteraHost.registerHandler(name, fn)` / `CrafteraHost.registerApp(map)` and
call them from GDScript via `runtime.call_host("app:<name>", payload_json)`
without recompiling the native GDExtension binary.

## 3. GDScript Usage (`CrafteraJsRuntime`)

```gdscript
if ClassDB.class_exists(&"CrafteraJsRuntime"):
    var rt = ClassDB.instantiate(&"CrafteraJsRuntime")
    assert(rt.load_bundle_file("res://bin/craftera-kernel.bundle.js"))
    var created: Dictionary = JSON.parse_string(rt.call_host("create", "{\"seed\":7}"))
    var stepped: Dictionary = JSON.parse_string(rt.call_host("apply", "[{\"type\":\"advance\",\"payload\":{\"ticks\":3}}]"))
    var hash_res: Dictionary = JSON.parse_string(rt.call_host("stateHash", ""))
    var save_res: Dictionary = JSON.parse_string(rt.call_host("saveJson", ""))
```

Exposed methods on `CrafteraJsRuntime` (`RefCounted`):
- `load_bundle(bundle_js: String, filename: String = "craftera-bundle.js") -> bool`
- `load_bundle_file(resource_path: String) -> bool`
- `is_loaded() -> bool`
- `eval_json(expression: String) -> String`
- `call_host(method: String, arg_json: String = "") -> String`
- `reset() -> void`
- `run_gc() -> void`
- `get_last_error() -> String`
- `get_engine_info() -> Dictionary`
- `memory_limit_bytes: int` (default `64 MiB`), `max_stack_bytes: int` (default `2 MiB`)

## 4. Building the Native GDExtension (`CMake`)

### Desktop (Windows MSVC / Linux / macOS)

```bash
cmake -S simulation/hosts/godot/gdextension -B build/godot-quickjs \
  -DCMAKE_BUILD_TYPE=Release \
  -DGODOTCPP_TARGET=template_release
cmake --build build/godot-quickjs --target craftera_quickjs --config Release --parallel
```

To use pre-checked-out local dependencies offline (no network fetch):

```bash
cmake -S simulation/hosts/godot/gdextension -B build/godot-quickjs \
  -DCRAFTERA_QUICKJS_DIR=/path/to/quickjs-ng \
  -DCRAFTERA_GODOT_CPP_DIR=/path/to/godot-cpp \
  -DGODOTCPP_TARGET=template_debug
```

To target a custom Godot 4.x API dump (e.g. Godot 4.7.1):

```bash
godot --headless --dump-extension-api
cmake -S simulation/hosts/godot/gdextension -B build/godot-quickjs \
  -DGODOTCPP_CUSTOM_API_FILE="$PWD/extension_api.json"
```

### Android (`arm64-v8a` / `x86_64`)

```bash
cmake -S simulation/hosts/godot/gdextension -B build/android-arm64 \
  -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK_HOME/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a \
  -DANDROID_PLATFORM=android-24 \
  -DCMAKE_BUILD_TYPE=Release \
  -DGODOTCPP_TARGET=template_release
cmake --build build/android-arm64 --target craftera_quickjs --parallel
```

### iOS (Static `.xcframework`, Zero JIT)

```bash
# Device (arm64) + Simulator (arm64), then wrap with xcodebuild -create-xcframework
cmake -S simulation/hosts/godot/gdextension -B build/ios-device \
  -G Xcode \
  -DCMAKE_SYSTEM_NAME=iOS \
  -DCMAKE_OSX_ARCHITECTURES=arm64 \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0 \
  -DCMAKE_XCODE_ATTRIBUTE_CODE_SIGNING_ALLOWED=NO \
  -DCRAFTERA_BUILD_STATIC=ON \
  -DGODOTCPP_TARGET=template_release
cmake --build build/ios-device --target craftera_quickjs --config Release
```

### Xbox (GDK / W4 Console Export Templates)

Compile the same `CMakeLists.txt` target with the Xbox GDK MSVC toolchain
(`QJS_BUILD_LIBC=OFF`, zero JIT). No platform-specific JS runtime changes are
required because QuickJS-NG executes purely as interpreted C99.

## 5. Verification Status & Honest Toolchain Record

- **Verified locally & in CI via `npm test` (`tests/godotJsHostContract.test.js`):**
  - Bundler produces a deterministic pure-ES2020 single file (`195,277` bytes,
    25 modules, SHA-256 `100134fe0407afade47acf42509e64eb2c7d916a7a02805da0d9878b9c8da96d`)
    with zero Node builtins (`require`, `process`, `Buffer`, `fs`, `crypto`, etc.).
  - Executing the generated bundle inside an isolated `node:vm` sandbox (with
    no Node globals) produces **bit-identical `stateHash` and `saveJson`** to
    the reference Node.js kernel across multi-tick command batches, command
    envelopes, error rollbacks, save/load roundtrips, and bundled game rule
    modules + JSON content packs.
- **Verified native multi-platform builds on GitHub Actions (`.github/workflows/godot-quickjs.yml`, Run `47563216608` — 9/9 jobs green):**
  - Windows `x86_64` (`template_debug` + `template_release`, release DLL `1.42 MiB` / `1,487,872` bytes, static `/MT` CRT)
  - Linux `x86_64` (`template_debug` + `template_release`)
  - macOS Universal (`arm64` + `x86_64`, `template_release`)
  - Android NDK (`arm64-v8a` + `x86_64`, `template_release`)
  - iOS Static Zero-JIT `.xcframework` (Device `arm64` + Simulator `arm64`, merged with `libtool`)
- **Verified live inside `Godot_v4.7.1-stable_win64_console.exe --headless` (using the CI-built Windows GDExtension DLL + `craftera-kernel.bundle.js`):**
  - `ClassDB.class_exists(&"CrafteraJsRuntime") == true`
  - `engine = "quickjs-ng"`, `jit = false`, `sandboxed = true`, `loaded = true`
  - Bit-exact `stateHash` and `saveJson` (`1,667` bytes on seed `7`, `byteForByteIdentical === true`, `loadedHashMatchesNode === true`) across seeds `7`, `42`, and `"harbor-city-seed-alpha"` with zero Node subprocess.
- **Local Windows developer host note (recorded 2026-12-05):**
  - Available locally: `node` v22.22.3, `python` 3.11, `Godot_v4.7.1-stable_win64_console.exe` (`4.7.1.stable.official.a13da4feb`).
  - Not installed locally: `cl` (Visual Studio C++ Build Tools), `clang`, `gcc`, `cmake`, `ninja`, `scons`; native binaries were therefore compiled on GitHub Actions and verified locally in Godot 4.7.1 headless.
  - Real on-device Android APK / iOS IPA / Xbox GDK runtime checks remain the final device-level gate (`ADR-SIM-002`).
