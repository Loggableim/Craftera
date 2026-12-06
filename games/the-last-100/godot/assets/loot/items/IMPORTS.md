# Loot item sprites

Procedural industrial-miniature icons for the loot catalog (`content/loot-items.json`).
License: project original / CC0 (PIL compose via `_gen_item_sprites.py` — not generative-AI downloads). Ship-safe: see `assets/SHIP_EXCLUDE.md`.

- **Base icons:** `<category>/<item>.png` (64×64)
- **Condition variants:** `<category>/conditions/<item>__{poor|good|top|ultrarare}.png`
- **Atlases:** `_atlases/<category>.png` (10 icons per row)
- **Review only:** `_atlases/loot-categories-preview.jpg` is an unlinked contact sheet excluded from Android rights-audit exports.

Regenerate:

```text
python games/the-last-100/godot/assets/loot/items/_gen_item_sprites.py
```

Also mirrors into `runtime/assets/sprites/loot-items/` for other Craftera games.
