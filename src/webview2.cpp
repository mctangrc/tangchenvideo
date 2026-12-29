/* 视频聚合下载器 · Windows 窗口壳（WebView2）
 * 启动自带的 node 服务，再用系统 WebView2 打开界面（独立窗口，不弹浏览器）。
 * 无 WebView2 运行时时退回默认浏览器，不影响使用。
 */
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <objbase.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <wininet.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "WebView2.h"

typedef HRESULT (STDAPICALLTYPE *CreateEnvFn)(PCWSTR, PCWSTR,
    ICoreWebView2EnvironmentOptions*, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*);

static HWND g_hwnd = nullptr;
static HANDLE g_nodeProc = nullptr;
static int g_port = 0;
static ICoreWebView2Controller* g_controller = nullptr;
static ICoreWebView2* g_webview = nullptr;
static ICoreWebView2Environment* g_env = nullptr;
static std::wstring g_url;
static std::wstring g_portFile;
static bool g_browserFallback = false;
static bool g_started = false;

static HICON g_icon = nullptr;
static NOTIFYICONDATAW g_tray = {};
static bool g_trayAdded = false;
static const UINT WM_TRAYICON = WM_APP + 1;
static UINT g_taskbarCreatedMsg = 0;
static ITaskbarList3* g_taskbar = nullptr;

static HWND g_loginHwnd = nullptr;
static ICoreWebView2Controller* g_loginController = nullptr;
static ICoreWebView2* g_loginWebview = nullptr;
static std::wstring g_loginPlatform;
static std::wstring g_loginUrl;
static bool g_loginSending = false;
static bool g_loginNeedNavigate = false;
static ULONGLONG g_loginReadyAt = 0;
static ULONGLONG g_loginNextPollAt = 0;
static bool g_forceClose = false;

static void WebViewFailed();
static void AddTrayIcon();
static void RemoveTrayIcon();
static void ShowMainWindow();
static void ShowTrayBalloon(const std::wstring& title, const std::wstring& text);
static void StartPlatformLogin(const std::wstring& platform);

// ── 小工具 ──
static std::wstring ExeDir() {
  wchar_t buf[MAX_PATH] = {0};
  GetModuleFileNameW(nullptr, buf, MAX_PATH);
  std::wstring s(buf);
  size_t p = s.find_last_of(L"\\/");
  return p == std::wstring::npos ? s : s.substr(0, p);
}

static void MsgError(const wchar_t* text) {
  MessageBoxW(nullptr, text, L"视频聚合下载器", MB_OK | MB_ICONERROR);
}

static std::string HttpGet(const std::wstring& path, int timeoutMs) {
  std::string out;
  if (!g_port) return out;
  wchar_t url[256];
  swprintf(url, 256, L"http://127.0.0.1:%d%s", g_port, path.c_str());
  HINTERNET inet = InternetOpenW(L"VideoHub", INTERNET_OPEN_TYPE_DIRECT, nullptr, nullptr, 0);
  if (!inet) return out;
  InternetSetOptionW(inet, INTERNET_OPTION_CONNECT_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
  InternetSetOptionW(inet, INTERNET_OPTION_RECEIVE_TIMEOUT, &timeoutMs, sizeof(timeoutMs));
  HINTERNET req = InternetOpenUrlW(inet, url, nullptr, 0,
      INTERNET_FLAG_NO_CACHE_WRITE | INTERNET_FLAG_RELOAD | INTERNET_FLAG_NO_UI, timeoutMs);
  if (req) {
    char buf[65536];
    DWORD got = 0, total = 0;
    while (total + 1 < sizeof(buf) &&
           InternetReadFile(req, buf + total, (DWORD)(sizeof(buf) - 1 - total), &got) && got > 0) {
      total += got;
    }
    buf[total] = 0;
    out.assign(buf, total);
    InternetCloseHandle(req);
  }
  InternetCloseHandle(inet);
  return out;
}

static int GetActiveCount() {
  std::string s = HttpGet(L"/api/tasks", 3000);
  size_t p = s.find("\"active\":");
  if (p == std::string::npos) return 0;
  return atoi(s.c_str() + p + 9);
}

static std::wstring Utf8ToWide(const std::string& s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  if (n <= 0) return L"";
  std::wstring w((size_t)n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
  return w;
}

static void AddTrayIcon() {
  if (g_trayAdded || !g_hwnd) return;
  ZeroMemory(&g_tray, sizeof(g_tray));
  g_tray.cbSize = sizeof(g_tray);
  g_tray.hWnd = g_hwnd;
  g_tray.uID = 1;
  g_tray.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
  g_tray.uCallbackMessage = WM_TRAYICON;
  g_tray.hIcon = g_icon ? g_icon : LoadIconW(nullptr, IDI_APPLICATION);
  lstrcpynW(g_tray.szTip, L"视频聚合下载器", (int)(sizeof(g_tray.szTip) / sizeof(wchar_t)));
  g_trayAdded = Shell_NotifyIconW(NIM_ADD, &g_tray) != FALSE;
}

static void RemoveTrayIcon() {
  if (!g_trayAdded) return;
  Shell_NotifyIconW(NIM_DELETE, &g_tray);
  g_trayAdded = false;
}

static void ShowMainWindow() {
  if (!g_hwnd) return;
  if (IsIconic(g_hwnd)) ShowWindow(g_hwnd, SW_RESTORE);
  else ShowWindow(g_hwnd, SW_SHOW);
  SetForegroundWindow(g_hwnd);
  if (g_controller) g_controller->put_IsVisible(TRUE);
}

static void ShowTrayBalloon(const std::wstring& title, const std::wstring& text) {
  if (!g_trayAdded) AddTrayIcon();
  if (!g_trayAdded) return;
  NOTIFYICONDATAW nid = g_tray;
  nid.uFlags = NIF_INFO;
  lstrcpynW(nid.szInfoTitle, title.c_str(), (int)(sizeof(nid.szInfoTitle) / sizeof(wchar_t)));
  lstrcpynW(nid.szInfo, text.c_str(), (int)(sizeof(nid.szInfo) / sizeof(wchar_t)));
  nid.dwInfoFlags = NIIF_INFO;
  Shell_NotifyIconW(NIM_MODIFY, &nid);
}

static void UpdateTaskbarProgress(int active, int percent) {
  if (!g_taskbar || !g_hwnd) return;
  if (active <= 0) {
    g_taskbar->SetProgressState(g_hwnd, TBPF_NOPROGRESS);
    return;
  }
  if (percent < 0) {
    g_taskbar->SetProgressState(g_hwnd, TBPF_INDETERMINATE);
    return;
  }
  if (percent > 100) percent = 100;
  g_taskbar->SetProgressState(g_hwnd, TBPF_NORMAL);
  g_taskbar->SetProgressValue(g_hwnd, (ULONGLONG)percent, 100);
}

static void PollWrapperState() {
  if (!g_port || !g_hwnd) return;
  std::string s = HttpGet(L"/api/wrapper/poll", 1200);
  if (s.empty()) return;
  int active = 0;
  int percent = -1;
  std::vector<std::string> events;
  size_t pos = 0;
  while (pos < s.size()) {
    size_t end = s.find('\n', pos);
    if (end == std::string::npos) end = s.size();
    std::string line = s.substr(pos, end - pos);
    if (line.rfind("active=", 0) == 0) active = atoi(line.c_str() + 7);
    else if (line.rfind("percent=", 0) == 0) percent = atoi(line.c_str() + 8);
    else if (line.rfind("event=", 0) == 0) events.push_back(line.substr(6));
    if (end == s.size()) break;
    pos = end + 1;
  }
  UpdateTaskbarProgress(active, percent);
  if (!events.empty()) {
    std::wstring msg;
    if (events.size() == 1) {
      msg = Utf8ToWide(events[0]) + L" 下载完成";
    } else {
      msg = std::to_wstring(events.size()) + L" 个下载完成：";
      for (size_t i = 0; i < events.size() && i < 2; i++) {
        if (i) msg += L"、";
        msg += Utf8ToWide(events[i]);
      }
      if (events.size() > 2) msg += L" 等";
    }
    ShowTrayBalloon(L"下载完成", msg);
  }
}

static void StopNode() {
  if (!g_nodeProc) return;
  if (g_port) HttpGet(L"/api/quit", 1500);
  if (WaitForSingleObject(g_nodeProc, 2000) == WAIT_TIMEOUT) {
    TerminateProcess(g_nodeProc, 0);
  }
  CloseHandle(g_nodeProc);
  g_nodeProc = nullptr;
}

static bool StartNode(const std::wstring& dir) {
  std::wstring nodeExe = dir + L"\\node\\node.exe";
  std::wstring serverJs = dir + L"\\app\\server.js";
  if (GetFileAttributesW(nodeExe.c_str()) == INVALID_FILE_ATTRIBUTES) {
    MsgError(L"缺少运行环境：node\\node.exe\r\n\r\n请把压缩包完整解压后再运行，\r\n不要只复制 exe。");
    return false;
  }
  if (GetFileAttributesW(serverJs.c_str()) == INVALID_FILE_ATTRIBUTES) {
    MsgError(L"缺少程序文件：app\\server.js\r\n\r\n请重新解压完整目录。");
    return false;
  }
  std::wstring cmd = L"\"" + nodeExe + L"\" \"" + serverJs + L"\" --no-open --port-file=\"" + g_portFile + L"\"";
  std::wstring mutableCmd = cmd;
  STARTUPINFOW si;
  ZeroMemory(&si, sizeof(si));
  si.cb = sizeof(si);
  PROCESS_INFORMATION pi;
  ZeroMemory(&pi, sizeof(pi));
  if (!CreateProcessW(nullptr, &mutableCmd[0], nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
                      nullptr, dir.c_str(), &si, &pi)) {
    wchar_t msg[600];
    swprintf(msg, 600,
        L"启动失败（错误码 %lu）。\r\n\r\n可能是杀毒软件拦截了 node.exe，\r\n把它加入信任后重试。", GetLastError());
    MsgError(msg);
    return false;
  }
  g_nodeProc = pi.hProcess;
  CloseHandle(pi.hThread);
  return true;
}

static bool WaitForPort(const std::wstring& file, int& port, DWORD timeoutMs) {
  ULONGLONG start = GetTickCount64();
  while (GetTickCount64() - start < timeoutMs) {
    HANDLE h = CreateFileW(file.c_str(), GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h != INVALID_HANDLE_VALUE) {
      char buf[32] = {0};
      DWORD n = 0;
      ReadFile(h, buf, sizeof(buf) - 1, &n, nullptr);
      CloseHandle(h);
      if (n > 0) {
        int p = atoi(buf);
        if (p > 0) { port = p; return true; }
      }
    }
    Sleep(100);
  }
  return false;
}

// ── 选文件夹 ──
static std::wstring PickFolder() {
  std::wstring result;
  IFileOpenDialog* dlg = nullptr;
  if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_ALL,
                                 IID_PPV_ARGS(&dlg))) && dlg) {
    DWORD opts = 0;
    if (SUCCEEDED(dlg->GetOptions(&opts))) {
      dlg->SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
    }
    if (SUCCEEDED(dlg->Show(g_hwnd))) {
      IShellItem* item = nullptr;
      if (SUCCEEDED(dlg->GetResult(&item)) && item) {
        PWSTR path = nullptr;
        if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path)) && path) {
          result = path;
          CoTaskMemFree(path);
        }
        item->Release();
      }
    }
    dlg->Release();
  }
  return result;
}

// ── 选文件 ──
static std::wstring PickMediaFile() {
  std::wstring result;
  IFileOpenDialog* dlg = nullptr;
  if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_ALL,
                                 IID_PPV_ARGS(&dlg))) && dlg) {
    DWORD opts = 0;
    if (SUCCEEDED(dlg->GetOptions(&opts))) {
      dlg->SetOptions(opts | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
    }
    const COMDLG_FILTERSPEC types[] = {
      { L"媒体文件（视频 / 音频 / 图片）", L"*.mp4;*.mkv;*.mov;*.webm;*.avi;*.flv;*.m4v;*.wmv;*.ts;*.mpg;*.mpeg;*.3gp;*.mp3;*.m4a;*.wav;*.flac;*.aac;*.ogg;*.opus;*.wma;*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif;*.tif;*.tiff;*.avif;*.heic" },
      { L"所有文件", L"*.*" },
    };
    dlg->SetFileTypes(2, types);
    dlg->SetTitle(L"选择要转换的文件");
    if (SUCCEEDED(dlg->Show(g_hwnd))) {
      IShellItem* item = nullptr;
      if (SUCCEEDED(dlg->GetResult(&item)) && item) {
        PWSTR path = nullptr;
        if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path)) && path) {
          result = path;
          CoTaskMemFree(path);
        }
        item->Release();
      }
    }
    dlg->Release();
  }
  return result;
}

static void AddPathFromItem(IShellItem* item, std::vector<std::wstring>& out) {
  if (!item) return;
  PWSTR path = nullptr;
  if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path)) && path) {
    out.push_back(path);
    CoTaskMemFree(path);
  }
}

static std::vector<std::wstring> PickFiles(const wchar_t* title,
                                           const COMDLG_FILTERSPEC* types, UINT typeCount,
                                           bool multi) {
  std::vector<std::wstring> out;
  IFileOpenDialog* dlg = nullptr;
  if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_ALL,
                                 IID_PPV_ARGS(&dlg))) && dlg) {
    DWORD opts = 0;
    if (SUCCEEDED(dlg->GetOptions(&opts))) {
      DWORD flags = opts | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST;
      if (multi) flags |= FOS_ALLOWMULTISELECT;
      dlg->SetOptions(flags);
    }
    if (title) dlg->SetTitle(title);
    if (types) dlg->SetFileTypes(typeCount, types);
    if (SUCCEEDED(dlg->Show(g_hwnd))) {
      if (multi) {
        IShellItemArray* items = nullptr;
        if (SUCCEEDED(dlg->GetResults(&items)) && items) {
          DWORD count = 0;
          items->GetCount(&count);
          for (DWORD i = 0; i < count; i++) {
            IShellItem* item = nullptr;
            if (SUCCEEDED(items->GetItemAt(i, &item)) && item) {
              AddPathFromItem(item, out);
              item->Release();
            }
          }
          items->Release();
        }
      } else {
        IShellItem* item = nullptr;
        if (SUCCEEDED(dlg->GetResult(&item)) && item) {
          AddPathFromItem(item, out);
          item->Release();
        }
      }
    }
    dlg->Release();
  }
  return out;
}

// ── WebView2 事件处理 ──
class NewWindowHandler : public ICoreWebView2NewWindowRequestedEventHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2NewWindowRequestedEventHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) override {
    LPWSTR uri = nullptr;
    if (args && SUCCEEDED(args->get_Uri(&uri)) && uri) {
      ShellExecuteW(nullptr, L"open", uri, nullptr, nullptr, SW_SHOWNORMAL);
      CoTaskMemFree(uri);
    }
    if (args) args->put_Handled(TRUE);
    return S_OK;
  }
};

class MessageHandler : public ICoreWebView2WebMessageReceivedEventHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2WebMessageReceivedEventHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) override {
    LPWSTR msg = nullptr;
    if (args && SUCCEEDED(args->TryGetWebMessageAsString(&msg)) && msg) {
      std::wstring s(msg);
      CoTaskMemFree(msg);
      if (s == L"pickFolder") {
        std::wstring dir = PickFolder();
        if (!dir.empty() && g_webview) {
          std::wstring payload = L"dirname:" + dir;
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickFile") {
        std::wstring file = PickMediaFile();
        if (!file.empty() && g_webview) {
          std::wstring payload = L"filepath:" + file;
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickVideos") {
        static const COMDLG_FILTERSPEC types[] = {
          { L"视频文件", L"*.mp4;*.mkv;*.mov;*.webm;*.avi;*.flv;*.m4v;*.wmv;*.ts;*.mpg;*.mpeg;*.3gp" },
          { L"所有文件", L"*.*" },
        };
        std::vector<std::wstring> files = PickFiles(L"选择要剪辑的视频（可多选）", types, 2, true);
        if (!files.empty() && g_webview) {
          std::wstring payload = L"filepaths:";
          for (size_t i = 0; i < files.size(); i++) {
            if (i) payload += L"\n";
            payload += files[i];
          }
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickMediaFiles") {
        static const COMDLG_FILTERSPEC types[] = {
          { L"媒体文件", L"*.mp4;*.mkv;*.mov;*.webm;*.avi;*.flv;*.m4v;*.wmv;*.ts;*.mpg;*.mpeg;*.3gp;*.mp3;*.m4a;*.wav;*.flac;*.ogg;*.opus;*.aac;*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif;*.tif;*.tiff" },
          { L"所有文件", L"*.*" },
        };
        std::vector<std::wstring> files = PickFiles(L"选择要批量处理的文件（可多选）", types, 2, true);
        if (!files.empty() && g_webview) {
          std::wstring payload = L"mediapaths:";
          for (size_t i = 0; i < files.size(); i++) {
            if (i) payload += L"\n";
            payload += files[i];
          }
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickCompressFiles") {
        static const COMDLG_FILTERSPEC types[] = {
          { L"媒体文件", L"*.mp4;*.mkv;*.mov;*.webm;*.avi;*.flv;*.m4v;*.wmv;*.ts;*.mpg;*.mpeg;*.3gp;*.mp3;*.m4a;*.wav;*.flac;*.ogg;*.opus;*.aac;*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif;*.tif;*.tiff" },
          { L"所有文件", L"*.*" },
        };
        std::vector<std::wstring> files = PickFiles(L"选择要极限压缩的文件（可多选）", types, 2, true);
        if (!files.empty() && g_webview) {
          std::wstring payload = L"compresspaths:";
          for (size_t i = 0; i < files.size(); i++) {
            if (i) payload += L"\n";
            payload += files[i];
          }
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickSubtitle") {
        static const COMDLG_FILTERSPEC types[] = {
          { L"SRT 字幕文件", L"*.srt" },
          { L"所有文件", L"*.*" },
        };
        std::vector<std::wstring> files = PickFiles(L"选择 SRT 字幕文件", types, 2, false);
        if (!files.empty() && g_webview) {
          std::wstring payload = L"subtitlepath:" + files[0];
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"pickImage") {
        static const COMDLG_FILTERSPEC types[] = {
          { L"图片文件", L"*.png;*.jpg;*.jpeg;*.webp;*.bmp" },
          { L"所有文件", L"*.*" },
        };
        std::vector<std::wstring> files = PickFiles(L"选择水印图片", types, 2, false);
        if (!files.empty() && g_webview) {
          std::wstring payload = L"imagepath:" + files[0];
          g_webview->PostWebMessageAsString(payload.c_str());
        }
      } else if (s == L"login:bili") {
        StartPlatformLogin(L"bili");
      } else if (s == L"login:douyin") {
        StartPlatformLogin(L"douyin");
      } else if (s == L"login:xhs") {
        StartPlatformLogin(L"xhs");
      } else if (s == L"quitApp") {
        if (g_hwnd) PostMessageW(g_hwnd, WM_CLOSE, 0, 0);
      } else if (s == L"quitForUpdate") {
        // 更新程序已经启动，必须立即退出，不能被「还有下载任务」的确认框拦住。
        g_forceClose = true;
        if (g_hwnd) PostMessageW(g_hwnd, WM_CLOSE, 0, 0);
      }
    }
    return S_OK;
  }
};

class NavigationHandler : public ICoreWebView2NavigationCompletedEventHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2NavigationCompletedEventHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs* args) override {
    BOOL ok = FALSE;
    if (args && SUCCEEDED(args->get_IsSuccess(&ok)) && !ok && g_hwnd) {
      MessageBoxW(g_hwnd, L"界面加载失败，请重新打开程序。", L"视频聚合下载器", MB_OK | MB_ICONERROR);
    }
    return S_OK;
  }
};

class ControllerHandler : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT hr, ICoreWebView2Controller* controller) override {
    if (FAILED(hr) || !controller) {
      if (g_hwnd) {
        MessageBoxW(g_hwnd, L"界面启动失败。", L"视频聚合下载器", MB_OK | MB_ICONERROR);
        PostMessageW(g_hwnd, WM_CLOSE, 0, 0);
      }
      return S_OK;
    }
    g_controller = controller;
    controller->AddRef();
    if (SUCCEEDED(controller->get_CoreWebView2(&g_webview)) && g_webview) {
      RECT rc;
      GetClientRect(g_hwnd, &rc);
      controller->put_Bounds(rc);

      ICoreWebView2Settings* settings = nullptr;
      if (SUCCEEDED(g_webview->get_Settings(&settings)) && settings) {
        settings->put_IsStatusBarEnabled(FALSE);
        settings->Release();
      }
      EventRegistrationToken token;
      g_webview->add_NewWindowRequested(new NewWindowHandler(), &token);
      g_webview->add_WebMessageReceived(new MessageHandler(), &token);
      g_webview->add_NavigationCompleted(new NavigationHandler(), &token);
    }
    controller->put_IsVisible(TRUE);
    if (g_webview) g_webview->Navigate(g_url.c_str());
    return S_OK;
  }
};

class EnvHandler : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT hr, ICoreWebView2Environment* env) override {
    if (FAILED(hr) || !env) {
      WebViewFailed();
      return S_OK;
    }
    g_env = env;
    env->AddRef();
    env->CreateCoreWebView2Controller(g_hwnd, new ControllerHandler());
    return S_OK;
  }
};

// ── 平台登录窗口 ──
static void RequestLoginCookies(bool manual);
static LRESULT CALLBACK LoginWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);

static void PositionLoginChildren(HWND hwnd) {
  if (!hwnd) return;
  RECT rc;
  GetClientRect(hwnd, &rc);
  HWND text = GetDlgItem(hwnd, 1000);
  if (text) {
    int tw = rc.right - 200;
    if (tw < 0) tw = 0;
    MoveWindow(text, 12, 12, tw, 20, TRUE);
  }
  HWND btn = GetDlgItem(hwnd, 1001);
  if (btn) {
    int bw = 160;
    int bx = rc.right - bw - 12;
    if (bx < 0) bx = 0;
    MoveWindow(btn, bx, 8, bw, 28, TRUE);
  }
  if (g_loginController) {
    RECT bounds;
    bounds.left = 0;
    bounds.top = 46;
    bounds.right = rc.right;
    bounds.bottom = rc.bottom;
    if (bounds.bottom < bounds.top) bounds.bottom = bounds.top;
    g_loginController->put_Bounds(bounds);
  }
}

static void FinishPlatformLogin(const std::wstring& platform, const std::wstring& cookie) {
  if (cookie.empty()) return;
  if (g_webview) {
    std::wstring payload = L"cookies:" + platform + L"\n" + cookie;
    g_webview->PostWebMessageAsString(payload.c_str());
  }
  if (g_loginHwnd && IsWindow(g_loginHwnd)) PostMessageW(g_loginHwnd, WM_CLOSE, 0, 0);
  ShowMainWindow();
}

static const wchar_t* kXhsLoginCheckJs =
    L"(() => { try {"
    L" const u = window.__INITIAL_STATE__ && window.__INITIAL_STATE__.user;"
    L" if (!u) return 0;"
    L" const info = u.userInfo && (u.userInfo.value || u.userInfo);"
    L" if (info && info.guest) return 0;"
    L" if (u.loggedIn === true) return 1;"
    L" if (info && (info.userId || info.user_id || info.nickname || info.nickName || info.userName)) return 1;"
    L" return 0;"
    L"} catch (e) { return 0; } })()";

// 只凭 Cookie 名字判断会把小红书的游客会话误当成登录成功。
// 这里读取页面已经注水的登录态，确认不是 guest 后才接受 Cookie。
class LoginVerifyHandler : public ICoreWebView2ExecuteScriptCompletedHandler {
  LONG m_ref = 1;
  std::wstring m_platform;
  std::wstring m_cookie;
  HWND m_owner;
  bool m_manual;
public:
  LoginVerifyHandler(const std::wstring& platform, const std::wstring& cookie, HWND owner, bool manual)
      : m_platform(platform), m_cookie(cookie), m_owner(owner), m_manual(manual) {}
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2ExecuteScriptCompletedHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT errorCode, LPCWSTR resultJson) override {
    if (!m_owner || m_owner != g_loginHwnd || !IsWindow(m_owner)) return S_OK;
    bool loggedIn = SUCCEEDED(errorCode) && resultJson && (std::wstring(resultJson) == L"1");
    g_loginSending = false;
    if (loggedIn) {
      FinishPlatformLogin(m_platform, m_cookie);
      return S_OK;
    }
    if (IsWindow(m_owner)) {
      SetDlgItemTextW(m_owner, 1000, L"还没有检测到登录成功，请继续在页面里完成登录…");
    }
    if (m_manual) {
      MessageBoxW(m_owner, L"还没有检测到登录成功。\n\n请先在打开的页面里登录小红书（不是游客状态），再点「立即保存 Cookie」。",
                  L"视频聚合下载器", MB_OK | MB_ICONINFORMATION);
    }
    return S_OK;
  }
};

class LoginCookieHandler : public ICoreWebView2GetCookiesCompletedHandler {
  LONG m_ref = 1;
  std::wstring m_platform;
  HWND m_owner;
  bool m_manual;
public:
  LoginCookieHandler(const std::wstring& platform, HWND owner, bool manual)
      : m_platform(platform), m_owner(owner), m_manual(manual) {}
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2GetCookiesCompletedHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT errorCode, ICoreWebView2CookieList* result) override {
    g_loginSending = false;
    if (!m_owner || m_owner != g_loginHwnd || !IsWindow(m_owner)) return S_OK;
    if (FAILED(errorCode) || !result) {
      if (m_manual) {
        MessageBoxW(m_owner, L"读取浏览器 Cookie 失败，请稍后再试。", L"视频聚合下载器", MB_OK | MB_ICONWARNING);
      }
      return S_OK;
    }
    UINT32 count = 0;
    result->get_Count(&count);
    std::wstring cookie;
    bool hasSess = false, hasDouyin = false, hasXhs = false;
    for (UINT32 i = 0; i < count; i++) {
      ICoreWebView2Cookie* c = nullptr;
      if (FAILED(result->GetValueAtIndex(i, &c)) || !c) continue;
      LPWSTR name = nullptr;
      LPWSTR value = nullptr;
      if (SUCCEEDED(c->get_Name(&name)) && name && SUCCEEDED(c->get_Value(&value)) && value) {
        std::wstring n(name);
        if (n == L"SESSDATA") hasSess = true;
        else if (n == L"sessionid" || n == L"sessionid_ss") hasDouyin = true;
        else if (n == L"web_session") hasXhs = true;
        if (!cookie.empty()) cookie += L"; ";
        cookie += n + L"=" + std::wstring(value);
      }
      if (name) CoTaskMemFree(name);
      if (value) CoTaskMemFree(value);
      c->Release();
    }
    bool ok = false;
    if (m_platform == L"bili") ok = hasSess;
    else if (m_platform == L"douyin") ok = hasDouyin;
    else if (m_platform == L"xhs") ok = hasXhs;
    if (!ok) {
      if (m_manual) {
        std::wstring msg = L"还没有检测到登录成功。\n\n请先在页面里完成登录，页面显示已登录后再点「立即保存 Cookie」。";
        if (m_platform == L"bili") msg += L"\n\n没有找到 SESSDATA。";
        else if (m_platform == L"douyin") msg += L"\n\n没有找到 sessionid。";
        else msg += L"\n\n没有找到 web_session。";
        MessageBoxW(m_owner, msg.c_str(), L"视频聚合下载器", MB_OK | MB_ICONINFORMATION);
      }
      return S_OK;
    }
    if (cookie.empty()) return S_OK;
    if (m_platform == L"xhs" && g_loginWebview) {
      // 先保留发送状态，等页面脚本确认登录态后再接收 Cookie。
      g_loginSending = true;
      g_loginWebview->ExecuteScript(kXhsLoginCheckJs, new LoginVerifyHandler(m_platform, cookie, m_owner, m_manual));
      return S_OK;
    }
    FinishPlatformLogin(m_platform, cookie);
    return S_OK;
  }
};

static void RequestLoginCookies(bool manual) {
  if (!g_loginWebview || !g_loginHwnd || g_loginSending) return;
  ICoreWebView2_2* wv2 = nullptr;
  if (FAILED(g_loginWebview->QueryInterface(IID_ICoreWebView2_2, (void**)&wv2)) || !wv2) {
    if (manual) {
      MessageBoxW(g_loginHwnd, L"当前 WebView2 版本不支持自动读取 Cookie，请改用手动复制。", L"视频聚合下载器", MB_OK | MB_ICONWARNING);
    }
    return;
  }
  ICoreWebView2CookieManager* cm = nullptr;
  HRESULT hr = wv2->get_CookieManager(&cm);
  wv2->Release();
  if (FAILED(hr) || !cm) {
    if (manual) {
      MessageBoxW(g_loginHwnd, L"无法读取浏览器 Cookie，请改用手动复制。", L"视频聚合下载器", MB_OK | MB_ICONWARNING);
    }
    return;
  }
  std::wstring uri;
  if (g_loginPlatform == L"bili") uri = L"https://www.bilibili.com/";
  else if (g_loginPlatform == L"douyin") uri = L"https://www.douyin.com/";
  else if (g_loginPlatform == L"xhs") uri = L"https://www.xiaohongshu.com/";
  if (uri.empty()) { cm->Release(); return; }
  g_loginSending = true;
  hr = cm->GetCookies(uri.c_str(), new LoginCookieHandler(g_loginPlatform, g_loginHwnd, manual));
  cm->Release();
  if (FAILED(hr)) {
    g_loginSending = false;
    if (manual) MessageBoxW(g_loginHwnd, L"读取浏览器 Cookie 失败，请稍后再试。", L"视频聚合下载器", MB_OK | MB_ICONWARNING);
  }
}

class LoginControllerHandler : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
  LONG m_ref = 1;
public:
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler) {
      *ppv = this; AddRef(); return S_OK;
    }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG)InterlockedIncrement(&m_ref); }
  ULONG STDMETHODCALLTYPE Release() override {
    LONG n = InterlockedDecrement(&m_ref);
    if (n == 0) delete this;
    return (ULONG)n;
  }
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT hr, ICoreWebView2Controller* controller) override {
    if (FAILED(hr) || !controller) {
      if (g_loginHwnd) {
        MessageBoxW(g_loginHwnd, L"登录窗口启动失败。", L"视频聚合下载器", MB_OK | MB_ICONERROR);
        PostMessageW(g_loginHwnd, WM_CLOSE, 0, 0);
      }
      return S_OK;
    }
    if (!g_loginHwnd || !IsWindow(g_loginHwnd)) { controller->Release(); return S_OK; }
    g_loginController = controller;
    controller->AddRef();
    PositionLoginChildren(g_loginHwnd);
    if (SUCCEEDED(controller->get_CoreWebView2(&g_loginWebview)) && g_loginWebview) {
      ICoreWebView2Settings* settings = nullptr;
      if (SUCCEEDED(g_loginWebview->get_Settings(&settings)) && settings) {
        settings->put_IsStatusBarEnabled(FALSE);
        settings->Release();
      }
      EventRegistrationToken token;
      g_loginWebview->add_NewWindowRequested(new NewWindowHandler(), &token);
      // 登录窗口和主窗口共用 WebView2 数据目录。打开前清掉旧 Cookie，
      // 否则上一次登录留下的 SESSDATA / web_session 会让窗口刚打开就自动关闭。
      ICoreWebView2_2* wv2 = nullptr;
      if (SUCCEEDED(g_loginWebview->QueryInterface(IID_ICoreWebView2_2, (void**)&wv2)) && wv2) {
        ICoreWebView2CookieManager* cm = nullptr;
        if (SUCCEEDED(wv2->get_CookieManager(&cm)) && cm) {
          cm->DeleteAllCookies();
          cm->Release();
        }
        wv2->Release();
      }
      g_loginNeedNavigate = true;
      g_loginReadyAt = GetTickCount64() + 1200;
    }
    controller->put_IsVisible(TRUE);
    return S_OK;
  }
};

static bool EnsureLoginClass() {
  WNDCLASSEXW wc;
  ZeroMemory(&wc, sizeof(wc));
  wc.cbSize = sizeof(wc);
  wc.style = CS_HREDRAW | CS_VREDRAW;
  wc.lpfnWndProc = LoginWndProc;
  wc.hInstance = GetModuleHandleW(nullptr);
  wc.hIcon = g_icon;
  wc.hIconSm = g_icon;
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
  wc.lpszClassName = L"VideoHubLoginWindow";
  if (RegisterClassExW(&wc)) return true;
  return GetLastError() == ERROR_CLASS_ALREADY_EXISTS;
}

static LRESULT CALLBACK LoginWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  switch (msg) {
    case WM_CREATE: {
      HINSTANCE hinst = ((LPCREATESTRUCTW)lParam)->hInstance;
      HWND text = CreateWindowExW(0, L"STATIC", L"请在页面里完成登录，成功后会自动保存 Cookie 并关闭本窗口。",
                                  WS_CHILD | WS_VISIBLE | SS_LEFT, 12, 12, 600, 20, hwnd, (HMENU)1000, hinst, nullptr);
      HWND btn = CreateWindowExW(0, L"BUTTON", L"立即保存 Cookie",
                                 WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 10, 8, 160, 28, hwnd, (HMENU)1001, hinst, nullptr);
      HFONT font = (HFONT)GetStockObject(DEFAULT_GUI_FONT);
      if (text) SendMessageW(text, WM_SETFONT, (WPARAM)font, TRUE);
      if (btn) SendMessageW(btn, WM_SETFONT, (WPARAM)font, TRUE);
      SetTimer(hwnd, 1, 250, nullptr);
      return 0;
    }
    case WM_SIZE:
      PositionLoginChildren(hwnd);
      return 0;
    case WM_GETMINMAXINFO: {
      MINMAXINFO* m = (MINMAXINFO*)lParam;
      m->ptMinTrackSize.x = 720;
      m->ptMinTrackSize.y = 520;
      return 0;
    }
    case WM_TIMER:
      if (wParam == 1) {
        ULONGLONG now = GetTickCount64();
        if (g_loginNeedNavigate) {
          if (g_loginWebview && now >= g_loginReadyAt) {
            g_loginNeedNavigate = false;
            g_loginNextPollAt = now + 2500;
            g_loginWebview->Navigate(g_loginUrl.c_str());
          }
        } else if (g_loginWebview && now >= g_loginNextPollAt) {
          g_loginNextPollAt = now + 1200;
          RequestLoginCookies(false);
        }
      }
      return 0;
    case WM_COMMAND:
      if (LOWORD(wParam) == 1001 && HIWORD(wParam) == BN_CLICKED) RequestLoginCookies(true);
      return 0;
    case WM_CLOSE:
      DestroyWindow(hwnd);
      return 0;
    case WM_DESTROY:
      KillTimer(hwnd, 1);
      if (g_loginHwnd == hwnd) g_loginHwnd = nullptr;
      g_loginSending = false;
      if (g_loginWebview) { g_loginWebview->Release(); g_loginWebview = nullptr; }
      if (g_loginController) {
        g_loginController->Close();
        g_loginController->Release();
        g_loginController = nullptr;
      }
      return 0;
  }
  return DefWindowProcW(hwnd, msg, wParam, lParam);
}

static void StartPlatformLogin(const std::wstring& platform) {
  std::wstring url, title;
  if (platform == L"bili") {
    url = L"https://passport.bilibili.com/login";
    title = L"哔哩哔哩登录";
  } else if (platform == L"douyin") {
    url = L"https://www.douyin.com/";
    title = L"抖音登录";
  } else if (platform == L"xhs") {
    url = L"https://www.xiaohongshu.com/";
    title = L"小红书登录";
  } else {
    return;
  }
  if (!g_env) {
    MsgError(L"无法打开登录窗口：WebView2 运行环境不可用。\r\n\r\n可以继续在设置里手动粘贴 Cookie。");
    return;
  }
  // 每次重新打开一个干净的登录窗口，避免复用旧页面和旧 Cookie。
  if (g_loginHwnd) {
    HWND old = g_loginHwnd;
    g_loginHwnd = nullptr;
    DestroyWindow(old);
  }
  if (!EnsureLoginClass()) {
    MsgError(L"登录窗口注册失败。");
    return;
  }
  int w = 1000, h = 760;
  int x = 100, y = 80;
  RECT r;
  if (g_hwnd && GetWindowRect(g_hwnd, &r)) {
    x = r.left + ((r.right - r.left) - w) / 2;
    y = r.top + ((r.bottom - r.top) - h) / 2;
  }
  if (x < 0) x = 0;
  if (y < 0) y = 0;
  g_loginPlatform = platform;
  g_loginUrl = url;
  g_loginSending = false;
  g_loginNeedNavigate = false;
  g_loginReadyAt = 0;
  g_loginNextPollAt = 0;
  g_loginHwnd = CreateWindowExW(0, L"VideoHubLoginWindow", title.c_str(), WS_OVERLAPPEDWINDOW,
                                x, y, w, h, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (!g_loginHwnd) {
    g_loginPlatform.clear();
    g_loginUrl.clear();
    MsgError(L"登录窗口创建失败。");
    return;
  }
  ShowWindow(g_loginHwnd, SW_SHOW);
  UpdateWindow(g_loginHwnd);
  g_env->CreateCoreWebView2Controller(g_loginHwnd, new LoginControllerHandler());
}

static void WebViewFailed() {
  g_browserFallback = true;
  MessageBoxW(g_hwnd,
      L"无法创建应用窗口（缺少 Microsoft Edge WebView2 运行时）。\r\n\r\n"
      L"将改用默认浏览器打开界面。建议安装 WebView2 Runtime 以恢复独立窗口。",
      L"视频聚合下载器", MB_OK | MB_ICONWARNING);
  ShellExecuteW(nullptr, L"open", g_url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
  if (g_hwnd) DestroyWindow(g_hwnd);
}

static void StartWebView() {
  wchar_t local[MAX_PATH] = {0};
  if (!GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX_PATH)) {
    GetTempPathW(MAX_PATH, local);
  }
  std::wstring base = std::wstring(local) + L"\\VideoHub";
  CreateDirectoryW(base.c_str(), nullptr);
  std::wstring data = base + L"\\WebView2";
  CreateDirectoryW(data.c_str(), nullptr);

  std::wstring dllPath = ExeDir() + L"\\WebView2Loader.dll";
  HMODULE mod = LoadLibraryW(dllPath.c_str());
  if (!mod) mod = LoadLibraryW(L"WebView2Loader.dll");
  if (!mod) { WebViewFailed(); return; }

  CreateEnvFn createEnv =
      (CreateEnvFn)GetProcAddress(mod, "CreateCoreWebView2EnvironmentWithOptions");
  if (!createEnv) { WebViewFailed(); return; }

  HRESULT hr = createEnv(nullptr, data.c_str(), nullptr, new EnvHandler());
  if (FAILED(hr)) WebViewFailed();
}

// ── 窗口 ──
static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  if (g_taskbarCreatedMsg && msg == g_taskbarCreatedMsg) {
    g_trayAdded = false;
    AddTrayIcon();
    return 0;
  }
  switch (msg) {
    case WM_SIZE:
      // 最小化时交给系统正常处理，保留任务栏图标；托盘图标也仍然可用。
      if (wParam == SIZE_MINIMIZED) {
        AddTrayIcon();
        return 0;
      }
      if (g_controller) {
        RECT rc;
        GetClientRect(hwnd, &rc);
        g_controller->put_Bounds(rc);
      }
      return 0;
    case WM_TIMER:
      if (wParam == 2) PollWrapperState();
      return 0;
    case WM_TRAYICON: {
      UINT mouse = (UINT)lParam;
      if (mouse == WM_LBUTTONUP || mouse == WM_LBUTTONDBLCLK) {
        ShowMainWindow();
        return 0;
      }
      if (mouse == WM_RBUTTONUP) {
        HMENU menu = CreatePopupMenu();
        AppendMenuW(menu, MF_STRING, 1, L"显示主窗口");
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(menu, MF_STRING, 2, L"退出");
        POINT pt;
        GetCursorPos(&pt);
        SetForegroundWindow(hwnd);
        UINT cmd = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, nullptr);
        DestroyMenu(menu);
        PostMessageW(hwnd, WM_NULL, 0, 0);
        if (cmd == 1) ShowMainWindow();
        else if (cmd == 2) {
          ShowMainWindow();
          PostMessageW(hwnd, WM_CLOSE, 0, 0);
        }
      }
      return 0;
    }
    case WM_GETMINMAXINFO: {
      MINMAXINFO* m = (MINMAXINFO*)lParam;
      m->ptMinTrackSize.x = 960;
      m->ptMinTrackSize.y = 640;
      return 0;
    }
    case WM_CLOSE: {
      int active = g_forceClose ? 0 : (g_browserFallback ? 0 : GetActiveCount());
      if (active > 0) {
        wchar_t text[256];
        swprintf(text, 256, L"还有 %d 个下载任务没有完成，退出会中断下载。\r\n\r\n仍然退出吗？", active);
        if (MessageBoxW(hwnd, text, L"视频聚合下载器",
                        MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2) != IDYES) {
          return 0;
        }
      }
      DestroyWindow(hwnd);
      return 0;
    }
    case WM_DESTROY:
      KillTimer(hwnd, 2);
      if (g_loginHwnd) {
        HWND lh = g_loginHwnd;
        g_loginHwnd = nullptr;
        DestroyWindow(lh);
      }
      RemoveTrayIcon();
      if (g_taskbar) { g_taskbar->Release(); g_taskbar = nullptr; }
      if (!g_browserFallback) StopNode();
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(hwnd, msg, wParam, lParam);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, LPWSTR, int nCmdShow) {
  SetProcessDPIAware();
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
  g_taskbarCreatedMsg = RegisterWindowMessageW(L"TaskbarCreated");

  std::wstring dir = ExeDir();

  wchar_t tempPath[MAX_PATH] = {0};
  GetTempPathW(MAX_PATH, tempPath);
  wchar_t fileName[128];
  swprintf(fileName, 128, L"videohub-port-%lu.txt", GetCurrentProcessId());
  g_portFile = std::wstring(tempPath) + fileName;
  DeleteFileW(g_portFile.c_str());

  if (!StartNode(dir)) return 1;

  int port = 0;
  if (!WaitForPort(g_portFile, port, 30000)) {
    MsgError(L"程序启动超时：后台服务没有响应。\r\n\r\n请检查杀毒软件是否拦截了 node.exe。");
    StopNode();
    return 1;
  }
  g_port = port;
  g_url = L"http://127.0.0.1:" + std::to_wstring(port) + L"/";

  WNDCLASSEXW wc;
  ZeroMemory(&wc, sizeof(wc));
  wc.cbSize = sizeof(wc);
  wc.style = CS_HREDRAW | CS_VREDRAW;
  wc.lpfnWndProc = WndProc;
  wc.hInstance = hInst;
  wc.hIcon = (HICON)LoadImageW(hInst, MAKEINTRESOURCEW(1), IMAGE_ICON, 32, 32, LR_DEFAULTCOLOR);
  wc.hIconSm = (HICON)LoadImageW(hInst, MAKEINTRESOURCEW(1), IMAGE_ICON, 16, 16, LR_DEFAULTCOLOR);
  g_icon = wc.hIcon;
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
  wc.lpszClassName = L"VideoHubMainWindow";
  if (!RegisterClassExW(&wc)) {
    MsgError(L"窗口注册失败。");
    StopNode();
    return 1;
  }

  int w = 1200, h = 820;
  int sx = GetSystemMetrics(SM_CXSCREEN);
  int sy = GetSystemMetrics(SM_CYSCREEN);
  g_hwnd = CreateWindowExW(0, wc.lpszClassName, L"视频聚合下载器", WS_OVERLAPPEDWINDOW,
                           (sx - w) / 2, (sy - h) / 2, w, h,
                           nullptr, nullptr, hInst, nullptr);
  if (!g_hwnd) {
    MsgError(L"窗口创建失败。");
    StopNode();
    return 1;
  }

  ShowWindow(g_hwnd, nCmdShow);
  UpdateWindow(g_hwnd);
  g_started = true;

  if (SUCCEEDED(CoCreateInstance(CLSID_TaskbarList, nullptr, CLSCTX_INPROC_SERVER,
                                 IID_PPV_ARGS(&g_taskbar))) && g_taskbar) {
    g_taskbar->HrInit();
  }
  AddTrayIcon();
  SetTimer(g_hwnd, 2, 1000, nullptr);

  StartWebView();

  MSG msg;
  while (GetMessageW(&msg, nullptr, 0, 0)) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }

  DeleteFileW(g_portFile.c_str());
  CoUninitialize();
  return 0;
}
