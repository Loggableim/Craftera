# Field crew art preview

Original character sheets generated with the built-in ImageGen tool for this game's internal art review. The six sprite families are expedition generalist, expedition expert, repair, grow, guard and care. Each horizontal atlas contains six 128 × 176 frames in order idle, left contact, first passing pose, right contact, second passing pose and work. A common torso origin and visible floor keep the four walk frames on one baseline. The `-mask.png` strips give skin, hair and outfit weights in red, green and blue. Godot applies the palette to all six frames together and keeps their alpha intact.

Open the existing project with `-- --crew-art-set=field` in a debug-capable Godot binary. The existing skin and hair settings apply to the masked parts. The resident ID selects one of six outfit palettes. Hair shape, accessories and the artwork in the room remain part of the underlying artwork. The atlas and mask provenance is recorded in `source.sha256.json`.

The art is under the existing `assets/characters/generated/` export hold. The visual preview is for internal review while release rights and the final character presentation are assessed.
