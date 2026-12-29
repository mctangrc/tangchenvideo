# 视频聚合下载器（VideoHub）

Windows 桌面视频下载工具，界面是一个独立窗口（WebView2），运行环境、ffmpeg、yt-dlp 都已打包，不需要额外安装 Java、Python 或 ffmpeg。

当前版本：**v1.20.0**（支持 Windows 10 / 11 64 位，以及 Windows 7 32 位兼容版）。

## 下载

安装包和便携包体积较大，统一放在 GitHub Releases：

- [GitHub 原发布页（v1.20.0）](https://github.com/mctangrc/tangchenvideo/releases/tag/v1.20.0)
- [全部版本](https://github.com/mctangrc/tangchenvideo/releases)

下表中的链接默认走公共加速线路（`ghproxy.net`，第三方代理，文件与 GitHub 原附件相同）；如果加速失效，可改走上面的 GitHub 原发布页手动下载。

| Release 附件 | 对应中文文件名 | 适用系统 | 说明 |
| --- | --- | --- | --- |
| [VideoHub-1.20.0-Setup-x64.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Setup-x64.exe) | 视频聚合下载器-安装版-1.20.0.exe | Windows 10 / 11 64 位 | 安装到 `%LOCALAPPDATA%\VideoHub`，带快捷方式和卸载 |
| [VideoHub-1.20.0-Portable-x64.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Portable-x64.zip) | 视频聚合下载器-便携版-1.20.0.zip | Windows 10 / 11 64 位 | 解压后双击 `VideoHub.exe` |
| [VideoHub-1.20.0-Setup-Win7-x86.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Setup-Win7-x86.exe) | 视频聚合下载器-安装版-Win7-32位-1.20.0.exe | Windows 7 / 8 32 位 | Win7 兼容版 |
| [VideoHub-1.20.0-Portable-Win7-x86.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Portable-Win7-x86.zip) | 视频聚合下载器-便携版-Win7-32位-1.20.0.zip | Windows 7 / 8 32 位 | Win7 兼容版 |

下载站源码在 [`下载站/`](下载站/)。

### v1.20.0 更新

- 修复其它平台解析失败或只下载图片的问题：新增好看视频原生解析，普通网页先尝试提取页面视频直链；爱奇艺、优酷、西瓜等受平台限制时给出明确提示，不再回退成图片。
- 修复小红书未登录就获取 Cookie 并退出登录窗口的问题：每次登录前清空旧 Cookie，并检查真实登录状态，游客状态保持登录窗口。
- 修复下载记录标题乱码 / 异常；修复格式转换记录重启后消失，转换记录最多保存 50 条。
- 修复最小化后任务栏没有图标：最小化后任务栏和系统托盘都保留图标。
- 修复自动更新下载后点「重启」不能自动安装：优先使用便携版覆盖，清理残留进程、重试覆盖并校验新版本；失败时回到旧版本并提示。
- 更新弹窗新增「手动下载」按钮，显示蓝奏云密码 `i5k0` 和跳转按钮。
- 「我的」改为下载设置 / 平台登录 / 个性化 / 新手引导 / 关于五个栏目；所有设置改完自动保存，移除底部悬浮保存条；「关于」新增漏洞提交邮箱 `trc20122026@163.com`（优先）、`trc121228@126.com`。
- 注意：1.19.0 的更新脚本无法自动完成重启安装，从 1.19.0 升级到 1.20.0 请手动安装一次；之后版本可正常自动更新。

### v1.19.0 更新

- 检查更新弹窗显示当前版本、最新版本号和完整更新内容，底部按钮为「更新」「忽略」；忽略只关闭本次提醒，下次检查更新仍会显示。
- 更新下载时如果 GitHub 直连和镜像都偏慢，会弹窗询问「检测的速度过慢，是否手动更新」：选「是」显示蓝奏云密码（`i5k0`）和跳转按钮；选「否」继续自动更新，用最快的线路下完。
- 自动更新下载时持续测速：GitHub 直连或当前加速线路过慢、卡住、下载失败时，自动切换下一条线路，直到找到速度正常的线路。
- 如果所有线路都偏慢，先询问是否手动更新；选择继续后使用测得速度最快的一条下载；每条线路下载完成后都校验文件大小与 SHA-256。
- 更新弹窗会显示当前使用的「加速线路」；README 和下载站的下载按钮默认使用加速链接，蓝奏云和 GitHub 原站仍保留。

### v1.18.1 更新

- 自动更新下载时持续测速：GitHub 直连或当前加速线路过慢、卡住、下载失败时，自动切换下一条线路，直到找到速度正常的线路。
- 如果所有线路都偏慢，会使用测得速度最快的一条继续下载；每条线路下载完成后都校验文件大小与 SHA-256。
- 更新弹窗会显示当前使用的「加速线路」；README 和下载站的下载按钮默认使用加速链接，蓝奏云和 GitHub 原站仍保留。

## 功能

- **多平台下载**：哔哩哔哩、抖音、快手、小红书、微博、央视网等；哔哩哔哩支持 BV 号，分享文本可直接粘贴。
- **关键词搜索**：哔哩哔哩、抖音、小红书等；支持按平台、清晰度、时长等条件筛选。
- **批量下载**：多链接解析、结果多选下载、并发数设置。
- **预览**：不下载先预览，下载完成后可播放本地文件。
- **任务与历史**：底部「任务」查看正在下载的任务和过往下载记录。
- **剪辑与压缩**：简单的视频剪辑、压缩工具。
- **格式转换器**：从电脑导入文件，自动识别可转换格式，可选择另存或覆盖原文件；转换记录持久保存。
- **外观设置**：浅色 / 深色 / 自动主题、强调色；支持导入 PNG / JPG 背景图片，并提供默认开启的「液态玻璃」半透明效果；设置改完自动保存。
- **10 种底部导航**：默认「浮岛让位」悬浮导航，在「我的 → 个性化」可切换伸缩标签、浮岛让位、弹线落点、磨砂透镜、翻面选中、环轨居中、抽屉书签、聚光追踪、双岛开合、星流相连；页面内容与提示自动让位。
- **内置更新**：启动时从 GitHub Releases 读取最新版本和更新内容；弹窗显示当前版本、最新版本号与更新内容，按钮为「更新」「忽略」（忽略只关闭本次提醒，下次检查仍会显示）。下载时显示进度与当前线路，GitHub 过慢或线路失败时自动测速并切换加速线路；所有线路都偏慢时会询问是否手动更新，选「是」显示蓝奏云密码（`i5k0`）和跳转按钮，选「否」用最快线路继续自动更新。支持后台下载，完成后可立即重启安装（也可稍后重启）。旧版 1.16.5 及更早版本仍只有旧的手动下载弹窗。

## 支持的平台

- 哔哩哔哩：原生接口 + WBI 签名，支持 1080P 以上清晰度（填写 Cookie 后）。
- 抖音、快手、小红书：内置解析。
- 央视频、微博、爱奇艺、腾讯视频、优酷、西瓜视频等：通过 yt-dlp 兜底解析。
- 央视频 App 版暂不支持；快手目前没有 yt-dlp 提取器。

> 请遵守各平台用户协议与著作权规定，仅下载你有权保存和使用的内容。部分平台可能需要登录 Cookie。

## 项目结构

```
src/                  Windows 客户端源码
  app/                Node.js 服务端与网页界面
    server.js         本地 HTTP 服务、接口、设置、任务
    web/              index.html / app.js / style.css
    lib/              平台解析、下载、搜索、剪辑、压缩、转换
  webview2.cpp        WebView2 原生窗口外壳
  launcher.c          Win7 32 位启动器
  res.rc              版本资源
  setup*.nsi          NSIS 安装脚本
  setup1200.nsi       1.20.0 安装脚本
  setup1190.nsi       1.19.0 安装脚本（保留）
  setup1181.nsi       1.18.1 安装脚本（保留）
  setup1180.nsi       1.18.0 安装脚本（保留）
下载站/               新版下载站静态站点
网站/                 旧版官网（保留，不再更新）
android/              Android 核心版源码
harmony/              HarmonyOS 源码
```

## 从源码运行

源码版需要本机有 Node.js 22；下载和转换还需要 ffmpeg（非 B 站/抖音/快手/小红书直链、剪辑、压缩、格式转换会用到）和 yt-dlp（更多平台兜底解析）。

```bash
# 在项目根目录
node src/app/server.js --port=8080
# 浏览器打开 http://127.0.0.1:8080
```

`src/app/node_modules` 已随源码提供；如果自行删除了该目录，需要安装 `node-fetch`、`abort-controller`、`iconv-lite`、`crypto-js`、`xhshow-js`、`abogus` 等依赖。工具会从 `ROOT/bin/`、`APP_DIR/bin/` 或系统 `PATH` 中查找 `ffmpeg` 和 `yt-dlp`。

## 打包 Windows 版本

完整步骤见 [`src/打包说明.md`](src/打包说明.md)。大致流程：

1. 用 MinGW-w64 编译 `src/webview2.cpp`（x64）和 `src/launcher.c`（Win7 32 位）。
2. 把 `src/app/`、`使用说明.txt`、`先看这里.txt`、启动器和运行库放进 `VideoHub/`。
3. 生成便携版 zip，或用 `makensis` 执行 `src/setup1200.nsi` 和 `src/setupwin7.nsi` 生成安装版。
4. 安装包作为 Release 附件上传（单个文件建议不超过 2GB）；源代码、下载站和旧官网不提交到公开仓库。

## 说明

- 源码里的 `package.json` 目前没有声明 `dependencies`，以实际随仓库提供的 `node_modules` 为准。
- 本项目代码作者为 VideoHub；仓库暂未附带开源许可证文件。
- 发布新版本时请同步更新 `下载站/` 和 `src/app/server.js` 中的 `VERSION`。
- 公开 GitHub 仓库只保留下载说明和 Release 安装包；源代码、下载站、旧官网不公开。
