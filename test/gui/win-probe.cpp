// Looks at, and drives, the window of hello-forge from outside, the same way for the forge version and the hand-written one.
// Usage: win-probe PID COMMAND...   state | shot FILE | enter | held | back | dpi N | resize W H | close
#define UNICODE
#include <windows.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>

static DWORD g_pid;
static HWND g_window;

static BOOL CALLBACK find(HWND window, LPARAM) {
  DWORD pid = 0;
  wchar_t title[64] = L"";
  GetWindowThreadProcessId(window, &pid);
  GetWindowTextW(window, title, 64);
  if (pid != g_pid || !IsWindowVisible(window) || wcscmp(title, L"Hello, forge") != 0) return TRUE;
  g_window = window;
  return FALSE;
}

static HWND focus() {
  GUITHREADINFO info = {sizeof(info)};
  GetGUIThreadInfo(GetWindowThreadProcessId(g_window, nullptr), &info);
  return info.hwndFocus;
}

// Only the style bits that a user can see or feel.
static void state() {
  RECT area;
  GetClientRect(g_window, &area);
  const LONG style = GetWindowLongW(g_window, GWL_STYLE), extra = GetWindowLongW(g_window, GWL_EXSTYLE);
  std::printf("window %ldx%ld style=%lx controlparent=%d icon=%d\n", area.right, area.bottom, style & (WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN),
              (extra & WS_EX_CONTROLPARENT) != 0, GetClassLongPtrW(g_window, GCLP_HICON) != 0);
  for (HWND child = GetWindow(g_window, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
    wchar_t type[64] = L"", text[64] = L"";
    GetClassNameW(child, type, 64);
    SendMessageW(child, WM_GETTEXT, 64, reinterpret_cast<LPARAM>(text));
    RECT r;
    GetWindowRect(child, &r);
    MapWindowPoints(nullptr, g_window, reinterpret_cast<POINT*>(&r), 2);
    const LONG bits = GetWindowLongW(child, GWL_STYLE);
    std::printf("%ls %ld,%ld %ldx%ld style=%lx focus=%d \"%ls\"\n", type, r.left, r.top, r.right - r.left, r.bottom - r.top,
                bits & (0xFFFF | WS_TABSTOP | WS_VISIBLE | WS_DISABLED), child == focus(), text);
  }
}

// The pixels of the client area.
static void shot(const char* file) {
  RECT area;
  GetClientRect(g_window, &area);
  const HDC screen = GetDC(nullptr), dc = CreateCompatibleDC(screen);
  BITMAPINFO info = {{sizeof(BITMAPINFOHEADER), area.right, -area.bottom, 1, 32}};
  void* bits = nullptr;
  SelectObject(dc, CreateDIBSection(dc, &info, DIB_RGB_COLORS, &bits, nullptr, 0));
  PrintWindow(g_window, dc, PW_CLIENTONLY | 2 /* PW_RENDERFULLCONTENT */);
  GdiFlush();
  FILE* out = nullptr;
  if (fopen_s(&out, file, "wb") != 0) return;
  std::fwrite(bits, 4, static_cast<size_t>(area.right) * area.bottom, out);
  std::fclose(out);
}

// WM_DPICHANGED carries a pointer: the rectangle has to live in the memory of the program.
static void dpi(int value) {
  RECT area;
  GetWindowRect(g_window, &area);
  const HANDLE process = OpenProcess(PROCESS_VM_OPERATION | PROCESS_VM_WRITE, FALSE, g_pid);
  void* const remote = VirtualAllocEx(process, nullptr, sizeof area, MEM_COMMIT, PAGE_READWRITE);
  WriteProcessMemory(process, remote, &area, sizeof area, nullptr);
  SendMessageW(g_window, WM_DPICHANGED, MAKEWPARAM(value, value), reinterpret_cast<LPARAM>(remote));
  VirtualFreeEx(process, remote, 0, MEM_RELEASE);
  CloseHandle(process);
}

int main(int argc, char** argv) {
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  if (argc < 3) return 2;
  g_pid = std::strtoul(argv[1], nullptr, 10);
  for (int tries = 0; tries < 200 && !g_window; ++tries) {
    EnumWindows(find, 0);
    if (!g_window) Sleep(50);
  }
  if (!g_window) return std::puts("no window"), 1;
  Sleep(300);
  for (int i = 2; i < argc; ++i) {
    const char* command = argv[i];
    if (!std::strcmp(command, "state")) state();
    else if (!std::strcmp(command, "shot")) shot(argv[++i]);
    else if (!std::strcmp(command, "enter") || !std::strcmp(command, "held")) {
      // A key held down repeats with bit 30 of lParam set.
      const LPARAM bits = !std::strcmp(command, "held") ? 0x40000001 : 1;
      PostMessageW(focus() ? focus() : g_window, WM_KEYDOWN, VK_RETURN, bits);
    } else if (!std::strcmp(command, "back")) {  // another window takes the front, then the user returns
      SendMessageW(g_window, WM_ACTIVATE, WA_INACTIVE, 0);
      SendMessageW(g_window, WM_ACTIVATE, WA_ACTIVE, 0);
    } else if (!std::strcmp(command, "dpi")) dpi(std::atoi(argv[++i]));
    else if (!std::strcmp(command, "resize")) {
      const int width = std::atoi(argv[++i]), height = std::atoi(argv[++i]);
      SetWindowPos(g_window, nullptr, 0, 0, width, height, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
    } else if (!std::strcmp(command, "close")) PostMessageW(g_window, WM_CLOSE, 0, 0);
    else return std::printf("unknown command: %s\n", command), 2;
    Sleep(150);
    std::fflush(stdout);
  }
  return 0;
}
