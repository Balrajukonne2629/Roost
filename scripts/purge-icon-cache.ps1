# Stop application and explorer
Stop-Process -Name roost-desktop -Force -ErrorAction SilentlyContinue
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1500

# Remove IconCache.db
$iconCache = "$env:LOCALAPPDATA\IconCache.db"
if (Test-Path $iconCache) {
    Remove-Item -Path $iconCache -Force -ErrorAction SilentlyContinue
}

# Remove Explorer iconcache_*.db and thumbcache_*.db
$explorerCache = "$env:LOCALAPPDATA\Microsoft\Windows\Explorer"
if (Test-Path $explorerCache) {
    Get-ChildItem -Path $explorerCache -Filter "iconcache_*.db" -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    Get-ChildItem -Path $explorerCache -Filter "thumbcache_*.db" -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
}

# Restart explorer
Start-Process explorer.exe
Start-Sleep -Milliseconds 2000
Write-Host "Windows Explorer restarted with fresh icon cache."
