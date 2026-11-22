@echo off
echo Stopping OmniPlayer...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"CommandLine LIKE '%%omniplayer%%'\" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo OmniPlayer has been stopped.
timeout /t 2 >nul
exit
