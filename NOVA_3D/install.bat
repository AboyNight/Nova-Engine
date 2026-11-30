@echo off
title NOVA 3D - Installation
cd /d "%~dp0"

echo ============================================
echo   NOVA 3D - Installation des dependances
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe.
    echo Telechargez Node.js LTS sur https://nodejs.org puis relancez ce fichier.
    pause
    exit /b 1
)

echo Installation en cours, cela peut prendre quelques minutes...
call npm install
if errorlevel 1 (
    echo [ERREUR] L'installation a echoue. Verifiez votre connexion Internet et reessayez.
    pause
    exit /b 1
)

echo.
echo ============================================
echo   Installation terminee !
echo   Lancez NOVA 3D avec launch.bat
echo ============================================
pause
