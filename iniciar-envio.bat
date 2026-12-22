@echo off
rem Liga o envio das corridas do servidor de AMS2 para o bot da liga. Deixe esta janela aberta.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\enviar-resultados.ps1"
pause
