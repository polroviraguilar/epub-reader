@echo off
cd /d "%~dp0"
echo The Archive V4.0.4 - Prova local a http://127.0.0.1:4174/
where node >nul 2>nul || (echo Instal.la Node.js 22 o superior. & pause & exit /b 1)
if not exist dist\index.html (
  if not exist node_modules (
    call npm ci
    if errorlevel 1 (pause & exit /b 1)
  )
  call npm run build
  if errorlevel 1 (pause & exit /b 1)
)
node scripts\preview-v4.mjs --open
pause
