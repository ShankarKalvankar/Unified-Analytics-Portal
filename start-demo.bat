@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20 or later is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
if not exist client\dist\index.html call npm run build || (pause & exit /b 1)
netstat -ano | findstr LISTENING | findstr "127.0.0.1:4000 " >nul && (echo The portal is already running. In the window or VS Code terminal where it runs, press Ctrl+C. Then run this file again. & pause & exit /b 1)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4000"
npm start
pause
