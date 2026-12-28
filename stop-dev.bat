@echo off
powershell -NoProfile -Command "$found = $false; foreach ($c in Get-NetTCPConnection -State Listen -LocalPort 3000,5001 -ErrorAction SilentlyContinue) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if ($p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force; Write-Host ('Port ' + $c.LocalPort + ' dihentikan'); $found = $true } elseif ($p) { Write-Host ('Port ' + $c.LocalPort + ' dipakai ' + $p.ProcessName + ', tidak dihentikan') } }; if (-not $found) { Write-Host 'Tidak ada server PolaKain yang berjalan' }"
timeout /t 3 >nul
