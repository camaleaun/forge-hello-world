// The same hello as ../../App.tsx, written by hand with C++ and Win32 (the Windows twin of ../macos/main.swift).
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>

#include <fcntl.h>
#include <io.h>

#include <cstdio>
#include <cstring>

static const char* const kVersion = "0.1.0";
static const char* const kHelp = R"HELP(Usage: hello-forge [option]

Options:
  --greet    Print the greeting
  --version  Print the version
  --help     Show this help)HELP";
static const char* const kGreeting = "Hello, world!";

// --- CLI: same flags as the forge version --------------------------------------------------------
// A GUI program starts without a console. A pipe or a file given by the caller already works; otherwise borrow the parent's console.
static void connect_stream(DWORD id, FILE* stream) {
  if (GetFileType(GetStdHandle(id)) == FILE_TYPE_UNKNOWN) {
    AttachConsole(ATTACH_PARENT_PROCESS);  // fails harmlessly when it is already attached or there is no parent console
    FILE* reopened = nullptr;
    if (freopen_s(&reopened, "CONOUT$", "w", stream) != 0) return;
  }
  _setmode(_fileno(stream), _O_BINARY);  // "\n" stays "\n", as on macOS and Linux
}

static int run_cli(const char* first) {
  connect_stream(STD_OUTPUT_HANDLE, stdout);
  connect_stream(STD_ERROR_HANDLE, stderr);
  if (std::strcmp(first, "--greet") == 0) std::printf("%s\n", kGreeting);
  else if (std::strcmp(first, "--version") == 0) std::printf("%s\n", kVersion);
  else if (std::strcmp(first, "--help") == 0) std::printf("%s\n", kHelp);
  else {
    std::fprintf(stderr, "unknown option: %s (see --help)\n", first);
    return 2;
  }
  return 0;
}

// --- UI ------------------------------------------------------------------------------------------
// Sizes are in 96 DPI pixels and scaled to the monitor the window is on.
static constexpr DWORD kStyle = WS_OVERLAPPEDWINDOW;  // resizable, with the maximize button
static HWND label, button;
static HFONT label_font, button_font;

static int scaled(HWND window, int value) { return MulDiv(value, GetDpiForWindow(window), 96); }

static SIZE window_size(UINT dpi) {  // the outer size of a 320x120 content area
  RECT area = {0, 0, MulDiv(320, dpi, 96), MulDiv(120, dpi, 96)};
  AdjustWindowRectExForDpi(&area, kStyle, FALSE, 0, dpi);
  return {area.right - area.left, area.bottom - area.top};
}

static void update_fonts(HWND window) {
  NONCLIENTMETRICSW metrics = {};
  metrics.cbSize = sizeof(metrics);
  SystemParametersInfoForDpi(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0, GetDpiForWindow(window));
  DeleteObject(button_font);
  DeleteObject(label_font);
  button_font = CreateFontIndirectW(&metrics.lfMessageFont);
  metrics.lfMessageFont.lfHeight = -scaled(window, 15);
  label_font = CreateFontIndirectW(&metrics.lfMessageFont);
  SendMessageW(button, WM_SETFONT, reinterpret_cast<WPARAM>(button_font), TRUE);
  SendMessageW(label, WM_SETFONT, reinterpret_cast<WPARAM>(label_font), TRUE);
}

static void layout(HWND window) {
  RECT area;
  GetClientRect(window, &area);
  const int margin = scaled(window, 20), line = scaled(window, 22);
  MoveWindow(label, margin, margin, area.right - 2 * margin, line, TRUE);
  MoveWindow(button, margin, margin + line + scaled(window, 12), scaled(window, 100), scaled(window, 26), TRUE);
}

static LRESULT CALLBACK on_message(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
  switch (message) {
    case WM_CREATE:
      label = CreateWindowExW(0, L"STATIC", L"Press the button", WS_CHILD | WS_VISIBLE, 0, 0, 0, 0, window, nullptr, nullptr, nullptr);
      button = CreateWindowExW(0, L"BUTTON", L"Greet", WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_DEFPUSHBUTTON, 0, 0, 0, 0, window,
                               reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDOK)), nullptr, nullptr);
      update_fonts(window);
      return 0;
    case WM_COMMAND:
      if (LOWORD(wparam) == IDOK) SetWindowTextA(label, kGreeting);
      return 0;
    case WM_SIZE:
      layout(window);
      return 0;
    case WM_GETMINMAXINFO: {
      const SIZE size = window_size(GetDpiForWindow(window));
      reinterpret_cast<MINMAXINFO*>(lparam)->ptMinTrackSize = {size.cx, size.cy};
      return 0;
    }
    case WM_DPICHANGED: {  // moved to a monitor with another scale: Windows suggests the new rectangle
      const RECT* area = reinterpret_cast<const RECT*>(lparam);
      update_fonts(window);
      SetWindowPos(window, nullptr, area->left, area->top, area->right - area->left, area->bottom - area->top, SWP_NOZORDER | SWP_NOACTIVATE);
      layout(window);
      return 0;
    }
    case WM_DESTROY:
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(window, message, wparam, lparam);
}

static int run_ui() {
  WNDCLASSEXW type = {};
  type.cbSize = sizeof(type);
  type.lpfnWndProc = on_message;
  type.hInstance = GetModuleHandleW(nullptr);
  type.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  type.hbrBackground = GetSysColorBrush(COLOR_3DFACE);
  type.lpszClassName = L"hello-forge";
  RegisterClassExW(&type);

  const SIZE size = window_size(GetDpiForSystem());
  const HWND window = CreateWindowExW(0, type.lpszClassName, L"Hello, forge", kStyle, CW_USEDEFAULT, CW_USEDEFAULT, size.cx, size.cy,
                                      nullptr, nullptr, type.hInstance, nullptr);
  if (!window) return 1;
  ShowWindow(window, SW_SHOWDEFAULT);
  SetFocus(button);

  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    if (IsDialogMessageW(window, &message)) continue;  // Tab, Enter and Space work as in a dialog
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
  return 0;
}

// With arguments the program prints and exits; without it opens the window.
int main(int argc, char** argv) { return argc > 1 ? run_cli(argv[1]) : run_ui(); }
