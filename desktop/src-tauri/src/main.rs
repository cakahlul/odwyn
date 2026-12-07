#[cfg(test)]
mod tests {
    use super::server_url;

    #[test]
    fn accepts_https_and_loopback_http_only() {
        for address in [
            "https://odwyn.example:8443/",
            "http://127.0.0.1:4317",
            "http://[::1]:4317/",
        ] {
            assert!(server_url(address).is_ok(), "{address}");
        }

        for address in [
            "http://odwyn.example",
            "http://localhost.example",
            "https://user:password@odwyn.example",
            "https://odwyn.example/settings",
            "https://odwyn.example/?token=test",
            "file:///tmp/odwyn",
            "",
        ] {
            assert!(server_url(address).is_err(), "{address}");
        }
    }
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder
        .setup(setup_window)
        .menu(server_menu)
        .on_menu_event(handle_server_menu);

    builder
        .invoke_handler(tauri::generate_handler![connect])
        .run(tauri::generate_context!())
        .expect("run Odwyn Desktop");
}

use tauri::Url;

#[cfg(target_os = "macos")]
use tauri::{webview::WebviewBuilder, LogicalPosition, Manager, WebviewUrl};

#[cfg(target_os = "macos")]
fn setup_window(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let config = &app.config().app.windows[0];
    let window = tauri::window::WindowBuilder::from_config(app, config)?.build()?;
    window.add_child(
        WebviewBuilder::new("launcher", WebviewUrl::App("index.html".into())).auto_resize(),
        LogicalPosition::new(0, 0),
        window.inner_size()?,
    )?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn server_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, Submenu};

    let menu = Menu::default(app)?;
    let disconnect = MenuItem::with_id(app, "disconnect", "Disconnect", true, None::<&str>)?;
    let computer = MenuItem::with_id(
        app,
        "computer",
        "Toggle Computer Control",
        true,
        None::<&str>,
    )?;
    menu.insert(
        &Submenu::with_items(app, "Server", true, &[&computer, &disconnect])?,
        1,
    )?;
    Ok(menu)
}

#[cfg(target_os = "macos")]
fn handle_server_menu(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    if event.id() == "computer" {
        if let Some(workspace) = app.get_webview("odwyn") {
            if let Some(url) = workspace
                .url()
                .ok()
                .filter(|url| matches!(url.scheme(), "http" | "https"))
            {
                if let Ok(origin) = CString::new(url.origin().ascii_serialization()) {
                    let _ = workspace.with_webview(move |view| unsafe {
                        odwyn_toggle_computer(view.inner(), origin.as_ptr());
                    });
                }
            }
        }
        return;
    }
    if event.id() != "disconnect" {
        return;
    }
    if let (Some(workspace), Some(launcher)) =
        (app.get_webview("odwyn"), app.get_webview("launcher"))
    {
        let _ = workspace.with_webview(|view| unsafe { odwyn_stop_computer(view.inner()) });
        let _ = workspace.close();
        let _ = launcher.reload();
        let _ = launcher.show();
        let _ = launcher.set_focus();
    }
}

fn server_url(input: &str) -> Result<Url, &'static str> {
    let url = Url::parse(input.trim()).map_err(|_| "Enter a valid Odwyn server URL.")?;
    let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if url.scheme() != "https" && !(url.scheme() == "http" && loopback) {
        return Err("Use HTTPS for remote servers. HTTP is supported on localhost.");
    }
    if !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Enter the server origin without credentials, a path, or a query.");
    }
    Ok(url)
}

#[cfg(target_os = "macos")]
use std::ffi::{c_char, c_void, CStr, CString};

#[cfg(target_os = "macos")]
extern "C" {
    fn odwyn_start_computer(webview: *mut c_void, origin: *const c_char);
    fn odwyn_toggle_computer(webview: *mut c_void, origin: *const c_char);
    fn odwyn_stop_computer(webview: *mut c_void);
    fn odwyn_install_auth(
        webview: *mut c_void,
        url: *const c_char,
        username: *const c_char,
        password: *const c_char,
        context: *mut c_void,
        finish: unsafe extern "C" fn(*mut c_void, *const c_char),
    );
}

#[cfg(target_os = "macos")]
unsafe extern "C" fn finish_sign_in(context: *mut c_void, error: *const c_char) {
    // The delegate returns the boxed sender exactly once, including on teardown.
    let sender = Box::from_raw(context.cast::<tauri::async_runtime::Sender<Result<(), String>>>());
    let result = if error.is_null() {
        Ok(())
    } else {
        Err(CStr::from_ptr(error).to_string_lossy().into_owned())
    };
    let _ = sender.try_send(result);
}

#[tauri::command]
#[cfg(target_os = "macos")]
async fn connect(
    launcher: tauri::Webview,
    address: String,
    username: String,
    password: String,
) -> Result<String, String> {
    use tauri::webview::{DownloadEvent, NewWindowResponse};

    let url = server_url(&address)?;
    if username.trim().is_empty() || username.contains(':') || password.is_empty() {
        return Err("Enter your Odwyn username and password.".into());
    }
    let username = CString::new(username).map_err(|_| "Invalid username.")?;
    let password = CString::new(password).map_err(|_| "Invalid password.")?;
    let address = CString::new(url.as_str()).map_err(|_| "Invalid server URL.")?;
    let app = launcher.app_handle();
    if app.get_webview("odwyn").is_some() {
        return Err("Disconnect from the current server before signing in again.".into());
    }

    let origin = url.origin();
    let computer_origin =
        CString::new(origin.ascii_serialization()).map_err(|_| "Invalid server origin.")?;
    let download_origin = origin.clone();
    let downloads = app.path().download_dir().ok();
    let window = launcher.window();
    let workspace = WebviewBuilder::new(
        "odwyn",
        WebviewUrl::External(Url::parse("about:blank").expect("valid blank URL")),
    )
    .auto_resize()
    .focused(false)
    .initialization_script(
        "document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.odwynComputer ??= 'off'; }, { once: true });",
    )
    .disable_drag_drop_handler()
    .incognito(true)
    .on_navigation(move |target| target.as_str() == "about:blank" || target.origin() == origin)
    .on_download(move |_, event| match event {
        DownloadEvent::Requested { url, destination } => {
            url.origin() == download_origin
                && downloads
                    .as_deref()
                    .is_some_and(|folder| destination.parent() == Some(folder))
        }
        _ => true,
    })
    .on_new_window(|target, _| {
        if matches!(target.scheme(), "http" | "https") {
            let _ = std::process::Command::new("/usr/bin/open")
                .arg(target.as_str())
                .status();
        }
        NewWindowResponse::Deny
    });
    let workspace = window
        .inner_size()
        .and_then(|size| window.add_child(workspace, LogicalPosition::new(0, 0), size))
        .map_err(|error| error.to_string())?;
    if let Err(error) = workspace.hide() {
        let _ = workspace.close();
        return Err(error.to_string());
    }

    let (sender, mut result) = tauri::async_runtime::channel(1);
    if let Err(error) = workspace.with_webview(move |view| {
        let context = Box::into_raw(Box::new(sender)).cast();
        // WKWebView copies the credentials and takes ownership of the callback context.
        unsafe {
            odwyn_install_auth(
                view.inner(),
                address.as_ptr(),
                username.as_ptr(),
                password.as_ptr(),
                context,
                finish_sign_in,
            );
        }
    }) {
        let _ = workspace.close();
        return Err(error.to_string());
    }

    let connected = result
        .recv()
        .await
        .unwrap_or_else(|| Err("Connection closed.".into()));
    let shown = connected.and_then(|()| {
        workspace
            .with_webview(move |view| unsafe {
                odwyn_start_computer(view.inner(), computer_origin.as_ptr());
            })
            .map_err(|error| error.to_string())?;
        workspace.show().map_err(|error| error.to_string())
    });
    if let Err(error) = shown {
        let _ = workspace.close();
        return Err(error);
    }
    let _ = launcher.hide();
    let _ = workspace.set_focus();
    Ok(url.to_string())
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn connect(address: &str) -> Result<String, String> {
    server_url(address)?;
    Err("Odwyn Desktop sign-in currently supports macOS.".into())
}
