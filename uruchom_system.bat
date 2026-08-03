@echo off
echo ===================================================
echo Uruchamianie Systemu Magazynowego (Server + UI)
echo ===================================================

echo.
echo Zatrzymywanie poprzedniego serwera (jesli dziala)...

REM Znajdz i zabij proces na porcie 3000
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000 ^| findstr LISTENING 2^>nul') do (
    echo Zabijanie procesu PID: %%a
    taskkill /PID %%a /F >nul 2>&1
)

REM Poczekaj chwile zeby port sie zwolnil
timeout /t 2 /nobreak >nul

echo Otwieranie strony w przegladarce...
start http://localhost:3000/logowanie/index.html

echo Uruchamianie serwera...
call node server.js

pause
