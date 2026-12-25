# 视频聚合下载器 · HarmonyOS HAP 源码工程

这是 **HarmonyOS NEXT / ArkTS** 的源码工程壳，面向后续在 DevEco Studio 中继续完善并签名。

> 注意：本机没有 HarmonyOS SDK / DevEco / 签名 Profile，本工程未在本机编译验证，也未生成 .hap。

## 当前状态

- 已包含：Stage 模型工程、EntryAbility、ArkWeb `Web` 组件、应用图标、`rawfile/web/` 下的完整 Web 界面资源（与 Android / Windows 版前端同源）。
- **尚未完成**：将核心后端（搜索、解析、下载、预览、历史、设置）从 Android/Kotlin 后端移植到 ArkTS。
- 因此当前构建后只能加载界面/资源，搜索和下载接口会失败；页面顶部有对应提示。
- 本机没有 HarmonyOS SDK / DevEco / 签名 Profile，**没有生成可安装的 .hap**。

## 用 DevEco Studio 打开

1. 用 DevEco Studio 打开 `harmony/` 目录，按提示同步工程。
2. 在 `build-profile.json5` 的 `signingConfigs` 中配置你的华为开发者签名（`.p12`、`.cer`、`.p7b`），或在 DevEco 中使用自动签名。
3. 同步 `oh-package` 依赖后运行 `entry` 模块，确认页面能加载。
4. 后续把 Android 版 `Platforms.kt` / `LocalServer.kt` 的核心逻辑移植到 ArkTS，或改为 WebView + `javaScriptProxy` 的 HTTP 桥接，再移除顶部的提示条。

## 需要的环境

- DevEco Studio 或 HarmonyOS Command Line Tools（Linux/Windows/macOS 版，按你的开发机选择）。
- HarmonyOS SDK（API 12 或更高，按实际工程要求调整 `compatibleSdkVersion`）。
- 华为开发者签名证书与 Profile。

## 文件说明

- `entry/src/main/ets/pages/Index.ets`：ArkWeb Web 组件 + 提示条。
- `entry/src/main/resources/rawfile/web/`：Web 前端资源。
- `entry/src/main/module.json5`：网络权限 `ohos.permission.INTERNET`。
- `README.md`：本说明。
