// AppKit sends a stream of pressure events even when the cursor stays still.
// The local monitor sees only events delivered to this app. No global input tap.
#import <AppKit/AppKit.h>
#include <node_api.h>

static id monitor;
static napi_threadsafe_function stream;

static void deliver(napi_env env, napi_value callback, void *context, void *data) {
    if (!env || !callback) return;
    napi_value receiver, pressure;
    napi_get_undefined(env, &receiver);
    napi_create_double(env, (uintptr_t)data / 1024.0, &pressure);
    napi_call_function(env, receiver, callback, 1, &pressure, NULL);
}

static void stop(void *unused) {
    [NSEvent removeMonitor:monitor];
    monitor = nil;
    napi_release_threadsafe_function(stream, napi_tsfn_abort);
}

static napi_value startPressure(napi_env env, napi_callback_info info) {
    napi_value callback, name;
    size_t count = 1;
    napi_get_cb_info(env, info, &count, &callback, NULL, NULL);
    if (monitor || count != 1) return NULL;

    // Let Node deliver callbacks on the main JS loop, outside the AppKit event handler.
    napi_create_string_utf8(env, "Rift Force Touch", NAPI_AUTO_LENGTH, &name);
    if (napi_create_threadsafe_function(env, callback, NULL, name, 0, 1, NULL, NULL,
                                       NULL, deliver, &stream) != napi_ok) {
        napi_throw_error(env, NULL, "Could not start trackpad input");
        return NULL;
    }
    napi_unref_threadsafe_function(env, stream);
    napi_add_env_cleanup_hook(env, stop, NULL);

    NSPressureConfiguration *variable = [[NSPressureConfiguration alloc]
        initWithPressureBehavior:NSPressureBehaviorPrimaryGeneric];
    monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown | NSEventMaskPressure
        handler:^NSEvent *(NSEvent *event) {
            if (!event.window.isKeyWindow) return event;
            if (event.type == NSEventTypeLeftMouseDown) {
                // Single continuous pressure range until mouse-up, including during a drag.
                [variable set];
            } else if (event.stage > 0) {
                float level = event.stage == 1 ? event.pressure : 1;
                uintptr_t value = lroundf(fminf(1, fmaxf(0, level)) * 1024);
                napi_call_threadsafe_function(stream, (void *)value, napi_tsfn_nonblocking);
            }
            return event;
        }];
    return NULL;
}

NAPI_MODULE_INIT() {
    napi_value fn;
    napi_create_function(env, "listen", NAPI_AUTO_LENGTH, startPressure, NULL, &fn);
    return fn;
}
