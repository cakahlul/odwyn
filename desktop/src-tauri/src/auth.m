#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

typedef void (*OdwynSignInResult)(void *, const char *);

static NSInteger serverPort(NSURL *url) {
    return url.port ? url.port.integerValue : [url.scheme isEqualToString:@"https"] ? 443 : 80;
}

@interface OdwynAuth : NSObject <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic, weak) id<WKNavigationDelegate> downstream;
@property(nonatomic, weak) id<WKUIDelegate> downstreamUI;
@property(nonatomic, strong) NSURL *server;
@property(nonatomic, strong) NSURLCredential *credential;
@property(nonatomic, strong) WKNavigation *signInNavigation;
@property(nonatomic) OdwynSignInResult result;
@property(nonatomic) void *context;
@property(nonatomic) BOOL suppliedCredential;
@end

@implementation OdwynAuth

- (void)finish:(NSString *)error {
    if (!self.result) return;
    OdwynSignInResult result = self.result;
    self.result = NULL;
    self.credential = nil;
    self.signInNavigation = nil;
    result(self.context, error.UTF8String);
}

- (void)dealloc {
    if (_result) _result(_context, "Connection closed.");
}

- (BOOL)respondsToSelector:(SEL)selector {
    return [super respondsToSelector:selector] || [self.downstream respondsToSelector:selector]
        || [self.downstreamUI respondsToSelector:selector];
}

- (id)forwardingTargetForSelector:(SEL)selector {
    if ([self.downstream respondsToSelector:selector]) return self.downstream;
    if ([self.downstreamUI respondsToSelector:selector]) return self.downstreamUI;
    return [super forwardingTargetForSelector:selector];
}

- (void)webView:(WKWebView *)webView
    runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame
    completionHandler:(void (^)(BOOL))complete {
    NSURL *url = frame.request.URL;
    NSWindow *window = webView.window;
    if (!frame.mainFrame || !window || window.attachedSheet
        || ![url.scheme isEqualToString:self.server.scheme]
        || !url.host.length || [url.host caseInsensitiveCompare:self.server.host] != NSOrderedSame
        || serverPort(url) != serverPort(self.server)) {
        complete(NO);
        return;
    }
    NSAlert *alert = [NSAlert new];
    alert.messageText = [NSString stringWithFormat:@"Confirm on %@",url.host];
    alert.informativeText = message;
    [alert addButtonWithTitle:@"Cancel"];
    [alert addButtonWithTitle:@"Confirm"].keyEquivalent = @"";
    [alert beginSheetModalForWindow:window completionHandler:^(NSModalResponse response) {
        complete(response == NSAlertSecondButtonReturn);
    }];
}

- (void)webView:(WKWebView *)webView
    didReceiveAuthenticationChallenge:(NSURLAuthenticationChallenge *)challenge
    completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))complete {
    NSURLProtectionSpace *space = challenge.protectionSpace;
    if (![space.authenticationMethod isEqualToString:NSURLAuthenticationMethodHTTPBasic]) {
        complete(NSURLSessionAuthChallengePerformDefaultHandling, nil);
        return;
    }

    NSInteger port = serverPort(self.server);
    NSString *host = [self.server.host stringByTrimmingCharactersInSet:
        [NSCharacterSet characterSetWithCharactersInString:@"[]"]];
    if (space.isProxy || ![space.realm isEqualToString:@"Odwyn"]
        || [space.host caseInsensitiveCompare:host] != NSOrderedSame
        || ![space.protocol isEqualToString:self.server.scheme] || space.port != port) {
        complete(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
        [self finish:@"The server did not request Odwyn credentials."];
        return;
    }
    if (challenge.previousFailureCount || !self.credential) {
        complete(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
        [self finish:@"Username or password was rejected."];
        return;
    }

    self.suppliedCredential = YES;
    complete(NSURLSessionAuthChallengeUseCredential, self.credential);
}

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationResponse:(WKNavigationResponse *)navigationResponse
    decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    NSURLResponse *response = navigationResponse.response;
    if (self.result && navigationResponse.isForMainFrame && [response isKindOfClass:NSHTTPURLResponse.class]) {
        NSInteger status = ((NSHTTPURLResponse *)response).statusCode;
        if (status >= 400) {
            decide(WKNavigationResponsePolicyCancel);
            [self finish:status == 401 ? @"Username or password was rejected."
                : [NSString stringWithFormat:@"Odwyn returned HTTP %ld.", (long)status]];
            return;
        }
    }
    if ([self.downstream respondsToSelector:_cmd]) {
        [self.downstream webView:webView decidePolicyForNavigationResponse:navigationResponse decisionHandler:decide];
    } else {
        decide(WKNavigationResponsePolicyAllow);
    }
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    if ([self.downstream respondsToSelector:_cmd]) {
        [self.downstream webView:webView didFinishNavigation:navigation];
    }
    if (navigation == self.signInNavigation) {
        [self finish:self.suppliedCredential ? nil : @"The server did not request Odwyn credentials."];
    }
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (navigation == self.signInNavigation) [self finish:error.localizedDescription];
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (navigation == self.signInNavigation) [self finish:error.localizedDescription];
}
@end

void odwyn_install_auth(void *handle, const char *address, const char *username,
    const char *password, void *context, OdwynSignInResult result) {
    WKWebView *webView = (__bridge WKWebView *)handle;
    OdwynAuth *auth = [OdwynAuth new];
    auth.downstream = webView.navigationDelegate;
    auth.downstreamUI = webView.UIDelegate;
    auth.server = [NSURL URLWithString:[NSString stringWithUTF8String:address]];
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSString *clientKey = [@"OdwynDesktop.client." stringByAppendingString:auth.server.absoluteString];
    NSString *client = [defaults stringForKey:clientKey];
    if (!client) {
        client = NSUUID.UUID.UUIDString.lowercaseString;
        [defaults setObject:client forKey:clientKey];
    }
    webView.customUserAgent = [@"OdwynDesktop/" stringByAppendingString:client];
    auth.credential = [NSURLCredential credentialWithUser:[NSString stringWithUTF8String:username]
        password:[NSString stringWithUTF8String:password] persistence:NSURLCredentialPersistenceForSession];
    auth.context = context;
    auth.result = result;
    static char association;
    objc_setAssociatedObject(webView, &association, auth, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    webView.navigationDelegate = auth;
    webView.UIDelegate = auth;
    auth.signInNavigation = [webView loadRequest:[NSURLRequest requestWithURL:auth.server
        cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:20]];
    if (!auth.signInNavigation) [auth finish:@"Could not start the connection."];
}
