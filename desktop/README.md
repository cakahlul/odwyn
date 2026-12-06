# Odwyn Desktop

The Tauri client opens the Odwyn UI served by your server. Jobs, provider sign-in, history, and files live on that server.

## Run on macOS

Install Bun, Rust, and the Xcode command-line tools. Start Odwyn separately with `bun start` from the project root, or use an existing server.

From this directory, run:

```sh
bun install --frozen-lockfile
bun run dev
```

Enter `http://127.0.0.1:4317` for the local default or enter your remote server’s HTTPS origin. Use the same origin configured as `ODWYN_ORIGIN`. Enter your Odwyn owner username and password in the launcher. The launcher remembers the server URL for next time. The workspace opens in the same window. Choose **Server → Disconnect** to end the session and return to sign-in.

Build a local app with `bun run build`. The bundle is written to `src-tauri/target/release/bundle/macos/`.

Run the connection URL validation test with `cargo test --manifest-path src-tauri/Cargo.toml --locked`.
From the repository root, run `bun test desktop/test` for the desktop sign-in and native confirmation checks.

## Computer Control

On macOS 14 or later, sign in to an updated Odwyn server. **Computer → This Mac** shows your Mac connection status. To enable it, choose **Server → Toggle Computer Control → Enable** in the macOS menu bar. This works with a local server or a remote HTTPS server. Start a new chat task and explicitly ask the agent to use your Mac. For example, “Open example.com in my Mac browser and tell me what the window says.”

Approve each action in the native Mac dialog. macOS may ask for **Screen & System Audio Recording** to capture a window and **Accessibility** to send input. Grant the permissions in System Settings and reopen Odwyn Desktop if macOS asks. The agent can list apps, open an app or an address in your default browser, capture the foreground app window, click, scroll, type, and press keys. Leave the target window in front while the agent works.

Approved window screenshots pass through your connected Odwyn server to your AI provider. Use the same menu item to turn control off. Disconnecting or quitting closes the desktop session.
