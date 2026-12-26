Unicode true
!include "MUI2.nsh"

Name "视频聚合下载器"
OutFile "视频聚合下载器-安装版-1.16.5.exe"
InstallDir "$LOCALAPPDATA\VideoHub"
InstallDirRegKey HKCU "Software\VideoHub" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!define MUI_ICON "app.ico"
!define MUI_UNICON "app.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\VideoHub.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动视频聚合下载器"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Section "视频聚合下载器" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "dist/VideoHub/*.*"
  CreateShortCut "$DESKTOP\视频聚合下载器.lnk" "$INSTDIR\VideoHub.exe" "" "$INSTDIR\VideoHub.exe" 0
  CreateDirectory "$SMPROGRAMS\视频聚合下载器"
  CreateShortCut "$SMPROGRAMS\视频聚合下载器\视频聚合下载器.lnk" "$INSTDIR\VideoHub.exe"
  CreateShortCut "$SMPROGRAMS\视频聚合下载器\卸载.lnk" "$INSTDIR\uninstall.exe"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "Software\VideoHub" "InstallDir" "$INSTDIR"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\视频聚合下载器.lnk"
  Delete "$SMPROGRAMS\视频聚合下载器\视频聚合下载器.lnk"
  Delete "$SMPROGRAMS\视频聚合下载器\卸载.lnk"
  RMDir "$SMPROGRAMS\视频聚合下载器"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\VideoHub"
SectionEnd
