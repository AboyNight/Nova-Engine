@echo off
title NOVA 3D
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe. Telechargez-le sur https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Premiere execution : installation des dependances...
    call npm install
    if errorlevel 1 (
        echo [ERREUR] Installation impossible. Lancez install.bat d'abord.
        pause
        exit /b 1
    )
)

if not exist "dist\index.html" (
    echo Compilation de l'interface (premiere execution)...
    call npm run build
    if errorlevel 1 (
        echo [ERREUR] La compilation a echoue.
        pause
        exit /b 1
    )
)

start "" /b cmd /c "npx electron ."
exit
