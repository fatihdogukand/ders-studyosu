$ErrorActionPreference = 'Stop'
$rootDir = Split-Path -Parent $PSScriptRoot
$errors = New-Object System.Collections.Generic.List[string]

$versionFile = Join-Path $rootDir 'src\version.js'
$swFile      = Join-Path $rootDir 'sw.js'
$indexFile   = Join-Path $rootDir 'index.html'

$vText  = [System.IO.File]::ReadAllText($versionFile, [System.Text.Encoding]::UTF8)
$swText = [System.IO.File]::ReadAllText($swFile, [System.Text.Encoding]::UTF8)
$idxText = [System.IO.File]::ReadAllText($indexFile, [System.Text.Encoding]::UTF8)

# 1. Surum Esitligi
$vVer  = ([regex]::Match($vText, "NE_VERSION\s*=\s*'([0-9]+\.[0-9]+\.[0-9]+)'")).Groups[1].Value
$swVer = ([regex]::Match($swText, "CACHE_VERSION\s*=\s*'([0-9]+\.[0-9]+\.[0-9]+)'")).Groups[1].Value
$titleVer = ([regex]::Match($idxText, '\(NE ([0-9]+\.[0-9]+\.[0-9]+)\)')).Groups[1].Value

if (-not $vVer) { $errors.Add('src/version.js icinde NE_VERSION bulunamadi.') }
if ($swVer -ne $vVer) { $errors.Add("sw.js CACHE_VERSION ('$swVer') != src/version.js ('$vVer')") }
if ($titleVer -ne $vVer) { $errors.Add("index.html baslik surumu ('$titleVer') != src/version.js ('$vVer')") }

# 2. Import Yollari, Yasakli on*= ve JSON.stringify(db) Denetimi
$srcJsFiles = Get-ChildItem -Path (Join-Path $rootDir 'src') -Recurse -Filter '*.js'
$workerDir = Join-Path $rootDir 'workers'
$workerJsFiles = if (Test-Path $workerDir) { Get-ChildItem -Path $workerDir -Recurse -Filter '*.js' } else { @() }
$jsFiles = @($srcJsFiles) + @($workerJsFiles)
foreach ($f in $jsFiles) {
  $txt = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
  $rel = $f.FullName.Substring($rootDir.Length + 1).Replace('\', '/')

  # Relative import check
  foreach ($m in [regex]::Matches($txt, '(?:import|export)\s+(?:[^;''"]+\s+from\s+)?[''"](\.\.?/[^''"]+)[''"]')) {
    $impPath = $m.Groups[1].Value
    $resolved = [System.IO.Path]::GetFullPath((Join-Path $f.DirectoryName $impPath))
    if (-not (Test-Path $resolved -PathType Leaf)) {
      $errors.Add("Bozuk import ($rel): $impPath")
    }
  }

  # Inline HTML on*= check (inside markup/template strings, excluding JS IDB/object callbacks like req.onsuccess =)
  if ($txt -match '(?<![.\w$])on[a-z]{2,}\s*=\s*["'']') {
    $errors.Add("Yasakli satir ici on*= bulundu: $rel")
  }

  # Full DB serialization check
  if ($txt -match 'JSON\.stringify\(\s*(?:db|store)\s*\)') {
    $errors.Add("Yasakli tam DB JSON.stringify bulundu: $rel")
  }

  # sw.js asset coverage
  $swEntry = "./$rel"
  if ($swText -notmatch [regex]::Escape($swEntry)) {
    $errors.Add("sw.js CORE_ASSETS icinde eksik modul: $swEntry")
  }
}

# index.html inline on*= check
if ($idxText -match '(?<![.\w$])on[a-z]{2,}\s*=\s*["'']') {
  $errors.Add('index.html icinde yasakli satir ici on*= bulundu.')
}

# 3. CSS & Asset coverage in sw.js
$cssFiles = Get-ChildItem -Path (Join-Path $rootDir 'src\styles') -Recurse -Filter '*.css'
foreach ($c in $cssFiles) {
  $rel = './' + $c.FullName.Substring($rootDir.Length + 1).Replace('\', '/')
  if ($swText -notmatch [regex]::Escape($rel)) {
    $errors.Add("sw.js CORE_ASSETS icinde eksik CSS: $rel")
  }
}

# 4. UTF-8 Bozuk Karakter & Karisik Satir Sonu Denetimi
$allTextFiles = Get-ChildItem -Path $rootDir -Recurse -File | Where-Object {
  $_.Extension -in @('.html', '.js', '.css', '.webmanifest', '.ps1', '.md')
}
foreach ($tf in $allTextFiles) {
  $txt = [System.IO.File]::ReadAllText($tf.FullName, [System.Text.Encoding]::UTF8)
  $rel = $tf.FullName.Substring($rootDir.Length + 1)
  if ($txt.IndexOf([char]0xFFFD) -ge 0) {
    $errors.Add("Bozuk UTF-8 karakteri (0xFFFD): $rel")
  }
  $hasCrLf = $txt.Contains("`r`n")
  $hasBareLf = $txt.Replace("`r`n", '').Contains("`n")
  if ($hasCrLf -and $hasBareLf) {
    $errors.Add("Karisik CRLF+LF satir sonu: $rel")
  }
}

if ($errors.Count -gt 0) {
  Write-Host 'NE_KONTROL_HATA:' -ForegroundColor Red
  foreach ($e in $errors) { Write-Host " - $e" -ForegroundColor Red }
  exit 1
}

$totalJsBytes = ($jsFiles | Measure-Object -Property Length -Sum).Sum
$totalJsKb = [math]::Round($totalJsBytes / 1024, 1)
Write-Host "NE_KONTROL_OK: v$vVer | $($jsFiles.Count) JS modulu ($totalJsKb KB), $($cssFiles.Count) CSS katmani, 0 hata."
