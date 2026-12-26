#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod adopt;

use lan_core::{local_addresses, HostInfo, HostOptions, Relay};
use std::collections::HashMap;
use tauri::{Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

#[tauri::command]
async fn lan_start_host(relay: State<'_, Relay>, options: HostOptions) -> Result<HostInfo, String> { relay.start_host(options).await }
#[tauri::command]
async fn lan_advertise(relay: State<'_, Relay>, name: String, meta: HashMap<String, String>) -> Result<(), String> { relay.advertise(&name, &meta) }
#[tauri::command]
async fn lan_stop_host(relay: State<'_, Relay>) -> Result<(), String> { relay.stop_host(); Ok(()) }
#[tauri::command]
async fn lan_connect(relay: State<'_, Relay>, url: String) -> Result<u32, String> { relay.connect(&url).await }
#[tauri::command]
async fn lan_send(relay: State<'_, Relay>, conn: u32, text: String) -> Result<bool, String> { Ok(relay.send(conn, text)) }
#[tauri::command]
async fn lan_close(relay: State<'_, Relay>, conn: u32) -> Result<(), String> { relay.close(conn); Ok(()) }
#[tauri::command]
async fn lan_start_browse(relay: State<'_, Relay>) -> Result<(), String> { relay.start_browse() }
#[tauri::command]
async fn lan_stop_browse(relay: State<'_, Relay>) -> Result<(), String> { relay.stop_browse(); Ok(()) }
#[tauri::command]
fn lan_addresses() -> Vec<String> { local_addresses() }
#[tauri::command]
fn notify(app: tauri::AppHandle, title: String, body: String) { let _ = app.notification().builder().title(title).body(body).show(); }

fn main() {
    adopt::run();
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
            app.manage(Relay::new(tx));
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                while let Some(ev) = rx.recv().await {
                    let _ = handle.emit("lan", ev);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            lan_start_host, lan_advertise, lan_stop_host, lan_connect, lan_send, lan_close, lan_start_browse, lan_stop_browse, lan_addresses, notify
        ])
        .run(tauri::generate_context!())
        .expect("could not start YEK! Arena");
}
