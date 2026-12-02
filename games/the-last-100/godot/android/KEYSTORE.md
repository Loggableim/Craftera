# Android debug keystore (The Last 100)

Local debug signing uses the standard Android debug keystore, **not** committed to git.

## Location

`%USERPROFILE%\craftera-tools\godot\debug.keystore`

## Create (if missing)

```powershell
$keytool = "C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot\bin\keytool.exe"
$ks = Join-Path $env:USERPROFILE "craftera-tools\godot\debug.keystore"
& $keytool -genkeypair -v `
  -keystore $ks `
  -storepass android `
  -alias androiddebugkey `
  -keypass android `
  -keyalg RSA `
  -keysize 2048 `
  -validity 10000 `
  -dname "CN=Android Debug,O=Android,C=US"
```

## Credentials

| Field | Value |
| --- | --- |
| Alias | `androiddebugkey` |
| Store password | `android` |
| Key password | `android` |

Godot EditorSettings (written by the deploy script):

- `export/android/debug_keystore` → path above
- `export/android/debug_keystore_user` → `androiddebugkey`
- `export/android/debug_keystore_pass` → `android`

Do **not** commit keystores or `.godot/export_credentials.cfg`.
