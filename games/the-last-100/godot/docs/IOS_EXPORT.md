# The Last 100 — iOS export prerequisites

Status: **blocked on macOS/Xcode.** This host is Windows. Nothing in this file
claims an iOS build or a device pass.

## Required external resources

| Resource | Why |
| --- | --- |
| macOS (current Xcode-compatible version) | Godot iOS export and Xcode build/signing |
| Xcode + Command Line Tools | `xcodebuild`, simulator/device deployment |
| Godot 4.7.1 export templates | same version as the project |
| Apple Developer account + team ID | signing/provisioning for a device build |
| Bundle identifier | e.g. `com.craftera.thelast100` (not yet registered) |
| Provisioning profile / certificates | device install and TestFlight |

## Build outline (on macOS)

```bash
# 1. Install Godot 4.7.1 and its export templates.
# 2. In the Godot editor: Project → Export → Add… → iOS.
# 3. Set the bundle id, team id, and signing options.
# 4. Export the Xcode project:
godot --headless --path games/the-last-100/godot \
  --export-debug "iOS" build/ios/the-last-100.xcodeproj
# 5. Build/run with Xcode:
xcodebuild -project build/ios/the-last-100.xcodeproj \
  -scheme "The Last 100" -configuration Debug \
  -destination 'generic/platform=iOS'
```

The exact scheme name and destination depend on the generated Xcode project.
Run on a simulator for layout smoke, then on a real device for performance and
touch verification.

## Acceptance for SIM-11 iOS

1. Debug build installs and launches on a real iPhone.
2. Menu → crew → bunker → council opens; touch targets stay usable.
3. The offline-demo stance is explicit: no live kernel on iOS until the
   bundled-host spike in `docs/adr/ADR-SIM-002-godot-kernel-authority.md`.
4. Screenshots/measurements are stored under `godot/device-captures/ios/`.
5. Release signing/TestFlight is a separate gate (SIM-12/13).

## Current blocker

No macOS/Xcode environment is available on this machine. Do not mark SIM-11
complete from a Windows export attempt.
