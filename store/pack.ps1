# Builds the zip to upload to the Chrome Web Store: only the files the extension runs on.
# Usage (from the link-saver folder):  powershell -ExecutionPolicy Bypass -File store\pack.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json).version
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'stash'
$zip = Join-Path $dist "stash-$version.zip"

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
$files = @('manifest.json', 'background.js', 'kinds.js', 'links.js', 'ui.js',
  'popup.html', 'popup.css', 'popup.js', 'library.html', 'library.css', 'library.js', 'base.css')
foreach ($f in $files) { Copy-Item (Join-Path $root $f) $stage }
Copy-Item (Join-Path $root 'icons') $stage -Recurse
Copy-Item (Join-Path $root 'images') $stage -Recurse

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
Remove-Item $stage -Recurse -Force
$size = [math]::Round((Get-Item $zip).Length / 1KB)
Write-Output "Built $zip ($size KB)"
