@echo off
chcp 65001 >nul
title BARRIO_AL_DIA - ANDROID + IPHONE (PUBLICO)
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ========================================================
echo   BARRIO AL DIA - MODO DUAL (ANDROID SDK 52 + IOS SDK 58)
echo ========================================================
echo.

echo [1/6] Preparando rama mobile-ios (iPhone SDK 58)...
git checkout mobile-ios
if errorlevel 1 (
  echo [ERROR] No se pudo cambiar a mobile-ios. Revisa cambios sin guardar.
  pause
  exit /b 1
)
git pull --ff-only origin mobile-ios >nul 2>&1

powershell -NoProfile -Command "$pkg='mobile\node_modules\expo\package.json'; if (-not (Test-Path $pkg)) { exit 1 }; $v=(Get-Content $pkg -Raw | ConvertFrom-Json).version; if ($v -notlike '58.*') { exit 1 }"
if errorlevel 1 (
  echo [INFO] Instalando Expo SDK 58 en mobile/...
  pushd mobile
  call npm install
  popd
)

echo [2/6] Preparando worktree para Android (main / SDK 52)...
set "ANDROID_DIR=%~dp0..\BARRIO-AL-DIA-ANDROID"
if not exist "%ANDROID_DIR%\mobile\package.json" (
  echo [INFO] Creando carpeta espejo para Android en "%ANDROID_DIR%"...
  git fetch origin main >nul 2>&1
  git worktree add "%ANDROID_DIR%" origin/main
  if errorlevel 1 (
    echo [ERROR] No se pudo crear el worktree para Android.
    pause
    exit /b 1
  )
) else (
  pushd "%ANDROID_DIR%"
  git fetch origin main >nul 2>&1
  git checkout -f origin/main >nul 2>&1
  popd
)

if not exist "%ANDROID_DIR%\mobile\node_modules\expo\package.json" (
  echo [INFO] Instalando Expo SDK 52 en "%ANDROID_DIR%\mobile"...
  pushd "%ANDROID_DIR%\mobile"
  call npm install
  popd
)

echo [3/6] Verificando SQL Server LocalDB y Backend .NET 9 (Puerto 5000)...
sqllocaldb start MSSQLLocalDB >nul 2>&1
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue; if ($c) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  dotnet build backend\BarrioAlDia.Api\BarrioAlDia.Api.csproj -c Debug
  set ASPNETCORE_ENVIRONMENT=Development
  start /b cmd /c "dotnet backend\BarrioAlDia.Api\bin\Debug\net9.0\BarrioAlDia.Api.dll --urls http://0.0.0.0:5000 > backend.log 2>&1"
  powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $res = Invoke-RestMethod -Uri http://localhost:5000/api/health -TimeoutSec 1 -ErrorAction Stop; if ($res.status -eq 'Healthy') { exit 0 } } catch {}; Start-Sleep -Milliseconds 400 }; exit 0" >nul 2>&1
) else (
  echo [OK] Backend ya esta escuchando en puerto 5000.
)

echo [4/6] Verificando Tailscale Funnel (HTTPS publico) y Web...
where tailscale >nul 2>&1
if not errorlevel 1 (
  start /b cmd /c "tailscale funnel --bg 5000 >nul 2>&1"
)
start https://madrenzo.tail8f3798.ts.net
start "" "%~dp0qr_web.html"

echo [5/6] Liberando puertos 8081 (iPhone) y 8082 (Android)...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8081, 8082 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { if ($_ -gt 0) { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }"

echo [6/6] Abriendo dos ventanas con Expo Metro (iOS en 8081 y Android en 8082)...
start "BARRIO_AL_DIA_IOS (SDK 58 - Puerto 8081)" /D "%~dp0mobile" cmd /k "echo === QR PARA IPHONE (Expo Go SDK 58) === && npx expo start --tunnel=ngrok --port 8081 -c"
start "BARRIO_AL_DIA_ANDROID (SDK 52 - Puerto 8082)" /D "%ANDROID_DIR%\mobile" cmd /k "echo === QR PARA ANDROID (Expo Go SDK 52) === && (npx expo start --tunnel --port 8082 -c || npx expo start --port 8082 -c)"

echo.
echo ========================================================
echo   [LISTO] Dos ventanas abiertas:
echo   1. BARRIO_AL_DIA_IOS     -> Escanea con iPhone (SDK 58)
echo   2. BARRIO_AL_DIA_ANDROID -> Escanea con Android (SDK 52)
echo   Web publica: https://madrenzo.tail8f3798.ts.net
echo   Para detener todo: ejecuta detener_todo.bat
echo ========================================================
pause
