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

## Verified on device (2026-12-02)

Flow: **Main menu → Crew builder → Bunker cutaway** (landscape taps).

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold card; Intro / Next — Crew builder |
| Crew builder | Unbound shell; Add generalist/expert disabled; JS bridge missing |
| Bunker cutaway | Orthographic modular rooms (no Label3D PLACEHOLDER captions); HUD chips Food 16 / Water 16 / Air 0 / Power 72 / Gold 60 from checked-in Slice A host report; alert `room.ventilation power dark`; Pause/1x disabled (no sidecar on device) |

Intro/attack `VideoStreamPlayer` nodes now point at Theora `.ogv` copies. That APK export was not re-run. Script parse warnings on `network_overlay.gd` / `crew_accept_stub.gd` did not block the earlier APK.

## Honest limits

- No live kernel tick on device. The desktop sidecar cannot run on Android.
- The phone does not run Node. The APK shows the checked-in stub unless `data/live/` was written on the desktop and then packed by a new export. That packed file is still frozen. It is not a device-side host.
- Desktop live demo: `node scripts/last100-sidecar.js`, then open the Godot project (see `DESKTOP_SIDECAR.md`). Static file refresh only: `node scripts/export-last100-host.js`.
- Cutaway camera: one-finger drag pans; pinch zooms. Desktop keeps WASD/arrows, wheel, and middle/right-drag.
- Battery was ~24% during first probe; keep the phone charged for longer soak taps.
