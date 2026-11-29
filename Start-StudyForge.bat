@echo off
title StudyForge — Local Study Server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
