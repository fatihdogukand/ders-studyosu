param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^\d+\.\d+\.\d+$')]
  [string]$Version
)

$ErrorActionPreference = 'Stop'
$rootDir = Split-Path -Parent $PSScriptRoot
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$versionFile = Join-Path $rootDir 'src\version.js'
$swFile      = Join-Path $rootDir 'sw.js'
$indexFile   = Join-Path $rootDir 'index.html'

$vText = [System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)
$vNext = [regex]::Replace($vText, "NE_VERSION\s*=\s*'[^']+'", "NE_VERSION = '$Version'")
[System.IO.File]::WriteAllText($versionFile, $vNext, $utf8NoBom)

$swText = [System.IO.File]::ReadAllText($swFile, [System.Text.Encoding]::UTF8)
$swNext = [regex]::Replace($swText, "CACHE_VERSION\s*=\s*'[^']+'", "CACHE_VERSION = '$Version'")
[System.IO.File]::WriteAllText($swFile, $swNext, $utf8NoBom)

$idxText = [System.IO.File]::ReadAllText($indexFile, [System.Text.Encoding]::UTF8)
$idxNext = [regex]::Replace($idxText, '\(NE \d+\.\d+\.\d+\)', "(NE $Version)")
$idxNext = [regex]::Replace($idxNext, 'Neon Edition · NE \d+\.\d+\.\d+', "Neon Edition · NE $Version")
[System.IO.File]::WriteAllText($indexFile, $idxNext, $utf8NoBom)

Write-Host "NE_SURUM_OK: v$Version esitlendi."
