#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

extern void odwyn_install_auth(void *, const char *, const char *, const char *, void *,
    void (*)(void *, const char *));

@interface PopupHandler : NSObject <WKUIDelegate>
@property(nonatomic) BOOL opened;
@end

@implementation PopupHandler
- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
    forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features {
    self.opened = YES;
    return nil;
}
@end

static BOOL signedIn;
static void signInResult(__unused void *context, const char *error) {
    if (error) fprintf(stderr,"%s\n",error);
    signedIn = error == NULL;
}

static BOOL waitFor(BOOL (^condition)(void)) {
    NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:4];
    do {
        if (condition()) return YES;
        [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
    } while (deadline.timeIntervalSinceNow > 0);
    return NO;
}

static BOOL evaluate(WKWebView *view, NSString *script) {
    __block BOOL done = NO, result = NO;
    [view evaluateJavaScript:script completionHandler:^(id value, NSError *error) {
        result = !error && [value isEqual:@YES];
        done = YES;
    }];
    return waitFor(^BOOL{ return done; }) && result;
}

static int fail(const char *message) {
    fprintf(stderr,"%s\n",message);
    return 1;
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 5) return fail("Expected origin, username, password and fixture conversation ID.");
        [NSApplication sharedApplication];
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,1000,760)
            styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        window.alphaValue = 0;
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        config.preferences.javaScriptCanOpenWindowsAutomatically = YES;
        WKWebView *view = [[WKWebView alloc] initWithFrame:window.contentView.bounds configuration:config];
        PopupHandler *popup = [PopupHandler new];
        view.UIDelegate = popup;
        window.contentView = view;
        [window orderBack:nil];
        odwyn_install_auth((__bridge void *)view,argv[1],argv[2],argv[3],NULL,signInResult);
        if (!waitFor(^BOOL{ return signedIn; })) return fail("Native sign-in failed.");
        NSString *select = [NSString stringWithFormat:@"location.hash='#chat/%s'; true",argv[4]];
        if (!evaluate(view,select) || !waitFor(^BOOL{
            return evaluate(view,@"document.querySelector('#page-title')?.textContent.includes('Native deletion fixture') === true");
        })) return fail("The fixture conversation did not open.");
        if (!evaluate(view,@"window.open('/', '_blank'); true") || !waitFor(^BOOL{ return popup.opened; }))
            return fail("The existing WebView popup handler did not run.");
        for (NSNumber *choice in @[@(NSAlertFirstButtonReturn),@(NSAlertSecondButtonReturn)]) {
            [view evaluateJavaScript:@"if (!document.querySelector('#rename-dialog').open) document.querySelector('#page-title').click(); document.querySelector('#delete-conversation').click();"
                completionHandler:nil];
            if (!waitFor(^BOOL{ return window.attachedSheet != nil; }))
                return fail("The Delete conversation click did not open a native confirmation.");
            [window endSheet:window.attachedSheet returnCode:choice.integerValue];
            BOOL cancel = choice.integerValue == NSAlertFirstButtonReturn;
            NSString *expected = cancel
                ? @"document.querySelector('#rename-dialog').open && !document.querySelector('#delete-conversation').disabled"
                : @"!document.querySelector('#rename-dialog').open";
            if (!waitFor(^BOOL{ return evaluate(view,expected); }))
                return fail("The native confirmation choice did not reach the conversation UI.");
        }
        return 0;
    }
}
