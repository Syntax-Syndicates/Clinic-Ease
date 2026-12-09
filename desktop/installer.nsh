!macro customCheckAppRunning
  nsExec::ExecToLog `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
  Pop $R0
  Sleep 1000

  ${if} $installMode == "all"
    DeleteRegKey HKLM "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  ${else}
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  ${endIf}
!macroend
