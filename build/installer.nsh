; DashOS vor dem Installieren/Deinstallieren sicher beenden (inkl. Hilfsprogramme),
; sonst sind Dateien gesperrt und Windows meldet "keine Berechtigung".
!macro customInit
  nsExec::Exec 'taskkill /F /T /IM DashOS.exe'
  Sleep 800
!macroend

!macro customUnInit
  nsExec::Exec 'taskkill /F /T /IM DashOS.exe'
  Sleep 800
!macroend
