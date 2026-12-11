@echo off
chcp 65001 >nul
title BarrioAlDia - Modo iOS (Expo SDK 58)
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ========================================================
echo   BARRIO AL DIA - INICIADOR PARA IPHONE (EXPO SDK 58)
echo ========================================================
echo.

echo [1/5] Cambiando a rama mobile-ios y actualizando...
git checkout mobile-ios
if errorlevel 1 (
  echo [ERROR] No se pudo cambiar a la rama mobile-ios. Revisa si tienes cambios sin guardar.
  pause
  exit /b 1
)
git pull --ff-only origin mobile-ios >nul 2>&1

echo [2/5] Verificando dependencias Expo SDK 58 en mobile/...
powershell -NoProfile -Command "$pkg='mobile\node_modules\expo\package.json'; if (-not (Test-Path $pkg)) { exit 1 }; $v=(Get-Content $pkg -Raw | ConvertFrom-Json).version; if ($v -notlike '58.*') { exit 1 }"
if errorlevel 1 (
  echo [INFO] Instalando paquetes de Expo SDK 58...
  pushd mobile
  call npm install
  if errorlevel 1 (
    popd
    echo [ERROR] Fallo npm install en mobile/.
    pause
    exit /b 1
  )
  popd
) else (
  echo [OK] Expo SDK 58 ya esta instalado.
)

echo [3/5] Verificando SQL Server LocalDB y Backend .NET 9 (Puerto 5000)...
sqllocaldb start MSSQLLocalDB >nul 2>&1
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue; if ($c) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo [INFO] Compilando y levantando Backend .NET 9...
  dotnet build backend\BarrioAlDia.Api\BarrioAlDia.Api.csproj -c Debug
  set ASPNETCORE_ENVIRONMENT=Development
  start /b cmd /c "dotnet backend\BarrioAlDia.Api\bin\Debug\net9.0\BarrioAlDia.Api.dll --urls http://0.0.0.0:5000 > backend.log 2>&1"
  powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $res = Invoke-RestMethod -Uri http://localhost:5000/api/health -TimeoutSec 1 -ErrorAction Stop; if ($res.status -eq 'Healthy') { exit 0 } } catch {}; Start-Sleep -Milliseconds 400 }; exit 0" >nul 2>&1
) else (
  echo [OK] Backend ya esta escuchando en puerto 5000.
)

echo [4/5] Verificando Tailscale Funnel (HTTPS publico)...
where tailscale >nul 2>&1
if not errorlevel 1 (
  start /b cmd /c "tailscale funnel --bg 5000 >nul 2>&1"
)

echo [INFO] Abriendo aplicacion Web publica y QR del enlace en el navegador...
start https://madrenzo.tail8f3798.ts.net
start "" "%~dp0qr_web.html"

echo [5/5] Liberando puerto 8081 e iniciando Expo Metro en modo Tunnel para iPhone (Expo Go)...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { if ($_ -gt 0) { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }"
echo Escanea el codigo QR con la Camara de tu iPhone.
echo.
pushd mobile
call npx expo start --tunnel=ngrok -c
popd
pause
