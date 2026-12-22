; DashOS vor dem Installieren/Deinstallieren sicher beenden, sonst sind Dateien gesperrt
; und Windows meldet "keine Berechtigung". Erst nur DashOS beenden, damit die Hilfsprogramme
; Taskleiste und Hintergrund noch zurücksetzen können – danach den Rest.
!macro customInit
  nsExec::Exec 'taskkill /F /IM DashOS.exe'
  Sleep 2500
  nsExec::Exec 'taskkill /F /T /IM DashOS.exe'
!macroend

!macro customUnInit
  nsExec::Exec 'taskkill /F /IM DashOS.exe'
  Sleep 2500
  nsExec::Exec 'taskkill /F /T /IM DashOS.exe'
!macroend
