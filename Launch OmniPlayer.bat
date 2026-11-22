@echo off
cd /d "%~dp0omniplayer"
start /min "OmniPlayer Server" python app.py
exit
