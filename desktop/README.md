# Odwyn Desktop

The Tauri client opens the Odwyn UI served by your server. The server handles AI providers, chat history, and attachments. Desktop tasks use the Mac for shell commands, local files, and browser actions. Web sessions use the server’s tools. Scheduled tasks created in Desktop use the Mac when Computer Control is connected and you approve their actions.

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

Computer Control connects automatically after sign-in to an updated Odwyn server. **Computer → This Mac** shows your connection status. This works with a local server or a remote HTTPS server. Start a chat task in Odwyn Desktop. You can ask about any folder your macOS user can access, specify an absolute working directory, or leave it at your home folder. For example, “Open example.com in my Mac browser and tell me what the window says.”

Approve each action in the native Mac dialog. Window capture requires macOS 14 or later. macOS may ask for **Screen & System Audio Recording** to capture a window and **Accessibility** to send input. Grant the permissions in System Settings and reopen Odwyn Desktop if macOS asks. The agent can list apps, open an app or an address in your default browser, capture the foreground app window, click, scroll, type, and press keys. Leave the target window in front while the agent works.

Commands run non-interactively. Approved command output and screenshots pass through your Odwyn server to your AI provider. Approved local attachments can be up to 1 MiB. Desktop workflow browser blocks support opening an address. Use **Server → Toggle Computer Control** to pause or reconnect local tools. Local shell commands and browser requests follow the Mac’s network and VPN settings. Disconnecting or quitting closes the desktop session. Desktop tasks need an active session when they use local tools. The launcher currently supports macOS.
