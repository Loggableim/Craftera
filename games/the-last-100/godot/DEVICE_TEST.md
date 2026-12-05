# Nothing Phone / ADB device test

Status date: 2026-12-02. Presentation shell only — **not** a live simulation.

## Device

| Field | Value |
| --- | --- |
| Model | Nothing Phone A059P (`AsteroidsProEEA`) |
| Serial | `00166157Q000249` |
| ABI | `arm64-v8a` |
| Android | 17 (API 37) |
| Logical landscape | `2392×1080` (`ROTATION_90`) |

ADB binary (not on PATH by default):

`C:\Users\proki\AppData\Local\Android\Sdk\platform-tools\adb.exe`

## Toolchain (local)

| Piece | Path |
| --- | --- |
| Godot 4.7.1 | `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe` |
| Export templates | `%APPDATA%\Godot\export_templates\4.7.1.stable\` |
| Debug keystore | `%USERPROFILE%\craftera-tools\godot\debug.keystore` (alias `androiddebugkey` / pass `android`) |
| JDK | `C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot\` |
| Android SDK | `C:\Users\proki\AppData\Local\Android\Sdk` |

Package id: `com.craftera.thelast100`. Launcher activity: `com.godot.game.GodotAppLauncher`.

## Deploy

From repo root (PowerShell):

```powershell
.\scripts\deploy-last100-android.ps1
```

What it does: headless Godot import → `--export-debug "Android"` → `adb install -r` → `monkey` launch → screencap into `device-captures/`.

Manual launch if install already done:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s 00166157Q000249 shell monkey -p com.craftera.thelast100 -c android.intent.category.LAUNCHER 1
```

Do **not** use `am start …/GodotApp` — that activity is not exported on this build.

## Verified on device (2026-12-02, post-embed APK)

Flow: **Main menu → Crew builder → Bunker cutaway** (landscape taps). Serial `00166157Q000249`.

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold card; Intro / Next — Crew builder |
| Crew builder | Host/crew file or embed; Accept crew disabled without desktop sidecar |
| Bunker cutaway | HUD chips **Food 16 / Water 16 / Air 0 / Power 72 / Gold 60** (not `—`); alert `room.ventilation power dark`; capture `device-captures/playtest/26_bunker.png` |

`user://hud_probe.json` after bunker open:

```text
{"air":0.0,"food":16.0,"gold":60.0,"power":72.0,"source":"host_report_stub","water":16.0}
```

Pause/1x on device = presentation clock only (not Node). Live Advance needs desktop sidecar.

## 2026-12-05 build attempt — Redmi 2201117TY (blocked by secure lock)

Device: `2201117TY` (Xiaomi/Redmi), Android 13, serial `1b456e9b`, arm64-v8a. The Nothing Phone was not connected.

| Check | Result |
| --- | --- |
| Export templates / JDK / keystore | Present |
| `android-deploy.ps1 -DeviceSerial 1b456e9b` export | **PASS** — APK 68,090,012 bytes, signed debug |
| `adb install -r` | **PASS** |
| Launch while device asleep/locked | **FAIL** — `Failed to create vulkan window`, `Unable to create DisplayServer`, then `SIGSEGV` in `VkThread` (pid died) |
| Relaunch with screen on | Process survives (`pid 19240`), Vulkan driver initializes, but the device stays on the secure keyguard (“Nur Notrufe”); no game screenshot is possible |
| Visual / layout / performance verification | **BLOCKED** — manual PIN unlock required |

The first launch crash is a real locked/sleeping-surface defect, not a missing asset. Before release, retest an unlocked launch and decide whether the Android export should fall back to `gl_compatibility` for resume/surface-loss safety. Do not claim SIM-11/device PASS from this run.

### Emulator attempts (2026-12-05, no usable visual)

| AVD | Result |
| --- | --- |
| `fictionforge-api35` (x86_64, 1080×2400, software GPU) | Booted. Temporary x86_64 APK (96,799,025 bytes) installed; Godot process stayed alive (`pid 5375`). System UI repeatedly ANR'd; game frame was black. |
| `craftera-api35` (x86_64, 1280×720, 4 cores, 2 GB) | Booted in 152 s. Vulkan/SwiftShader present failed (`VkResult error 5`) → black. Rebuilt with mobile `gl_compatibility`; Godot started and played audio, but `CanvasShaderGLES3` failed: `GL_MAX_FRAGMENT_UNIFORM_VECTORS (261)` exceeded, leaving a grey frame. |

The temporary x86_64 export flag, the `gl_compatibility` mobile renderer experiment, and all generated captures were reverted. This is not a device/emulator PASS and does not replace the locked Redmi run. A real unlocked device (or a host GPU with working Vulkan) is required for the visual flow capture.

## Honest limits

- No live kernel tick on device. The desktop sidecar cannot run on Android.
- The phone does not run Node. The APK shows the checked-in stub unless `data/live/` was written on the desktop and then packed by a new export. That packed file is still frozen. It is not a device-side host.
- Desktop live demo: `node scripts/last100-sidecar.js`, then open the Godot project (see `DESKTOP_SIDECAR.md`). Static file refresh only: `node scripts/export-last100-host.js`.
- Cutaway camera: one-finger drag pans; pinch zooms. Desktop keeps WASD/arrows, wheel, and middle/right-drag.
- Battery was ~24% during first probe; keep the phone charged for longer soak taps.
