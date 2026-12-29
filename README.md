# 视频聚合下载器（VideoHub）

Windows 桌面视频下载工具，当前版本 **v1.20.0**。

## 下载

默认使用加速线路（第三方代理 `ghproxy.net`）。如果失效，可打开 [GitHub 原发布页 v1.20.0](https://github.com/mctangrc/tangchenvideo/releases/tag/v1.20.0) 或 [全部版本](https://github.com/mctangrc/tangchenvideo/releases)；备用蓝奏云：<https://wwawp.lanzouu.com/b01jtmhd7a>（密码 `i5k0`）。

| 文件 | 适用系统 | 说明 |
| --- | --- | --- |
| [VideoHub-1.20.0-Setup-x64.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Setup-x64.exe) | Windows 10 / 11 64 位 | 安装版 |
| [VideoHub-1.20.0-Portable-x64.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Portable-x64.zip) | Windows 10 / 11 64 位 | 便携版，解压后双击 `VideoHub.exe` |
| [VideoHub-1.20.0-Setup-Win7-x86.exe](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Setup-Win7-x86.exe) | Windows 7 / 8 32 位 | 兼容版安装版 |
| [VideoHub-1.20.0-Portable-Win7-x86.zip](https://ghproxy.net/https://github.com/mctangrc/tangchenvideo/releases/download/v1.20.0/VideoHub-1.20.0-Portable-Win7-x86.zip) | Windows 7 / 8 32 位 | 兼容版便携版，解压后双击 `VideoHub.exe` |

安装包 / 压缩包里附带 `使用说明.txt` 和 `先看这里.txt`。

## v1.20.0 更新

- 修复其它平台解析失败或只下载图片的问题：新增好看视频原生解析，普通网页先尝试提取页面视频直链；爱奇艺、优酷、西瓜等受平台限制时给出明确提示，不再回退成图片。
- 修复小红书未登录就获取 Cookie 并退出登录窗口的问题：每次登录前清空旧 Cookie，并检查真实登录状态，游客状态保持登录窗口。
- 修复下载记录标题乱码 / 异常；修复格式转换记录重启后消失，转换记录最多保存 50 条。
- 修复最小化后任务栏没有图标：最小化后任务栏和系统托盘都保留图标。
- 修复自动更新下载后点「重启」不能自动安装：优先使用便携版覆盖，清理残留进程、重试覆盖并校验新版本；失败时回到旧版本并提示。
- 更新弹窗新增「手动下载」按钮，显示蓝奏云密码 `i5k0` 和跳转按钮。
- 「我的」改为下载设置 / 平台登录 / 个性化 / 新手引导 / 关于五个栏目；所有设置改完自动保存，移除底部悬浮保存条；「关于」新增漏洞提交邮箱 `trc20122026@163.com`（优先）、`trc121228@126.com`。

**升级提示**：1.19.0 的更新脚本无法自动完成重启安装，从 1.19.0 升级到 1.20.0 请手动安装一次；之后版本可正常自动更新。
