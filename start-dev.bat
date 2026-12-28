@echo off
title PolaKain Dev
cd /d "%~dp0"
if not exist node_modules (
  echo Menginstall dependency...
  call npm install || goto :end
)
echo Aplikasi: http://localhost:3000  (tutup dengan Ctrl+C atau stop-dev.bat)
call npm run dev
:end
pause
