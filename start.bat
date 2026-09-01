@echo off
REM AJ Schemes Portal Startup Script for Windows
set PORT=%1
if "%PORT%"=="" set PORT=8085

echo ============================================================
echo  Starting AJ Schemes Portal...
echo  Open in browser: http://localhost:%PORT%
echo  Default Login:  admin / admin@098
echo ============================================================

python server.py %PORT%
pause
