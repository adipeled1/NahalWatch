@echo off
rem Double-click after replacing a spreadsheet in data\raw. Rebuilds the site data and runs the tests.
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run update-data
if errorlevel 1 (echo. & echo UPDATE FAILED - read the messages above.) else (echo. & echo DATA UPDATED. Commit and publish to change the live site.)
pause
