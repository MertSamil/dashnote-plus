; Tells the app it is installed, so data goes to %APPDATA%\DashNote+\data and survives updates and uninstall.
!macro customInstall
  FileOpen $0 "$INSTDIR\installed.txt" w
  FileClose $0
!macroend
