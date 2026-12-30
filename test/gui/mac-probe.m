// Loaded into hello-forge with DYLD_INSERT_LIBRARIES (both builds are ad-hoc signed): prints what its window has and does,
// the same way for the forge version and the hand-written one, then quits.
#import <Cocoa/Cocoa.h>

static void views(NSView* view) {
  if ([view isKindOfClass:[NSControl class]]) {
    NSControl* control = (NSControl*)view;
    NSRect r = [view convertRect:view.bounds toView:nil];
    BOOL button = [view isKindOfClass:[NSButton class]];
    printf("%s %g,%g %gx%g font=%g key=%d \"%s\"\n", button ? "button" : "label", r.origin.x, r.origin.y, r.size.width, r.size.height,
           control.font.pointSize, button ? (int)[((NSButton*)view).keyEquivalent isEqualToString:@"\r"] : 0,
           (button ? ((NSButton*)view).title : control.stringValue).UTF8String);
    return;
  }
  for (NSView* child in view.subviews) views(child);
}

static void report(void) {
  NSWindow* window = NSApp.windows.firstObject;
  NSSize size = window.contentView.frame.size, min = window.contentMinSize;
  NSRect frame = window.frame;
  printf("window \"%s\" %gx%g min=%gx%g mask=%lu at=%g,%g\n", window.title.UTF8String, size.width, size.height, min.width, min.height,
         (unsigned long)window.styleMask, frame.origin.x, frame.origin.y);
  for (NSMenuItem* item in NSApp.mainMenu.itemArray.firstObject.submenu.itemArray) printf("menu \"%s\" key=%s\n", item.title.UTF8String, item.keyEquivalent.UTF8String);
  views(window.contentView);
  NSEvent* enter = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber
                                     context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36];
  printf("enter handled=%d\n", [window performKeyEquivalent:enter]);
  [window layoutIfNeeded];
  views(window.contentView);
  printf("closing quits=%d\n", [NSApp.delegate applicationShouldTerminateAfterLastWindowClosed:NSApp]);
  fflush(stdout);
  exit(0);
}

__attribute__((constructor)) static void start(void) {
  [[NSNotificationCenter defaultCenter] addObserverForName:NSApplicationDidFinishLaunchingNotification object:nil queue:nil
                                                usingBlock:^(NSNotification* note) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 2), dispatch_get_main_queue(), ^{ report(); });
  }];
}
