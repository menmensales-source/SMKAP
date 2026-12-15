@echo off
echo Building SMKAP-PrintStation.exe (.NET Framework 4.x Native WinForms)...
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe

"%CSC%" /nologo /target:winexe /utf8output /codepage:65001 /optimize+ ^
  /out:"%~dp0SMKAP-PrintStation.exe" ^
  /r:System.dll ^
  /r:System.Core.dll ^
  /r:System.Drawing.dll ^
  /r:System.Windows.Forms.dll ^
  /r:System.Web.Extensions.dll ^
  "%~dp0SMKAP-PrintStation.cs"

if %ERRORLEVEL% NEQ 0 (
  echo Build FAILED!
  exit /b %ERRORLEVEL%
)
echo Build SUCCESS: %~dp0SMKAP-PrintStation.exe
