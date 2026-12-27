# 视频聚合下载器（VideoHub）

Windows 桌面视频下载工具，当前版本 **v1.18.1**。

## 下载

默认使用加速线路（第三方代理 `ghproxy.net`）。如果失效，可打开 [GitHub 原发布页 v1.18.1](https://github.com/mctangrc/tangchenvideo/releases/tag/v1.18.1) 或 [全部版本](https://github.com/mctangrc/tangchenvideo/releases)；备用蓝奏云：<https://wwawp.lanzouu.com/b01jtmhd7a>（密码 `i5k0`）。

| 文件 | 适用系统 | 说明 |
| --- | --- | --- |
| [VideoHub-1.18.1-Setup-x64.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.18.1/VideoHub-1.18.1-Setup-x64.exe) | Windows 10 / 11 64 位 | 安装版 |
| [VideoHub-1.18.1-Portable-x64.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.18.1/VideoHub-1.18.1-Portable-x64.zip) | Windows 10 / 11 64 位 | 便携版，解压后双击 `VideoHub.exe` |
| [VideoHub-1.18.1-Setup-Win7-x86.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.18.1/VideoHub-1.18.1-Setup-Win7-x86.exe) | Windows 7 / 8 32 位 | 兼容版安装版 |
| [VideoHub-1.18.1-Portable-Win7-x86.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.18.1/VideoHub-1.18.1-Portable-Win7-x86.zip) | Windows 7 / 8 32 位 | 兼容版便携版，解压后双击 `VideoHub.exe` |

安装包 / 压缩包里附带 `使用说明.txt` 和 `先看这里.txt`。

## v1.18.1 更新

- 内置更新下载时持续测速：GitHub 直连或当前加速线路过慢、卡住、下载失败时，自动切换下一条线路，直到找到速度正常的线路。
- 所有线路都偏慢时，使用测得速度最快的一条继续下载；每条线路下载完成后都校验文件大小与 SHA-256。
- 更新弹窗显示当前使用的「加速线路」；README 和下载站默认使用加速下载链接，蓝奏云与 GitHub 原发布页仍然保留。
- 保留 v1.18.0 的 10 种底部导航样式。

旧版 1.16.5 及更早版本仍只有手动下载弹窗，需要手动安装一次新版本后才有内置更新流程。
