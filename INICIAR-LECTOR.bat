@echo off
chcp 65001 >nul
title Lector EPUB - Local

cd /d "%~dp0"

echo.
echo ==========================================
echo  LECTOR EPUB - EXECUCIO LOCAL
echo ==========================================
echo.
echo Les dades es mantindran al navegador a:
echo http://127.0.0.1:4173
echo.

if not exist "node_modules" (
    echo No existeix la carpeta node_modules.
    echo Instal.lant dependencies...
    echo.

    call npm ci

    if errorlevel 1 (
        echo.
        echo ERROR: No s'han pogut instal.lar les dependencies.
        pause
        exit /b 1
    )
)

echo Preparant la versio local...
echo.

call npm run build

if errorlevel 1 (
    echo.
    echo ==========================================
    echo  ERROR DURANT LA COMPILACIO
    echo ==========================================
    echo.
    pause
    exit /b 1
)

echo.
echo Obrint el lector a http://127.0.0.1:4173
echo No tanquis aquesta finestra mentre utilitzis el lector.
echo.

call npm run local -- --open

if errorlevel 1 (
    echo.
    echo No s'ha pogut iniciar el lector.
    echo Si el port 4173 ja esta ocupat, tanca l'altra instancia i torna-ho a provar.
    pause
)
