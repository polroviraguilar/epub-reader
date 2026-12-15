@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Lector EPUB V3 - Prova independent
if not exist node_modules\ (
  call npm ci
  if errorlevel 1 (pause & exit /b 1)
)
echo Prova independent a http://127.0.0.1:5173
call npm run dev -- --open
if errorlevel 1 pause
