Unicode true
!include "MUI2.nsh"

Name "视频聚合下载器"
OutFile "视频聚合下载器-安装版-1.21.0.exe"
InstallDir "$LOCALAPPDATA\VideoHub"
InstallDirRegKey HKCU "Software\VideoHub" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!define MUI_ICON "app.ico"
!define MUI_UNICON "app.ico"
!define MUI_ABORTWARNING
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "installer-header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEPAGE_TITLE "安装视频聚合下载器"
!define MUI_WELCOMEPAGE_TEXT "视频聚合下载器（VideoHub）将安装到你的电脑。$\r$\n$\r$\n支持哔哩哔哩、抖音、快手、小红书、微博、央视网等平台的搜索、解析、预览和下载，并内置剪辑、压缩与格式转换。$\r$\n$\r$\n本软件与各视频平台没有隶属、合作或授权关系；请只下载你有权保存和使用的内容。$\r$\n$\r$\n点击「下一步」继续。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\VideoHub.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动视频聚合下载器"
!define MUI_FINISHPAGE_TITLE "视频聚合下载器已安装"
!define MUI_FINISHPAGE_TEXT "安装完成。首次启动会显示《最终用户许可协议》，同意后即可使用。$\r$\n$\r$\n下载的视频、设置和 Cookie 会保存在本机。"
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
