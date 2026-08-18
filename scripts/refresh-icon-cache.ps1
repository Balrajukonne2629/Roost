$sh = New-Object -ComObject WScript.Shell
$shortcutPath = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Roost.lnk"
if (Test-Path $shortcutPath) {
    $lnk = $sh.CreateShortcut($shortcutPath)
    $lnk.TargetPath = "$env:LOCALAPPDATA\Roost\roost-desktop.exe"
    $lnk.WorkingDirectory = "$env:LOCALAPPDATA\Roost"
    $lnk.IconLocation = "$env:LOCALAPPDATA\Roost\roost-desktop.exe,0"
    $lnk.Description = "Roost"
    $lnk.Save()
    Write-Host "Updated Start Menu shortcut IconLocation explicitly."
}

# Also check desktop shortcut if present
$desktopShortcut = "$env:USERPROFILE\Desktop\Roost.lnk"
if (Test-Path $desktopShortcut) {
    $lnk2 = $sh.CreateShortcut($desktopShortcut)
    $lnk2.TargetPath = "$env:LOCALAPPDATA\Roost\roost-desktop.exe"
    $lnk2.WorkingDirectory = "$env:LOCALAPPDATA\Roost"
    $lnk2.IconLocation = "$env:LOCALAPPDATA\Roost\roost-desktop.exe,0"
    $lnk2.Description = "Roost"
    $lnk2.Save()
    Write-Host "Updated Desktop shortcut IconLocation explicitly."
}

# Run ie4uinit to refresh icon cache on Windows
if (Get-Command ie4uinit.exe -ErrorAction SilentlyContinue) {
    Start-Process ie4uinit.exe -ArgumentList "-show" -Wait -ErrorAction SilentlyContinue
}
