/* 视频聚合下载器 · Windows 启动器
 * 用自带的 node\node.exe 跑 app\server.js，随后由服务端打开浏览器
 */
#include <windows.h>
#include <stdio.h>
#include <string.h>

#define APP_TITLE "视频聚合下载器"

static void say(const char *msg, UINT icon) {
    MessageBoxA(NULL, msg, APP_TITLE, MB_OK | icon);
}

static int exists(const char *p) {
    return GetFileAttributesA(p) != INVALID_FILE_ATTRIBUTES;
}

static void exe_dir(char *out, size_t outsz) {
    char buf[MAX_PATH];
    DWORD n = GetModuleFileNameA(NULL, buf, MAX_PATH);
    if (!n) { out[0] = 0; return; }
    char *slash = strrchr(buf, '\\');
    if (slash) *slash = 0;
    snprintf(out, outsz, "%s", buf);
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE hPrev, LPSTR cmdline, int show) {
    (void) hInst; (void) hPrev; (void) cmdline; (void) show;

    char dir[MAX_PATH];
    exe_dir(dir, sizeof dir);

    char node[MAX_PATH], js[MAX_PATH];
    snprintf(node, sizeof node, "%s\\node\\node.exe", dir);
    snprintf(js, sizeof js, "%s\\app\\server.js", dir);

    if (!exists(node)) {
        say("缺少运行环境：node\\node.exe\r\n\r\n请把压缩包完整解压后再运行，\r\n不要只复制 exe。", MB_ICONERROR);
        return 1;
    }
    if (!exists(js)) {
        say("缺少程序文件：app\\server.js\r\n\r\n请重新解压完整目录。", MB_ICONERROR);
        return 1;
    }

    char cmd[2048];
    snprintf(cmd, sizeof cmd, "\"%s\" \"%s\"", node, js);

    /* Node 13（Win7 版）不认识较新的 NODE_OPTIONS，清除以免启动报错 */
    SetEnvironmentVariableA("NODE_OPTIONS", NULL);

    STARTUPINFOA si;
    PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof si);
    si.cb = sizeof si;
    ZeroMemory(&pi, sizeof pi);

    if (!CreateProcessA(NULL, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, dir, &si, &pi)) {
        char msg[600];
        snprintf(msg, sizeof msg,
                 "启动失败（错误码 %lu）。\r\n\r\n"
                 "可能是杀毒软件拦截了 node.exe，\r\n"
                 "把它加入信任后重试。", GetLastError());
        say(msg, MB_ICONERROR);
        return 1;
    }
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return 0;
}
