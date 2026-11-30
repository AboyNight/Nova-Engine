@echo off
title NOVA 3D - Compilation Windows
cd /d "%~dp0"

echo ============================================
echo   NOVA 3D - Generation de l'application
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe. Telechargez-le sur https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installation des dependances...
    call npm install
    if errorlevel 1 (
        echo [ERREUR] Installation impossible.
        pause
        exit /b 1
    )
)

echo Compilation de l'interface...
call npm run build
if errorlevel 1 (
    echo [ERREUR] La compilation de l'interface a echoue.
    pause
    exit /b 1
)

echo Generation de l'application Windows (NSIS + portable)...
call npx electron-builder --win
if errorlevel 1 (
    echo [ERREUR] La generation a echoue.
    pause
    exit /b 1
)

echo.
echo ============================================
echo   Termine ! Fichiers generes dans dist\
echo    - NOVA 3D Setup .exe  (installable)
echo    - NOVA 3D .exe        (portable)
echo ============================================
pause
