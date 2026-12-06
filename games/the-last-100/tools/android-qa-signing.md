# Local Android QA signing

`sign-android-qa.py` takes an existing unsigned APK and writes a signed candidate
using Android SDK apksig. The verified toolchain is Python 3.11, JDK 17 and
Android Build Tools 36.1.0. Use a standard Android debug keystore and the SHA-256
certificate fingerprint from a trusted local QA reference. The adapter takes
the APK identity from the input manifest. The caller owns package and version
checks.

```powershell
python -B games/the-last-100/tools/sign-android-qa.py `
  --build-tools $buildTools `
  --jdk-bin $jdkBin `
  --debug-keystore $debugKeystore `
  --expected-cert-sha256 $referenceCertSha256 `
  --expect-vulkan optional `
  $unsignedApk $signedCandidate
```

Use `optional` for Vulkan with an OpenGL fallback and `absent` for Compatibility.
The Vulkan path repairs and aligns the unsigned ZIP in memory and passes it to
the Java SDK bridge. Compatibility checks the original manifest and passes the
original ZIP. The target must be a new path in an existing directory on a
filesystem with hard-link support. Budget space for one signed APK alongside
the raw APK, and memory for the unsigned bytes in Python and Java.

To reproduce a Vulkan QA signature across direct exports with identical ZIP
entries and different build timestamps, pass `--normalize-zip-timestamps`.
The signing input uses 1980-01-01 at midnight for ZIP entry timestamps, and the
receipt records `normalizedZipEntryDate`. The raw APK and its hash are preserved.
The Compatibility path continues to sign the original bytes and rejects this
option. Reproducing a signed APK also requires the same entry order, payloads,
toolchain and signing key.

The adapter checks the reference certificate, APK Signature Schemes v2 and v3,
16 KiB native alignment via SDK `zipalign`, the Vulkan policy via SDK `aapt2`,
and the manifest hash after signing. It prints a JSON receipt with the raw,
signing-input, manifest, signed APK, certificate and SDK tool hashes. It exposes
the output path only after these checks pass. The caller can persist the JSON
with its export receipt.

The rights-audit wrapper `export-asset-audit.ps1` runs the unsigned export
with its existing arguments. To also sign a Vulkan audit APK, supply
`-SignedOutputApk`, `-BuildTools`, `-JdkBin`, `-DebugKeystore` and
`-ExpectedCertSha256`. The output paths must be distinct. The wrapper keeps
the raw APK and its `.build-inputs.json` receipt, then audits the signed
candidate for held assets before publishing it with its own `.signing.json`
receipt. Pass `-VersionCode 5` (or the next QA version code) to override only
the effective isolated export preset. The wrapper restores the original preset
and records the effective value as `presetVersionCode` in the build-input
receipt. In signed mode with an explicit version, publication also requires the
actual manifest to match the audit package and typed versionCode. The signing
receipt records the verified `androidPackage` and `androidVersionCode`. The signing receipt links the raw APK hash and the SHA-256 of the
raw build-input receipt. If signing fails, the verified raw pair remains
available. Use `-NormalizeZipTimestamps` with the signed wrapper to select the
same optional normalization.

For other QA wrappers, call the adapter after the raw Godot export and before
package, version and content checks. Pass a scratch candidate path and publish
the candidate and receipts once those checks succeed.

To run the small integration fixture, set `TEST_ANDROID_BUILD_TOOLS` and
`TEST_ANDROID_JDK_BIN` to the SDK and JDK directories and run
`python -B -m unittest discover -s games/the-last-100/tools -p test_android_sign_qa.py`.
The fixture generates a disposable debug keystore and signs tiny test ZIPs.
