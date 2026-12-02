# Re-download free CC0 packs recorded in the sprite library catalog.
# Does not purchase anything. Writes ZIPs under %TEMP%\craftera-sprites then
# leaves extraction/curation to maintainers (vendored tree is already curated).

$ErrorActionPreference = 'Stop'
$tmp = Join-Path $env:TEMP 'craftera-sprites'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$downloads = @(
  @{
    Id = 'rgsdev-square'
    Url = 'https://opengameart.org/sites/default/files/square_characters_animated_8_directions_top_down_free_cc0.zip'
    Out = 'rgsdev-square.zip'
  },
  @{
    Id = 'kenney-platformer'
    Url = 'https://opengameart.org/sites/default/files/kenney_platformerCharacters.zip'
    Out = 'kenney-platformer.zip'
  },
  @{
    Id = 'kenney-toon'
    Url = 'https://opengameart.org/sites/default/files/kenney_toonCharacters1.zip'
    Out = 'kenney-toon.zip'
  },
  @{
    Id = 'fry-hero'
    Url = 'https://opengameart.org/sites/default/files/player.png'
    Out = 'fry-player.png'
  },
  @{
    Id = 'fry-hero-full'
    Url = 'https://opengameart.org/sites/default/files/player_full_animation.png'
    Out = 'fry-full.png'
  },
  @{
    Id = 'tbbk-hero-swordsman'
    Url = 'https://opengameart.org/sites/default/files/hero_swordsman.zip'
    Out = 'hero-swordsman.zip'
  },
  # Props / UI / effects (curated subsets vendored under props/, ui/, effects/)
  @{
    Id = 'kenney-game-icons'
    Url = 'https://opengameart.org/sites/default/files/Kenney_gameIcons.zip'
    Out = 'Kenney_gameIcons.zip'
  },
  @{
    Id = 'kenney-game-icons-expansion'
    Url = 'https://opengameart.org/sites/default/files/Game%20icons%20expansion.zip'
    Out = 'Game_icons_expansion.zip'
  },
  @{
    Id = 'kenney-particle-pack'
    Url = 'https://opengameart.org/sites/default/files/kenney_particlePack.zip'
    Out = 'kenney_particlePack.zip'
  },
  @{
    Id = 'kenney-smoke-particles'
    Url = 'https://opengameart.org/sites/default/files/smokeParticleAssets.zip'
    Out = 'smokeParticleAssets.zip'
  },
  @{
    Id = 'kenney-platformer-complete'
    Url = 'https://opengameart.org/sites/default/files/Platformer%20Art%20Complete%20Pack.zip'
    Out = 'Platformer_Art_Complete_Pack.zip'
  },
  @{
    Id = 'kenney-topdown-tanks'
    Url = 'https://opengameart.org/sites/default/files/Kenney_topdownTanks.zip'
    Out = 'Kenney_topdownTanks.zip'
  },
  @{
    Id = 'oga-food-ocal'
    Url = 'https://opengameart.org/sites/default/files/food-ocal.zip'
    Out = 'food-ocal.zip'
  },
  @{
    Id = 'oga-food-jetrel'
    Url = 'https://opengameart.org/sites/default/files/food-jetrel_20201222.zip'
    Out = 'food-jetrel.zip'
  },
  @{
    Id = 'oga-food-32'
    Url = 'https://opengameart.org/sites/default/files/food_32x32.zip'
    Out = 'food_32x32.zip'
  },
  @{
    Id = 'idylwild-inventory'
    Url = 'https://opengameart.org/sites/default/files/idylwilds_inventory.zip'
    Out = 'idylwilds_inventory.zip'
  },
  # Kenney loot packs (vendored under sprites/kenney/ and models/kenney/)
  @{
    Id = 'kenney-factory-kit'
    Url = 'https://opengameart.org/sites/default/files/kenney_factory-kit_3.0.zip'
    Out = 'kenney_factory-kit_3.0.zip'
  },
  @{
    Id = 'kenney-modular-space-kit'
    Url = 'https://opengameart.org/sites/default/files/kenney_modular-space-kit_1.0.zip'
    Out = 'kenney_modular-space-kit_1.0.zip'
  },
  @{
    Id = 'kenney-ui-pack'
    Url = 'https://opengameart.org/sites/default/files/kenney_ui-pack.zip'
    Out = 'kenney_ui-pack.zip'
  },
  @{
    Id = 'kenney-input-prompts'
    Url = 'https://opengameart.org/sites/default/files/kenney_input-prompts_1.zip'
    Out = 'kenney_input-prompts_1.zip'
  },
  @{
    Id = 'kenney-prototype-textures'
    Url = 'https://opengameart.org/sites/default/files/kenney_prototypeTextures.zip'
    Out = 'kenney_prototypeTextures.zip'
  },
  @{
    Id = 'kenney-nature-kit'
    Url = 'https://opengameart.org/sites/default/files/Nature%20Kit%20%282.1%29.zip'
    Out = 'Nature_Kit_2.1.zip'
  },
  # Bunker / industrial / sci-fi (curated under sprites/tiles/ and models/)
  @{
    Id = 'quaternius-scifi-standard'
    Url = 'https://opengameart.org/sites/default/files/modular_scifi_megakitstandard.zip'
    Out = 'modular_scifi_megakitstandard.zip'
  },
  @{
    Id = 'rgsdev-prototype-3d'
    Url = 'https://opengameart.org/sites/default/files/free_3d_modular_game_assets_for_prototyping.zip'
    Out = 'free_3d_modular_game_assets_for_prototyping.zip'
  },
  @{
    Id = 'kaykit-space-base-bits'
    Url = 'https://github.com/KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0/archive/refs/heads/main.zip'
    Out = 'KayKit-Space-Base-Bits.zip'
  },
  @{
    Id = 'rubberduck-factory-tileset'
    Url = 'https://opengameart.org/sites/default/files/factory_tileset.png'
    Out = 'factory_tileset.png'
  },
  @{
    Id = 'spring-industrial-mine'
    Url = 'https://opengameart.org/sites/default/files/mine_0.png'
    Out = 'mine.png'
  },
  @{
    Id = 'tebruno-industrial-tilepack'
    Url = 'https://opengameart.org/sites/default/files/Industrial-TileSheet.png'
    Out = 'Industrial-TileSheet.png'
  },
  @{
    Id = 'kenney-roguelike-cave'
    Url = 'https://opengameart.org/sites/default/files/Roguelike%20Cave%20pack.zip'
    Out = 'Roguelike_Cave_pack.zip'
  },
  @{
    Id = 'kenney-platformer-industrial'
    Url = 'https://opengameart.org/sites/default/files/kenney_platformerPack_industrial.zip'
    Out = 'kenney_platformerPack_industrial.zip'
  },
  @{
    Id = 'fuzzywuzzie-bunker-office'
    Url = 'https://opengameart.org/sites/default/files/tiles_10.png'
    Out = 'fuzzywuzzie_bunker_tiles.png'
  },
  @{
    Id = 'coldcoffee-factory'
    Url = 'https://opengameart.org/sites/default/files/usine_tilesetv3_5.png'
    Out = 'coldcoffee_usine_tileset.png'
  },
  # OGA bulk CC0 loot (vendored under sprites/oga/<pack-id>/)
  # Note: kenney_ui-pack.zip already listed above as kenney-ui-pack (also under sprites/kenney/)
  @{
    Id = 'oga-kenney-tiny-dungeon'
    Url = 'https://opengameart.org/sites/default/files/kenney_tinydungeon.zip'
    Out = 'kenney_tinydungeon.zip'
  },
  @{
    Id = 'oga-owlish-rpg-ui'
    Url = 'https://opengameart.org/sites/default/files/RPG_Icons_Pack_OwlishMedia.zip'
    Out = 'RPG_Icons_Pack_OwlishMedia.zip'
  },
  @{
    Id = 'oga-codemanu-pixel-fx'
    Url = 'https://opengameart.org/sites/default/files/Free%20Pixel%20Effects%20Pack.zip'
    Out = 'Free_Pixel_Effects_Pack.zip'
  },
  @{
    Id = 'oga-kit-rpg-items'
    Url = 'https://opengameart.org/sites/default/files/rpg_inventory.zip'
    Out = 'rpg_inventory.zip'
  },
  @{
    Id = 'oga-tinyrpg-font-kit'
    Url = 'https://opengameart.org/sites/default/files/tinyrpg_fontkit02_v1_0.zip'
    Out = 'tinyrpg_fontkit02_v1_0.zip'
  },
  @{
    Id = 'oga-buch-ui-pieces'
    Url = 'https://opengameart.org/sites/default/files/ui.png'
    Out = 'buch_ui.png'
  },
  @{
    Id = 'oga-buch-ui-pieces-upscaled'
    Url = 'https://opengameart.org/sites/default/files/ui_upscaled.png'
    Out = 'buch_ui_upscaled.png'
  },
  @{
    Id = 'oga-blarumyrran-chests-32'
    Url = 'https://opengameart.org/sites/default/files/chests_32x32.png'
    Out = 'chests_32x32.png'
  },
  @{
    Id = 'oga-blarumyrran-chests-16'
    Url = 'https://opengameart.org/sites/default/files/chests_16x16_0.png'
    Out = 'chests_16x16_0.png'
  },
  @{
    Id = 'oga-bonsai-gold-treasure'
    Url = 'https://opengameart.org/sites/default/files/gold_treasure_icons_16x16.zip'
    Out = 'gold_treasure_icons_16x16.zip'
  },
  @{
    Id = 'oga-enyph-dungeon-32'
    Url = 'https://opengameart.org/sites/default/files/TilesDungeon.zip'
    Out = 'TilesDungeon.zip'
  },
  @{
    Id = 'oga-rubberduck-2d-fx'
    Url = 'https://opengameart.org/sites/default/files/2d-special-effects.zip'
    Out = '2d-special-effects.zip'
  },
  @{
    Id = 'oga-sevensoul-496-icons'
    Url = 'https://opengameart.org/sites/default/files/496_RPG_icons.zip'
    Out = '496_RPG_icons.zip'
  },
  @{
    Id = 'oga-puny-dungeon'
    Url = 'https://opengameart.org/sites/default/files/puny_dungeon_v1.zip'
    Out = 'puny_dungeon_v1.zip'
  },
  @{
    Id = 'oga-stealthix-16x16-icons'
    Url = 'https://opengameart.org/sites/default/files/tileset_icons.png'
    Out = 'tileset_icons.png'
  }
  # Impact Sounds: metadata-only stub under sprites/kenney/impact-sounds/ (fetch audio from https://kenney.nl/assets/impact-sounds)
  # itch.io free downloads: GiMiCkO / Omniclause / 0x72 / Atomic Realm — use PWYW "No thanks" flow; see tiles/SOURCE.md
)

foreach ($d in $downloads) {
  $dest = Join-Path $tmp $d.Out
  Write-Host "Fetching $($d.Id) ..."
  & curl.exe -L --fail --retry 3 --connect-timeout 30 --max-time 300 -o $dest $d.Url
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Failed $($d.Id) from $($d.Url)"
    continue
  }
  Write-Host ("  OK {0} bytes={1}" -f $d.Out, (Get-Item $dest).Length)
}

Write-Host ""
Write-Host "Downloads in $tmp"
Write-Host "Curated vendored copies live under runtime/assets/sprites/{characters,props,tiles,ui,effects,kenney,oga}/ and runtime/assets/models/ — merge manually after review."
Write-Host "Itch packs (GiMiCkO, Omniclause, 0x72, Atomic FREE): not automated here — use browser PWYW free download; see runtime/assets/sprites/tiles/SOURCE.md"
Write-Host "Also not automated: SpriteCanvas; Kenney Impact Sounds audio (metadata stub only)."
