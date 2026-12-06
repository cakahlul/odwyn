#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

typedef void (^DesktopReply)(NSDictionary *);
static char computerAssociation;

static NSDictionary *failure(NSString *message) { return @{@"error":message}; }
static BOOL stringWithin(id value, NSUInteger limit) {
    return [value isKindOfClass:NSString.class] && [value length] > 0 && [value length] <= limit;
}

@interface OdwynComputer : NSObject
@property(nonatomic, weak) WKWebView *view;
@property(nonatomic, copy) NSString *origin;
@property(nonatomic, copy) NSString *session;
@property(nonatomic, copy) NSDictionary *snapshot;
@end

@implementation OdwynComputer

- (void)showConnected:(BOOL)connected {
    [self.view evaluateJavaScript:connected
        ? @"if (document.documentElement.dataset.odwynComputer !== 'ready') document.documentElement.dataset.odwynComputer = 'ready'"
        : @"if (document.documentElement.dataset.odwynComputer !== 'off') document.documentElement.dataset.odwynComputer = 'off'"
        inFrame:nil inContentWorld:[WKContentWorld worldWithName:@"OdwynComputer"]
        completionHandler:nil];
}

- (void)send:(NSDictionary *)payload then:(DesktopReply)reply {
    NSMutableDictionary *request = [payload mutableCopy];
    request[@"session"] = self.session;
    [self.view callAsyncJavaScript:
        @"if (location.origin !== origin) return null;"
         "const controller = new AbortController();"
         "const timer = setTimeout(() => controller.abort(), 6000);"
         "try {"
         "  const response = await fetch('/api/desktop', {method:'POST',redirect:'error',"
         "    credentials:'same-origin',headers:{'Content-Type':'application/json'},"
         "    body:JSON.stringify(request),signal:controller.signal});"
         "  return response.ok ? await response.json() : null;"
         "} finally { clearTimeout(timer); }"
        arguments:@{@"origin":self.origin, @"request":request}
        inFrame:nil inContentWorld:[WKContentWorld worldWithName:@"OdwynComputer"]
        completionHandler:^(id value, NSError *error) {
            reply(error || ![value isKindOfClass:NSDictionary.class] ? nil : value);
        }];
}

- (void)stop {
    if (!self.session) return;
    [self send:@{@"phase":@"disconnect"} then:^(__unused NSDictionary *value) {}];
    self.session = nil;
    self.snapshot = nil;
    [self showConnected:NO];
}

- (void)again:(NSString *)session {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if ([self.session isEqualToString:session]) [self poll];
    });
}

- (void)report:(NSDictionary *)result request:(NSString *)requestID session:(NSString *)session {
    if (![self.session isEqualToString:session]) return;
    NSMutableDictionary *payload = [result mutableCopy];
    payload[@"phase"] = @"result";
    payload[@"id"] = requestID;
    [self send:payload then:^(__unused NSDictionary *response) { [self again:session]; }];
}

- (void)poll {
    NSString *session = self.session;
    [self send:@{@"phase":@"poll"} then:^(NSDictionary *response) {
        if (![self.session isEqualToString:session]) return;
        if (!response) {
            [self stop];
            NSAlert *alert = [NSAlert new];
            alert.messageText = @"Computer Control disconnected";
            alert.informativeText = @"Connect to an updated Odwyn server and enable Computer Control again.";
            [alert runModal];
            return;
        }
        [self showConnected:YES];
        if (!response[@"action"]) { [self again:session]; return; }
        if (stringWithin(response[@"id"],36) && stringWithin(response[@"jobId"],36)
            && [response[@"action"] isKindOfClass:NSDictionary.class]) {
            [self approve:response[@"action"] request:response[@"id"] job:response[@"jobId"] session:session];
        } else {
            [self again:session];
        }
    }];
}

static NSArray<NSDictionary *> *windows(void) {
    return CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
}

static NSDictionary *frontWindow(pid_t pid) {
    for (NSDictionary *window in windows()) {
        if ([window[(id)kCGWindowOwnerPID] intValue] == pid && [window[(id)kCGWindowLayer] intValue] == 0)
            return window;
    }
    return nil;
}

static NSArray *apps(void) {
    NSMutableDictionary *found = [NSMutableDictionary dictionary];
    for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications) {
        if (app.activationPolicy == NSApplicationActivationPolicyRegular
            && stringWithin(app.bundleIdentifier,200) && stringWithin(app.localizedName,200))
            found[app.bundleIdentifier] = @{@"bundleId":app.bundleIdentifier, @"name":app.localizedName};
    }
    NSArray *folders = @[@"/Applications", @"/Applications/Utilities", @"/System/Applications",
        @"/System/Applications/Utilities", [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"]];
    for (NSString *folder in folders) {
        for (NSString *file in [NSFileManager.defaultManager contentsOfDirectoryAtPath:folder error:nil]) {
            if ([file.pathExtension caseInsensitiveCompare:@"app"] != NSOrderedSame) continue;
            NSBundle *bundle = [NSBundle bundleWithPath:[folder stringByAppendingPathComponent:file]];
            if (stringWithin(bundle.bundleIdentifier,200) && !found[bundle.bundleIdentifier] && stringWithin(file,200))
                found[bundle.bundleIdentifier] = @{@"bundleId":bundle.bundleIdentifier, @"name":file.stringByDeletingPathExtension};
        }
    }
    NSArray *sorted = [found.allValues sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"name" ascending:YES selector:@selector(localizedCaseInsensitiveCompare:)]]];
    return sorted.count > 200 ? [sorted subarrayWithRange:NSMakeRange(0,200)] : sorted;
}

- (void)capture:(NSDictionary *)window job:(NSString *)job session:(NSString *)session then:(DesktopReply)reply {
    if (@available(macOS 14.0, *)) {
        if (!CGPreflightScreenCaptureAccess()) {
            CGRequestScreenCaptureAccess();
            reply(failure(@"Allow Screen Recording for Odwyn Desktop in System Settings, then retry."));
            return;
        }
        NSNumber *windowID = window[(id)kCGWindowNumber];
        [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:YES completionHandler:^(SCShareableContent *content, NSError *error) {
            SCWindow *target = nil;
            for (SCWindow *candidate in content.windows) {
                if (candidate.windowID == windowID.unsignedIntValue) { target = candidate; break; }
            }
            if (!target || error || target.frame.size.width <= 0 || target.frame.size.height <= 0) {
                dispatch_async(dispatch_get_main_queue(), ^{ reply(failure(@"Window changed. Bring the app forward and retry.")); });
                return;
            }
            CGRect frame = target.frame;
            CGFloat scale = MIN(1, 1600 / MAX(frame.size.width, frame.size.height));
            SCStreamConfiguration *config = [SCStreamConfiguration new];
            config.width = MAX(1, lround(frame.size.width * scale));
            config.height = MAX(1, lround(frame.size.height * scale));
            config.showsCursor = NO;
            config.ignoreShadowsSingleWindow = YES;
            config.ignoreGlobalClipSingleWindow = YES;
            SCContentFilter *filter = [[SCContentFilter alloc] initWithDesktopIndependentWindow:target];
            [SCScreenshotManager captureImageWithFilter:filter configuration:config completionHandler:^(CGImageRef image, NSError *captureError) {
                NSData *jpeg = nil;
                if (image && !captureError) {
                    NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc] initWithCGImage:image];
                    jpeg = [bitmap representationUsingType:NSBitmapImageFileTypeJPEG properties:@{NSImageCompressionFactor:@0.70}];
                }
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (![self.session isEqualToString:session]) return;
                    if (!jpeg.length || jpeg.length > 1100000) { reply(failure(@"Could not capture the current window.")); return; }
                    NSString *token = NSUUID.UUID.UUIDString.lowercaseString;
                    NSString *app = target.owningApplication.applicationName ?: @"App";
                    self.snapshot = @{@"snapshot":token, @"jobId":job, @"app":app, @"window":windowID,
                        @"pid":@(target.owningApplication.processID), @"bounds":window[(id)kCGWindowBounds],
                        @"frame":[NSValue valueWithRect:NSRectFromCGRect(frame)],
                        @"width":@(config.width), @"height":@(config.height), @"time":NSDate.date};
                    reply(@{@"snapshot":token, @"width":@(config.width), @"height":@(config.height), @"app":app,
                        @"image":[jpeg base64EncodedStringWithOptions:0]});
                });
            }];
        }];
    } else {
        reply(failure(@"Window capture requires macOS 14 or later."));
    }
}

static NSDictionary *keyCodes(void) {
    return @{@"a":@0,@"s":@1,@"d":@2,@"f":@3,@"h":@4,@"g":@5,@"z":@6,@"x":@7,@"c":@8,@"v":@9,@"b":@11,
        @"q":@12,@"w":@13,@"e":@14,@"r":@15,@"y":@16,@"t":@17,@"1":@18,@"2":@19,@"3":@20,@"4":@21,
        @"6":@22,@"5":@23,@"9":@25,@"7":@26,@"8":@28,@"0":@29,@"o":@31,@"u":@32,@"i":@34,@"p":@35,
        @"return":@36,@"l":@37,@"j":@38,@"k":@40,@"n":@45,@"m":@46,@"tab":@48,@"space":@49,@"backspace":@51,
        @"escape":@53,@"home":@115,@"pageup":@116,@"delete":@117,@"end":@119,@"pagedown":@121,
        @"left":@123,@"right":@124,@"down":@125,@"up":@126};
}

static BOOL post(CGEventRef down, CGEventRef up, pid_t pid) {
    BOOL ready = down && up;
    if (ready) {
        CGEventPostToPid(pid, down);
        CGEventPostToPid(pid, up);
    }
    if (down) CFRelease(down);
    if (up) CFRelease(up);
    return ready;
}

- (NSDictionary *)input:(NSDictionary *)action snapshot:(NSDictionary *)snapshot {
    if (!AXIsProcessTrusted()) {
        AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)@{(__bridge NSString *)kAXTrustedCheckOptionPrompt:@YES});
        return failure(@"Allow Accessibility for Odwyn Desktop in System Settings, then retry.");
    }
    pid_t pid = [snapshot[@"pid"] intValue];
    NSDictionary *window = frontWindow(pid);
    if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != pid
        || ![window[(id)kCGWindowNumber] isEqual:snapshot[@"window"]]
        || ![window[(id)kCGWindowBounds] isEqual:snapshot[@"bounds"]])
        return failure(@"The target window changed. Take a fresh screenshot.");
    NSString *name = action[@"action"];
    BOOL success = NO;
    if ([name isEqualToString:@"type"]) {
        NSString *text = action[@"text"];
        if (!stringWithin(text,1000) || [text rangeOfCharacterFromSet:NSCharacterSet.controlCharacterSet].location != NSNotFound)
            return failure(@"Type plain text. Use a separate key action for Return or Tab.");
        CGEventRef down = CGEventCreateKeyboardEvent(NULL,0,true);
        CGEventRef up = CGEventCreateKeyboardEvent(NULL,0,false);
        if (!down || !up) {
            if (down) CFRelease(down);
            if (up) CFRelease(up);
            return failure(@"Could not create Mac keyboard events.");
        }
        UniChar chars[20];
        // Quartz keyboard events hold at most 20 UTF-16 units.
        for (NSUInteger offset = 0; offset < text.length;) {
            NSUInteger count = MIN(20, text.length - offset);
            if (offset + count < text.length
                && CFStringIsSurrogateHighCharacter([text characterAtIndex:offset + count - 1])
                && CFStringIsSurrogateLowCharacter([text characterAtIndex:offset + count])) count--;
            [text getCharacters:chars range:NSMakeRange(offset,count)];
            CGEventKeyboardSetUnicodeString(down,count,chars);
            CGEventKeyboardSetUnicodeString(up,count,chars);
            CGEventPostToPid(pid,down);
            CGEventPostToPid(pid,up);
            offset += count;
        }
        CFRelease(down);
        CFRelease(up);
        success = YES;
    } else if ([name isEqualToString:@"key"]) {
        if (!stringWithin(action[@"key"],12)) return failure(@"Invalid Mac key.");
        NSNumber *code = keyCodes()[action[@"key"]];
        if (!code) return failure(@"Unknown Mac key.");
        NSDictionary *flags = @{@"command":@(kCGEventFlagMaskCommand),@"control":@(kCGEventFlagMaskControl),
            @"option":@(kCGEventFlagMaskAlternate),@"shift":@(kCGEventFlagMaskShift)};
        id modifiers = action[@"modifiers"] ?: @[];
        if (![modifiers isKindOfClass:NSArray.class] || [modifiers count] > 4) return failure(@"Invalid key modifiers.");
        CGEventFlags mask = 0;
        for (id modifier in modifiers) {
            if (!stringWithin(modifier,8) || !flags[modifier]) return failure(@"Unknown key modifier.");
            mask |= [flags[modifier] unsignedLongLongValue];
        }
        CGEventRef down = CGEventCreateKeyboardEvent(NULL,code.unsignedShortValue,true);
        CGEventRef up = CGEventCreateKeyboardEvent(NULL,code.unsignedShortValue,false);
        if (down) CGEventSetFlags(down,mask);
        if (up) CGEventSetFlags(up,mask);
        success = post(down,up,pid);
    } else {
        if (![action[@"x"] isKindOfClass:NSNumber.class] || ![action[@"y"] isKindOfClass:NSNumber.class])
            return failure(@"Missing window coordinates.");
        double x = [action[@"x"] doubleValue], y = [action[@"y"] doubleValue];
        double width = [snapshot[@"width"] doubleValue], height = [snapshot[@"height"] doubleValue];
        if (!(x >= 0 && x < width && y >= 0 && y < height)) return failure(@"Point is outside the latest screenshot.");
        NSRect frame = [snapshot[@"frame"] rectValue];
        CGPoint point = CGPointMake(frame.origin.x + x * frame.size.width / width, frame.origin.y + y * frame.size.height / height);
        BOOL targetVisible = NO;
        for (NSDictionary *visible in windows()) {
            CGRect bounds;
            if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)visible[(id)kCGWindowBounds],&bounds)
                || !CGRectContainsPoint(bounds,point)) continue;
            targetVisible = [visible[(id)kCGWindowNumber] isEqual:snapshot[@"window"]];
            break;
        }
        if (!targetVisible) return failure(@"The target point is covered or offscreen.");
        if ([name isEqualToString:@"click"]) {
            success = post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseDown,point,kCGMouseButtonLeft),
                CGEventCreateMouseEvent(NULL,kCGEventLeftMouseUp,point,kCGMouseButtonLeft),pid);
        } else {
            id delta = action[@"delta"];
            if (![delta isKindOfClass:NSNumber.class] || fabs([delta doubleValue]) > 20) return failure(@"Invalid scroll amount.");
            CGEventRef event = CGEventCreateScrollWheelEvent(NULL,kCGScrollEventUnitLine,1,[delta intValue]);
            if (event) { CGEventSetLocation(event,point); CGEventPostToPid(pid,event); CFRelease(event); success = YES; }
        }
    }
    return success ? @{} : failure(@"Could not send input to the target app.");
}

- (void)approve:(NSDictionary *)action request:(NSString *)requestID job:(NSString *)job session:(NSString *)session {
    NSString *name = action[@"action"], *reason = action[@"reason"];
    if (!stringWithin(name,16) || !stringWithin(reason,300)) {
        [self report:failure(@"Invalid Mac request.") request:requestID session:session]; return;
    }
    NSDictionary *snapshot = self.snapshot;
    NSDictionary *window = nil;
    NSURL *url = nil;
    NSRunningApplication *front = NSWorkspace.sharedWorkspace.frontmostApplication;
    NSString *detail = nil;
    BOOL input = [@[@"click",@"scroll",@"key",@"type"] containsObject:name];
    if ([name isEqualToString:@"apps"]) {
        detail = @"Share the list of apps with your Odwyn agent.";
    } else if ([name isEqualToString:@"open_app"] && stringWithin(action[@"bundleId"],200)) {
        url = [NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:action[@"bundleId"]];
        detail = [NSString stringWithFormat:@"Open %@ (%@).",url.lastPathComponent,action[@"bundleId"]];
    } else if ([name isEqualToString:@"open_url"] && stringWithin(action[@"url"],2048)) {
        NSURLComponents *parts = [NSURLComponents componentsWithString:action[@"url"]];
        if ([@[@"https",@"http"] containsObject:parts.scheme.lowercaseString] && parts.host.length
            && !parts.user && !parts.password) url = parts.URL;
        detail = [NSString stringWithFormat:@"Open this address in your browser:\n%@",action[@"url"]];
    } else if ([name isEqualToString:@"screenshot"]) {
        if (front.processIdentifier != NSProcessInfo.processInfo.processIdentifier)
            window = frontWindow(front.processIdentifier);
        if (window) detail = [NSString stringWithFormat:@"Share a screenshot of %@ with your server and AI provider.",front.localizedName];
    } else if (input && [snapshot[@"snapshot"] isEqual:action[@"snapshot"]] && [snapshot[@"jobId"] isEqual:job]
        && [snapshot[@"time"] timeIntervalSinceNow] > -90
        && [snapshot[@"pid"] intValue] == front.processIdentifier) {
        NSString *value = [name isEqualToString:@"type"] ? action[@"text"]
            : [name isEqualToString:@"key"] ? [NSString stringWithFormat:@"%@ %@",action[@"modifiers"] ?: @[],action[@"key"]]
            : [NSString stringWithFormat:@"%@, %@%@",action[@"x"],action[@"y"],
              [name isEqualToString:@"scroll"] ? [NSString stringWithFormat:@" (%@ lines)",action[@"delta"]] : @""];
        if (stringWithin(value,1100))
            detail = [NSString stringWithFormat:@"%@ in %@:\n%@",name.capitalizedString,snapshot[@"app"],value];
    }
    if (!detail || ([name hasPrefix:@"open_"] && !url)) {
        [self report:failure(@"Invalid target. Open an app or bring its window forward and take a fresh screenshot.")
            request:requestID session:session]; return;
    }
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"Allow Odwyn to use your Mac?";
    alert.informativeText = [NSString stringWithFormat:@"%@\n\nAgent’s reason: %@",detail,reason];
    [alert addButtonWithTitle:@"Don’t Allow"];
    [alert addButtonWithTitle:@"Allow Once"];
    if (@available(macOS 14.0, *)) [NSApp activate];
    else [NSApp activateIgnoringOtherApps:YES];
    NSTimer *timer = [NSTimer timerWithTimeInterval:45 repeats:NO block:^(__unused NSTimer *expired) {
        if (NSApp.modalWindow == alert.window) [NSApp stopModalWithCode:NSModalResponseAbort];
    }];
    [NSRunLoop.mainRunLoop addTimer:timer forMode:NSModalPanelRunLoopMode];
    NSModalResponse decision = [alert runModal];
    [timer invalidate];
    if (front.processIdentifier != NSProcessInfo.processInfo.processIdentifier) [front activateWithOptions:0];
    if (![self.session isEqualToString:session]) return;
    if (decision != NSAlertSecondButtonReturn) {
        NSString *error = decision == NSModalResponseAbort ? @"Mac approval timed out." : @"Owner declined desktop action.";
        [self report:failure(error) request:requestID session:session]; return;
    }
    [self send:@{@"phase":@"start", @"id":requestID} then:^(NSDictionary *response) {
        if (![self.session isEqualToString:session]) return;
        if (![response[@"ok"] isEqual:@YES]) { [self again:session]; return; }
        DesktopReply finish = ^(NSDictionary *result) { [self report:result request:requestID session:session]; };
        if ([name isEqualToString:@"screenshot"]) {
            [self capture:window job:job session:session then:finish];
        } else if ([name isEqualToString:@"apps"]) {
            finish(@{@"apps":apps()});
        } else if ([name isEqualToString:@"open_app"]) {
            self.snapshot = nil;
            [NSWorkspace.sharedWorkspace openApplicationAtURL:url configuration:[NSWorkspaceOpenConfiguration configuration]
                completionHandler:^(NSRunningApplication *app, NSError *error) {
                    dispatch_async(dispatch_get_main_queue(), ^{ finish(app && !error ? @{} : failure(@"Could not open the app.")); });
                }];
        } else if ([name isEqualToString:@"open_url"]) {
            self.snapshot = nil;
            finish([NSWorkspace.sharedWorkspace openURL:url] ? @{} : failure(@"Could not open the address."));
        } else {
            self.snapshot = nil;
            finish([self input:action snapshot:snapshot]);
        }
    }];
}
@end

void odwyn_toggle_computer(void *handle, const char *origin) {
    if (@available(macOS 14.0, *)) {
        // ScreenCaptureKit is weak-linked so older Macs can still sign in.
    } else {
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"Computer Control requires macOS 14 or later";
        [alert runModal];
        return;
    }
    WKWebView *view = (__bridge WKWebView *)handle;
    OdwynComputer *computer = objc_getAssociatedObject(view, &computerAssociation);
    if (computer.session) {
        [computer stop];
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"Computer Control is off";
        [alert runModal];
        return;
    }
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"Enable Computer Control?";
    alert.informativeText = @"Agents on this Odwyn server can ask to open apps and control their windows. Each action needs your approval on this Mac. Approved screenshots go to your server and AI provider.";
    [alert addButtonWithTitle:@"Cancel"];
    [alert addButtonWithTitle:@"Enable"];
    if ([alert runModal] != NSAlertSecondButtonReturn) return;
    computer = [OdwynComputer new];
    computer.view = view;
    computer.origin = [NSString stringWithUTF8String:origin];
    computer.session = NSUUID.UUID.UUIDString.lowercaseString;
    objc_setAssociatedObject(view, &computerAssociation, computer, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    [computer poll];
}

void odwyn_stop_computer(void *handle) {
    WKWebView *view = (__bridge WKWebView *)handle;
    OdwynComputer *computer = objc_getAssociatedObject(view, &computerAssociation);
    [computer stop];
}
