# Hydroponics plants

Kenney Nature Kit 2.1, CC0 1.0. The original, self-contained GLBs stay in `runtime/assets/models/kenney/nature-kit/`. The license here is a byte-identical copy. [Kenney Nature Kit](https://kenney.nl/assets/nature-kit)

The model paths below are relative to the original pack directory. Dimensions are glTF X × Y × Z in metres, measured from the mesh bounds. The model bases sit 0.05 m below their scene origins.

| File in source pack | Size (bytes) | Dimensions (m) | SHA-256 |
| --- | ---: | --- | --- |
| `Models/GLTF format/grass_leafs.glb` | 4,608 | 0.234 × 0.143 × 0.257 | `8bc4c0b17c2e64c34e1acbf7c4a2fd8c04cfcd7155328e61767887b2ced112c7` |
| `Models/GLTF format/grass_leafsLarge.glb` | 13,988 | 0.476 × 0.143 × 0.487 | `a68b9b3d9639afaeb4ace840d5a8e3f21ffc4e8afc1eab15566500fbb2bee3e3` |
| `Models/GLTF format/flower_yellowA.glb` | 7,120 | 0.159 × 0.193 × 0.181 | `8a3b08cd2ca411c21f9c581d5bda651d78b13c50cba45ad8fa0389398ead6d1d` |
| `License.txt` | 611 | | `cb96b75e3560ac78d7a53ce6f083f4cdb5c53faea6141b62d63458dcfe1e4b9d` |

Godot 4.7.1 decoded the three sources with `GLTFDocument` and saved their meshes and materials inside `scenes/rooms/props/hydroponics_tray_plants.tscn`. The native scene has no external GLB or texture dependencies and can load without an import cache. It is instanced in six existing trays with the model bases on the growing surface. The native scene SHA-256 is `98b09a9fb3e7efca14341e5afb5d1fd59ec5374d66886de81925d56cb2bd003d`.
