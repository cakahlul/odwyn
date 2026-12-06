fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/auth.m");
        println!("cargo:rerun-if-changed=src/computer.m");
        cc::Build::new()
            .file("src/auth.m")
            .file("src/computer.m")
            .flag("-fobjc-arc")
            .compile("odwyn_auth");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=WebKit");
        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
    }
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["connect"])),
    )
    .expect("build Tauri configuration");
}
