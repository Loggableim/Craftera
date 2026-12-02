#Requires -Version 5.1
<#
.SYNOPSIS
  Repo-root wrapper for The Last 100 Android device deploy.
  Canonical implementation: games/the-last-100/tools/android-deploy.ps1
#>
[CmdletBinding()]
param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [object[]]$Remaining
)

$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot '..\games\the-last-100\tools\android-deploy.ps1'
$script = (Resolve-Path -LiteralPath $script).Path
& $script @Remaining
exit $LASTEXITCODE
