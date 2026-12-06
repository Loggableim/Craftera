# Kenney character subset (CC0) — founding crew / bunker stand-ins

- **License:** Creative Commons Zero v1.0 (see `License.txt`)
- **Author:** Kenney (www.kenney.nl)
- **Upstream:** `runtime/assets/sprites/characters/kenney-toon` + `kenney-platformer`
- **OGA:** https://opengameart.org/content/toon-characters-1 · https://opengameart.org/content/platformer-characters-1-5-characters
- **Curated here:** idle / walk / hold / work poses for male+female toon + adventurer/player/soldier platformer
- **Wired:** `scripts/bewohner_portrait.gd` → crew builder portraits, Bewohner preview, bunker strip + Sprite3D stand-ins
- **Omitted:** HD parts, limb packs, full pose dumps, KayKit Adventurers GLB (~3.5 MB each — too heavy for Slice A APK)

## Walk-frame provenance

- **Platformer Characters 1:** `platformer/{adventurer,soldier,player}_walk{1,2}.png` are byte-identical copies of `runtime/assets/sprites/characters/kenney-platformer/{adventurer,soldier,player}/<family>_walk{1,2}.png`, respectively. Kenney, CC0 1.0; see `runtime/assets/sprites/characters/kenney-platformer/License.txt` and `SOURCE.md`.
- **Toon Characters 1:** `toon/female_walk.png` and `toon/female_walk1.png` are byte-identical copies of `runtime/assets/sprites/characters/kenney-toon/female_adventurer/poses/character_femaleAdventurer_walk0.png` and `character_femaleAdventurer_walk1.png`, respectively. Kenney, CC0 1.0; see `runtime/assets/sprites/characters/kenney-toon/License.txt` and `SOURCE.md`. The adjacent `License.txt` in this Godot subset names the platformer pack; the separate Toon license is at the runtime path above.
