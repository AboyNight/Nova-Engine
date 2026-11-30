@echo off
setlocal
title NOVA 3D
cd /d "%~dp0"

echo ============================================
echo   NOVA 3D
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe.
    echo Telechargez Node.js LTS sur https://nodejs.org puis relancez launch.bat
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
    if not exist "node_modules" (
        echo Premiere execution : installation des dependances, veuillez patienter...
        call npm install
        if errorlevel 1 (
            echo.
            echo [ERREUR] L'installation a echoue. Verifiez votre connexion Internet et relancez launch.bat
            echo.
            pause
            exit /b 1
        )
    )
    if not exist "node_modules\electron\dist\electron.exe" (
        echo Telechargement du moteur Electron...
        call node node_modules\electron\install.js
        if not exist "node_modules\electron\dist\electron.exe" (
            echo.
            echo [ERREUR] Le moteur Electron n'a pas pu etre telecharge. Relancez launch.bat ou executez install.bat.
            echo.
            pause
            exit /b 1
        )
    )
)

if not exist "dist\index.html" (
    echo Compilation de l'interface, veuillez patienter...
    call npm run build
    if errorlevel 1 (
        echo.
        echo [ERREUR] La compilation a echoue. Relancez launch.bat pour reessayer.
        echo.
        pause
        exit /b 1
    )
)

echo Demarrage de NOVA 3D... (fermez cette fenetre pour quitter)
echo.
call ".\node_modules\.bin\electron.cmd" .
if errorlevel 1 (
    echo.
    echo [ERREUR] NOVA 3D n'a pas pu demarrer. Relancez ce fichier : les details de l'erreur s'afficheront ici.
    echo.
    pause
    exit /b 1
)
endlocal
