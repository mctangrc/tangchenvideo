Unicode true
!include "MUI2.nsh"

Name "视频聚合下载器 (Win7 32位兼容版)"
OutFile "视频聚合下载器-安装版-Win7-32位-1.19.0.exe"
InstallDir "$LOCALAPPDATA\VideoHub-Win7"
InstallDirRegKey HKCU "Software\VideoHub-Win7" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!define MUI_ICON "app.ico"
!define MUI_UNICON "app.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\VideoHub.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动视频聚合下载器（Win7 兼容版）"
!define MUI_WELCOMEPAGE_TITLE "安装视频聚合下载器（Win7 32位兼容版）"
!define MUI_WELCOMEPAGE_TEXT "适用：Windows 7 32 位。\r\n\r\n请确保电脑装有 Chrome 109 或 Edge 109 等 Chromium 浏览器；本版本不使用 WebView2。\r\n\r\n抖音关键词搜索不可用（小红书可以直接搜），格式转换器需粘贴文件路径；其它功能正常。"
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
  CreateShortCut "$DESKTOP\视频聚合下载器 (Win7).lnk" "$INSTDIR\VideoHub.exe" "" "$INSTDIR\VideoHub.exe" 0
  CreateDirectory "$SMPROGRAMS\视频聚合下载器 (Win7)"
  CreateShortCut "$SMPROGRAMS\视频聚合下载器 (Win7)\视频聚合下载器 (Win7).lnk" "$INSTDIR\VideoHub.exe"
  CreateShortCut "$SMPROGRAMS\视频聚合下载器 (Win7)\卸载.lnk" "$INSTDIR\uninstall.exe"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "Software\VideoHub-Win7" "InstallDir" "$INSTDIR"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\视频聚合下载器 (Win7).lnk"
  Delete "$SMPROGRAMS\视频聚合下载器 (Win7)\视频聚合下载器 (Win7).lnk"
  Delete "$SMPROGRAMS\视频聚合下载器 (Win7)\卸载.lnk"
  RMDir "$SMPROGRAMS\视频聚合下载器 (Win7)"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\VideoHub-Win7"
SectionEnd
