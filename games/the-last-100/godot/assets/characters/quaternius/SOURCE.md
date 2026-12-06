# Unarmed crew worker rig

The original Sam model and animation were created by Quaternius and published in the [Zombie Apocalypse Kit](https://quaternius.com/packs/zombieapocalypsekit.html) under CC0 1.0. The source GLB is preserved as `runtime/assets/models/quaternius/zombie-apocalypse-kit/characters/Characters_Sam_SingleWeapon.glb`, SHA-256 `c1e0a69e053e663b9609bc18bdabbc978af5c76a74c8c9c02e2072b0fe50eaeb`.

`crew-worker.glb` retains Sam's mesh, skeleton, embedded texture and the original Idle and Walk clips. The second mesh was removed, along with its scene attachment, the other clips and their unused accessors and binary buffer views. No new texture or third-party source is included. Result SHA-256 `bf51181047750a6ae294c17203814f8220eda7c83f55601e3dfde02aa68eb43b`.

Debug preview for one resident via `-- --crew-rig-preview=<resident-id>`. The rig uses the resident's existing motion and facing from horizontal displacement. The game builds a separate two-handed work gesture from the standing pose, keeping the leg joints still and following the existing active-post phase. Physical prop contact, station-specific variants, final character looks and device performance remain outside this preview.
