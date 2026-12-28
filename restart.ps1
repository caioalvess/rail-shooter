$p=(Get-NetTCPConnection -LocalPort 8090 -State Listen -EA SilentlyContinue).OwningProcess; if($p){Stop-Process -Id $p -Force}
Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | ? { $_.CommandLine -match 'rail-shooter\\.browser' -and $_.CommandLine -notmatch '--type=' } | % { taskkill /pid $_.ProcessId /t /f | Out-Null }
Start-Sleep -Milliseconds 700
Start-Process "$PSScriptRoot\Jogar.bat" -WorkingDirectory $PSScriptRoot
