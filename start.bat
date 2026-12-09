@echo off
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo Node.js nao encontrado. Instale em https://nodejs.org
    pause
    exit /b 1
)
if not exist "node_modules" call npm install
call npm run deploy
call npm start
pause
