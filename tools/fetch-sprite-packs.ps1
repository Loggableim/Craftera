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
  }
  # Impact Sounds: metadata-only stub under sprites/kenney/impact-sounds/ (fetch audio from https://kenney.nl/assets/impact-sounds)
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
Write-Host "Curated vendored copies live under runtime/assets/sprites/{characters,props,ui,effects,kenney}/ and runtime/assets/models/kenney/ — merge manually after review."
Write-Host "Blocked / not automated: SpriteCanvas free ZIPs (no stable card-free direct URL); Kenney Impact Sounds audio (metadata stub only)."
