mod scheduler;
mod transport;
use scheduler::Scheduler;
use std::sync::Arc;
use tauri::State;
use transport::Device;
type Shared = Arc<Scheduler>;

#[tauri::command]
async fn hid_list(state: State<'_, Shared>) -> Result<Vec<Device>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.list())
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn hid_open(path: String, state: State<'_, Shared>) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.open(&path))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn hid_close(path: String, state: State<'_, Shared>) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.close(&path))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn hid_exchange(
    path: String,
    data: Vec<u8>,
    state: State<'_, Shared>,
) -> Result<Vec<Vec<u8>>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.exchange(&path, data))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn hid_read_keymap(
    path: String,
    offset: u16,
    size: u16,
    state: State<'_, Shared>,
) -> Result<Vec<Vec<u8>>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.read_keymap(&path, offset, size))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn save_file(name: String, bytes: Vec<u8>) -> Result<(), String> {
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("File exceeds 32 MiB".into());
    }
    let name = std::path::Path::new(&name)
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or("via-export.json")
        .to_owned();
    let file = rfd::AsyncFileDialog::new()
        .set_file_name(name)
        .save_file()
        .await
        .ok_or("Save cancelled")?;
    file.write(&bytes).await.map_err(|e| e.to_string())
}
#[tauri::command]
fn diagnostic_report(report: String) {
    eprintln!("VIA_UI_DIAGNOSTIC: {report}");
}
fn main() {
    if std::env::args().any(|a| a == "--probe") {
        match transport::probe() {
            Ok(v) => println!("{}", serde_json::to_string_pretty(&v).unwrap()),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1)
            }
        }
        return;
    }
    let state = Arc::new(Scheduler::new().expect("HID initialization failed"));
    tauri::Builder::default()
        .setup(|app| {
            let window = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("VIA Desktop Rust")
            .inner_size(1200.0, 800.0)
            .min_inner_size(1024.0, 768.0)
            .on_navigation(|url| url.scheme() == "tauri" && url.host_str() == Some("localhost"));
            let window = if std::env::args().any(|a| a == "--render-profile") {
                window.initialization_script(include_str!("../../scripts/render-profile.js"))
            } else {
                window
            };
            let window = if std::env::args().any(|a| a == "--startup-profile") {
                window.initialization_script(include_str!("../../scripts/startup-profile.js"))
            } else {
                window
            };
            window.build()?;
            Ok(())
        })
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            hid_list,
            hid_open,
            hid_close,
            hid_exchange,
            hid_read_keymap,
            save_file,
            diagnostic_report
        ])
        .run(tauri::generate_context!())
        .expect("VIA Rust failed to start");
}
