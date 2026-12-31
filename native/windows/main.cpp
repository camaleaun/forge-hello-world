// The same hello as ../../App.tsx, written by hand with C++ and Win32 (the Windows twin of ../macos/main.swift).
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>

#include <fcntl.h>
#include <io.h>

#include <cstdio>
#include <cstdlib>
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
static bool missing(DWORD id) { return GetFileType(GetStdHandle(id)) == FILE_TYPE_UNKNOWN; }

static void borrow_console() {
  // Fails harmlessly when it is already attached or there is no parent console. The text is UTF-8; the console
  // belongs to the shell, so it gets its code page back.
  if (!AttachConsole(ATTACH_PARENT_PROCESS)) return;
  static UINT code_page;
  code_page = GetConsoleOutputCP();
  SetConsoleOutputCP(CP_UTF8);
  std::atexit([] {
    std::fflush(nullptr);
    SetConsoleOutputCP(code_page);
  });
}

static void connect_stream(bool to_console, FILE* stream) {
  FILE* reopened = nullptr;
  if (to_console && freopen_s(&reopened, "CONOUT$", "w", stream) != 0) return;
  _setmode(_fileno(stream), _O_BINARY);  // "\n" stays "\n", as on macOS and Linux
}

// Both are asked before borrowing: attaching gives a handle to each missing one, which no longer looks missing while
// its C stream still has nowhere to write.
static void use_parent_console() {
  const bool out = missing(STD_OUTPUT_HANDLE), error = missing(STD_ERROR_HANDLE);
  if (out || error) borrow_console();
  connect_stream(out, stdout);
  connect_stream(error, stderr);
}

static int run_cli(const char* first) {
  use_parent_console();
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
static constexpr DWORD kStyle = WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN;  // resizable, with the maximize button
static HWND label, button, last_focus;
static HFONT label_font, button_font;
static UINT dpi;

static int scaled(int value) { return MulDiv(value, dpi, 96); }

static SIZE window_size() {  // the outer size of a 320x120 content area
  RECT area = {0, 0, scaled(320), scaled(120)};
  AdjustWindowRectExForDpi(&area, kStyle, FALSE, 0, dpi);
  return {area.right - area.left, area.bottom - area.top};
}

static void update_fonts() {
  NONCLIENTMETRICSW metrics = {};
  metrics.cbSize = sizeof(metrics);
  SystemParametersInfoForDpi(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0, dpi);
  DeleteObject(button_font);
  DeleteObject(label_font);
  button_font = CreateFontIndirectW(&metrics.lfMessageFont);
  metrics.lfMessageFont.lfHeight = -scaled(15);
  label_font = CreateFontIndirectW(&metrics.lfMessageFont);
  SendMessageW(button, WM_SETFONT, reinterpret_cast<WPARAM>(button_font), TRUE);
  SendMessageW(label, WM_SETFONT, reinterpret_cast<WPARAM>(label_font), TRUE);
}

// The room a control's text takes in its font.
static SIZE text_size(HWND control, HFONT font) {
  wchar_t text[64];
  GetWindowTextW(control, text, 64);
  const HDC dc = GetDC(control);
  const HGDIOBJ previous = SelectObject(dc, font);
  RECT area = {};
  DrawTextW(dc, text, -1, &area, DT_CALCRECT | DT_NOPREFIX);
  SelectObject(dc, previous);
  ReleaseDC(control, dc);
  return {area.right, area.bottom};
}

static void layout() {
  const SIZE text = text_size(label, label_font);
  const int margin = scaled(20), caption = text_size(button, button_font).cy + scaled(8), least = scaled(23);
  MoveWindow(label, margin, margin, text.cx, text.cy, TRUE);
  MoveWindow(button, margin, margin + text.cy + scaled(12), scaled(100), caption > least ? caption : least, TRUE);
}

static void greet() {
  SetWindowTextW(label, L"Hello, world!");
  layout();  // the new text has another size
}

static LRESULT CALLBACK on_message(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
  switch (message) {
    case WM_CREATE:
      dpi = GetDpiForWindow(window);
      label = CreateWindowExW(0, L"STATIC", L"Press the button", WS_CHILD | WS_VISIBLE | SS_NOPREFIX, 0, 0, 0, 0, window, nullptr, nullptr, nullptr);
      button = CreateWindowExW(0, L"BUTTON", L"Greet", WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_DEFPUSHBUTTON, 0, 0, 0, 0, window,
                               reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDOK)), nullptr, nullptr);
      update_fonts();
      layout();
      return 0;
    case WM_COMMAND:
      if (LOWORD(wparam) == IDOK) greet();
      return 0;
    case WM_CTLCOLORSTATIC:  // the colors of a dialog, in high contrast too
      SetTextColor(reinterpret_cast<HDC>(wparam), GetSysColor(COLOR_BTNTEXT));
      SetBkColor(reinterpret_cast<HDC>(wparam), GetSysColor(COLOR_3DFACE));
      return reinterpret_cast<LRESULT>(GetSysColorBrush(COLOR_3DFACE));
    case WM_ACTIVATE:  // coming back to the window returns the focus to the control that had it
      if (LOWORD(wparam) == WA_INACTIVE) last_focus = GetFocus();
      else SetFocus(last_focus ? last_focus : button);
      return 0;
    case WM_GETMINMAXINFO: {
      const SIZE size = window_size();
      reinterpret_cast<MINMAXINFO*>(lparam)->ptMinTrackSize = {size.cx, size.cy};
      return 0;
    }
    case WM_DPICHANGED: {  // moved to a monitor with another scale: Windows suggests the new rectangle
      dpi = HIWORD(wparam);
      const RECT* area = reinterpret_cast<const RECT*>(lparam);
      update_fonts();
      SetWindowPos(window, nullptr, area->left, area->top, area->right - area->left, area->bottom - area->top, SWP_NOZORDER | SWP_NOACTIVATE);
      layout();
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
  type.hIcon = LoadIconW(type.hInstance, MAKEINTRESOURCEW(1));  // app.rc
  type.hbrBackground = GetSysColorBrush(COLOR_3DFACE);
  type.lpszClassName = L"hello-forge";
  RegisterClassExW(&type);

  dpi = GetDpiForSystem();
  SIZE size = window_size();
  const HWND window = CreateWindowExW(WS_EX_CONTROLPARENT, type.lpszClassName, L"Hello, forge", kStyle, CW_USEDEFAULT, CW_USEDEFAULT, size.cx, size.cy,
                                      nullptr, nullptr, type.hInstance, nullptr);
  if (!window) return 1;
  // WM_CREATE took the scale of the monitor where Windows put the window, which may not be the main one.
  if (dpi != GetDpiForSystem()) {
    size = window_size();
    SetWindowPos(window, nullptr, 0, 0, size.cx, size.cy, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
  }
  ShowWindow(window, SW_SHOWDEFAULT);

  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    if (message.message == WM_KEYDOWN && message.wParam == VK_RETURN && (message.lParam & (1 << 30))) continue;  // held down: once
    if (IsDialogMessageW(window, &message)) continue;  // Tab, Enter and Space work as in a dialog
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
  return 0;
}

// With arguments the program prints and exits; without them it opens the window.
int main(int argc, char** argv) { return argc > 1 ? run_cli(argv[1]) : run_ui(); }
