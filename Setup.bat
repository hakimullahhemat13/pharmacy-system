@echo off
REM ============================================================
REM Hasand Pharmacy - One-click Setup (Setup.bat)
REM Run ONCE on a new computer, from the pharmacy-system folder
REM (double-click this file - it must sit next to
REM  Start-Pharmacy.bat, server\, client\ and database\).
REM
REM What it does, in order:
REM   1. Checks Node.js, npm and MySQL are installed
REM   2. Creates the pharmacy_db database (if missing)
REM   3. Loads database\schema.sql (only if the database is empty)
REM   4. Creates the pharmacy_app MySQL user (if missing)
REM   5. Creates server\.env (only if missing) with a random JWT secret
REM   6. Runs npm install in server\ and client\
REM   7. Creates the first admin user (only if no users exist yet)
REM   8. Optionally adds the Windows Firewall rules for phone access
REM   9. Creates a "Hasand Pharmacy" desktop shortcut (pharmacy-icon.ico)
REM
REM What it does NOT do:
REM   - It does NOT install Node.js, Git or MySQL themselves.
REM     Install those three first (see the install guide).
REM   - It NEVER deletes anything. Re-running it is safe: every
REM     step above is skipped when its result already exists.
REM   - Passwords are typed by you, never stored in this file,
REM     and never sent to GitHub. server\.env stays on this PC.
REM
REM Password rule for this setup: use letters and numbers only
REM (no spaces, no symbols) for the two passwords you type here.
REM Symbols break the automatic .env and database steps.
REM You can change the passwords later in MySQL / server\.env.
REM ============================================================
setlocal
cd /d "%~dp0"
title Hasand Pharmacy - Setup

echo.
echo  Hasand Pharmacy - Setup
echo  ========================
echo.

REM ---------- 0. Are we in the right folder? ----------
if not exist "server\src\index.js" (
  echo  ERROR: server\src\index.js not found.
  echo  Run this file from the pharmacy-system folder,
  echo  next to Start-Pharmacy.bat.
  pause
  exit /b 1
)
if not exist "client\package.json" (
  echo  ERROR: client\package.json not found.
  echo  Run this file from the pharmacy-system folder.
  pause
  exit /b 1
)
if not exist "database\schema.sql" (
  echo  ERROR: database\schema.sql not found.
  echo  Run this file from the pharmacy-system folder.
  pause
  exit /b 1
)
if not exist "server\.env.example" (
  echo  ERROR: server\.env.example not found.
  echo  Run this file from the pharmacy-system folder.
  pause
  exit /b 1
)

REM ---------- 1. Check the three tools ----------
where node >nul 2>&1
if errorlevel 1 (
  echo  ERROR: Node.js is not installed or not in PATH.
  echo  Install Node.js LTS from https://nodejs.org, then run Setup again.
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo  ERROR: npm is not installed or not in PATH.
  echo  It comes with Node.js - reinstall Node.js LTS, then run Setup again.
  pause
  exit /b 1
)
where mysql >nul 2>&1
if errorlevel 1 (
  echo  ERROR: mysql is not installed or not in PATH.
  echo  Install MySQL 8 and add its bin folder to PATH,
  echo  then run Setup again. See the install guide.
  pause
  exit /b 1
)
echo  [1/7] Node.js, npm and MySQL found.
echo.

REM ---------- 2. MySQL root password (typed, hidden) ----------
echo  MySQL root password is needed once, to create the database.
echo  It is not saved anywhere.
for /f "delims=" %%P in ('powershell -NoProfile -Command "$s=Read-Host 'MySQL root password' -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))"') do set "ROOT_PWD=%%P"
if "%ROOT_PWD%"=="" (
  echo  ERROR: no password typed. Run Setup again.
  pause
  exit /b 1
)
REM mysql reads MYSQL_PWD, so the password never appears on a command line.
set "MYSQL_PWD=%ROOT_PWD%"

REM Test the password right away, before doing anything else.
mysql -u root -N -s -e "SELECT 1;" >nul 2>&1
if errorlevel 1 (
  echo  ERROR: MySQL did not accept that root password.
  echo  Check the password and run Setup again.
  set "MYSQL_PWD="
  set "ROOT_PWD="
  pause
  exit /b 1
)
echo  [2/7] MySQL root login works.
echo.

REM ---------- 3. Database + tables ----------
mysql -u root -e "CREATE DATABASE IF NOT EXISTS pharmacy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" >nul 2>&1
if errorlevel 1 (
  echo  ERROR: could not create the pharmacy_db database.
  set "MYSQL_PWD="
  set "ROOT_PWD="
  pause
  exit /b 1
)
set "TABLE_COUNT="
for /f "delims=" %%C in ('mysql -u root -N -s -e "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='pharmacy_db';" 2^>nul') do set "TABLE_COUNT=%%C"
if not defined TABLE_COUNT (
  echo  ERROR: could not read the database. Check MySQL and run Setup again.
  set "MYSQL_PWD="
  set "ROOT_PWD="
  pause
  exit /b 1
)
if "%TABLE_COUNT%"=="0" (
  echo  Loading the database schema (18 tables)...
  mysql -u root pharmacy_db < "database\schema.sql" >nul 2>&1
  if errorlevel 1 (
    echo  ERROR: schema load failed. Check database\schema.sql and run Setup again.
    set "MYSQL_PWD="
    set "ROOT_PWD="
    pause
    exit /b 1
  )
  echo  [3/7] Database pharmacy_db created with its tables.
) else (
  echo  [3/7] Database pharmacy_db already has %TABLE_COUNT% tables - schema skipped.
)
echo.

REM ---------- 4. pharmacy_app user + server\.env ----------
if exist "server\.env" (
  echo  server\.env already exists - it will not be changed.
  for /f "tokens=2 delims==" %%A in ('findstr /B "DB_PASSWORD=" "server\.env"') do set "APP_PWD=%%A"
  if "%APP_PWD%"=="" (
    echo  ERROR: server\.env has no DB_PASSWORD line. Fix server\.env, then run Setup again.
    set "MYSQL_PWD="
    set "ROOT_PWD="
    pause
    exit /b 1
  )
) else (
  echo  Choose a password for the pharmacy_app database user.
  echo  Letters and numbers only, no spaces or symbols, at least 8 characters.
  for /f "delims=" %%P in ('powershell -NoProfile -Command "$s=Read-Host 'New pharmacy_app password' -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))"') do set "APP_PWD=%%P"
  for /f "delims=" %%P in ('powershell -NoProfile -Command "$s=Read-Host 'Type it again' -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))"') do set "APP_PWD2=%%P"
  REM %APP_PWD% cannot be read inside this block (it expands before the
  REM block runs), so the match + length checks live in :checkAppPwd.
  call :checkAppPwd
  if errorlevel 2 (
    echo  ERROR: the pharmacy_app password must be at least 8 characters. Run Setup again.
    set "MYSQL_PWD="
    set "ROOT_PWD="
    set "APP_PWD="
    set "APP_PWD2="
    pause
    exit /b 1
  )
  if errorlevel 1 (
    echo  ERROR: the two passwords did not match. Run Setup again.
    set "MYSQL_PWD="
    set "ROOT_PWD="
    set "APP_PWD="
    set "APP_PWD2="
    pause
    exit /b 1
  )
  set "APP_PWD2="
  for /f "delims=" %%J in ('powershell -NoProfile -Command "[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')"') do set "JWT_SECRET=%%J"
  powershell -NoProfile -Command "(Get-Content 'server\.env.example') -replace 'DB_PASSWORD=.*','DB_PASSWORD=%APP_PWD%' -replace 'JWT_SECRET=.*','JWT_SECRET=%JWT_SECRET%' | Set-Content 'server\.env' -Encoding utf8"
  set "JWT_SECRET="
  if not exist "server\.env" (
    echo  ERROR: server\.env could not be created.
    set "MYSQL_PWD="
    set "ROOT_PWD="
    set "APP_PWD="
    pause
    exit /b 1
  )
  echo  server\.env created. Never send .env to GitHub.
)
> "%TEMP%\pharmacy_setup_user.sql" echo CREATE USER IF NOT EXISTS 'pharmacy_app'@'localhost' IDENTIFIED BY '%APP_PWD%';
>> "%TEMP%\pharmacy_setup_user.sql" echo GRANT ALL PRIVILEGES ON pharmacy_db.* TO 'pharmacy_app'@'localhost';
>> "%TEMP%\pharmacy_setup_user.sql" echo FLUSH PRIVILEGES;
mysql -u root < "%TEMP%\pharmacy_setup_user.sql" >nul 2>&1
set "SQL_ERR=%errorlevel%"
del "%TEMP%\pharmacy_setup_user.sql" >nul 2>&1
if not "%SQL_ERR%"=="0" (
  echo  ERROR: could not create the pharmacy_app user.
  set "MYSQL_PWD="
  set "ROOT_PWD="
  set "APP_PWD="
  pause
  exit /b 1
)
REM Verify the app user can actually connect with the password in .env.
REM If server\.env already existed with a different password than the
REM MySQL user, CREATE USER IF NOT EXISTS does nothing and the app
REM cannot connect — catch that here instead of at first login.
set "MYSQL_PWD=%APP_PWD%"
mysql -u pharmacy_app -N -s -e "SELECT 1;" >nul 2>&1
if errorlevel 1 (
  echo  ERROR: cannot connect as pharmacy_app with the password in server\.env.
  echo  The database user password does not match server\.env.
  echo  Fix it in MySQL with: ALTER USER 'pharmacy_app'@'localhost' IDENTIFIED BY 'the password in server\.env';
  echo  then run Setup again.
  set "MYSQL_PWD="
  set "ROOT_PWD="
  set "APP_PWD="
  pause
  exit /b 1
)
set "MYSQL_PWD=%ROOT_PWD%"
echo  [4/7] Database user pharmacy_app is ready and server\.env is set.
echo.

REM Root password is no longer needed - clear it now.
set "MYSQL_PWD="
set "ROOT_PWD="

REM ---------- 5. npm install (server + client) ----------
echo  Installing server packages - this takes a few minutes the first time...
cd server
call npm install >nul 2>&1
if errorlevel 1 (
  echo  ERROR: npm install failed in server. Check the internet and run Setup again.
  cd ..
  set "APP_PWD="
  pause
  exit /b 1
)
cd ..
echo  Installing client packages...
cd client
call npm install >nul 2>&1
if errorlevel 1 (
  echo  ERROR: npm install failed in client. Check the internet and run Setup again.
  cd ..
  set "APP_PWD="
  pause
  exit /b 1
)
cd ..
echo  [5/7] Server and client packages installed.
echo.

REM ---------- 6. First admin user (only if the users table is empty) ----------
set "MYSQL_PWD=%APP_PWD%"
set "USER_COUNT="
for /f "delims=" %%C in ('mysql -u pharmacy_app -N -s -e "SELECT COUNT(*) FROM pharmacy_db.users;" 2^>nul') do set "USER_COUNT=%%C"
set "MYSQL_PWD="
set "APP_PWD="
if not defined USER_COUNT (
  echo  WARNING: could not count users - skipping admin creation.
  echo  Create the admin later with: node scripts/create-admin.js
) else if "%USER_COUNT%"=="0" (
  echo  No users yet - create the first admin now.
  set /p ADMIN_USERNAME=Admin username (default admin):
  if "%ADMIN_USERNAME%"=="" set "ADMIN_USERNAME=admin"
  set /p ADMIN_FULL_NAME=Admin full name:
  if "%ADMIN_FULL_NAME%"=="" set "ADMIN_FULL_NAME=Admin"
  set /p BRANCH_NAME=Branch name (default Main Branch):
  if "%BRANCH_NAME%"=="" set "BRANCH_NAME=Main Branch"
  for /f "delims=" %%P in ('powershell -NoProfile -Command "$s=Read-Host 'Admin password (at least 6 characters, letters and numbers only)' -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))"') do set "ADMIN_PASSWORD=%%P"
  cd server
  call node scripts/create-admin.js
  if errorlevel 1 (
    echo  ERROR: the first admin could not be created. Check the message above, then run Setup again.
    cd ..
    set "ADMIN_PASSWORD="
    set "ADMIN_USERNAME="
    set "ADMIN_FULL_NAME="
    set "BRANCH_NAME="
    pause
    exit /b 1
  )
  cd ..
  set "ADMIN_PASSWORD="
  set "ADMIN_USERNAME="
  set "ADMIN_FULL_NAME="
  set "BRANCH_NAME="
) else (
  echo  [6/7] %USER_COUNT% user(s) already exist - admin creation skipped.
)
echo  [6/7] Admin step done.
echo.

REM ---------- 7. Firewall rules for phone access (optional) ----------
set /p FIREWALL=Add firewall rules so the phone can reach ports 5000 and 5173? (Y/N):
if /i "%FIREWALL%"=="Y" (
  powershell -NoProfile -Command "try { New-NetFirewallRule -DisplayName 'Pharmacy backend' -Direction Inbound -LocalPort 5000 -Protocol TCP -Action Allow | Out-Null; New-NetFirewallRule -DisplayName 'Pharmacy frontend' -Direction Inbound -LocalPort 5173 -Protocol TCP -Action Allow | Out-Null } catch { exit 1 }"
  if errorlevel 1 (
    echo  WARNING: firewall rules were not added (run Setup as Administrator to add them).
    echo  The system still works on this computer; only phone access needs them.
  ) else (
    echo  Firewall rules added.
  )
) else (
  echo  Firewall skipped - add it later if phone access is needed.
)
echo  [7/7] Firewall step done.
echo.
set "FIREWALL="

REM ---------- Desktop shortcut (so the pharmacy system is easy to find) ----------
REM Creates "Hasand Pharmacy" on the desktop, launching Start-Pharmacy.bat
REM with the green "h" pharmacy icon (pharmacy-icon.ico, next to Setup.bat).
REM If the icon file is missing the shortcut is still created, with the
REM default icon. Re-running Setup re-creates it.
echo  Creating a desktop shortcut...
powershell -NoProfile -Command "$ws=New-Object -ComObject WScript.Shell; $sc=$ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\Hasand Pharmacy.lnk'); $sc.TargetPath='%~dp0Start-Pharmacy.bat'; $sc.WorkingDirectory='%~dp0'; if (Test-Path '%~dp0pharmacy-icon.ico') { $sc.IconLocation='%~dp0pharmacy-icon.ico' }; $sc.Description='Hasand Pharmacy Management System'; $sc.Save()"
if errorlevel 1 (
  echo  WARNING: the desktop shortcut could not be created. Start the system with Start-Pharmacy.bat.
) else (
  echo  Desktop shortcut "Hasand Pharmacy" created.
)
echo.

echo  ============================================================
echo  Setup finished.
echo.
echo  Next step: double-click Start-Pharmacy.bat
echo  The login page should open at http://localhost:5173
echo  Health check: http://localhost:5000/api/health
echo  ============================================================
pause
exit /b 0

:checkAppPwd
REM Checks the freshly typed pharmacy_app password. Returns errorlevel
REM 1 when the two typed passwords differ, 2 when shorter than 8 chars.
REM (A subroutine is used because %APP_PWD% cannot be read inside the
REM block that sets it — it expands before the block runs.)
if not "%APP_PWD%"=="%APP_PWD2%" exit /b 1
if "%APP_PWD:~7,1%"=="" exit /b 2
exit /b 0
