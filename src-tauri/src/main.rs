// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

// State holding active scheduled checkpoint tasks with cancellation tokens
struct CheckpointSchedulerState {
    active_alarms: Mutex<HashMap<i64, Arc<AtomicBool>>>,
}

#[tauri::command]
fn schedule_desktop_checkpoint(
    app: AppHandle,
    state: State<'_, CheckpointSchedulerState>,
    id: i64,
    title: String,
    body: String,
    delay_seconds: u64,
) -> Result<bool, String> {
    if let Ok(mut alarms) = state.active_alarms.lock() {
        if let Some(token) = alarms.remove(&id) {
            token.store(true, Ordering::SeqCst);
        }
        let cancel_token = Arc::new(AtomicBool::new(false));
        alarms.insert(id, Arc::clone(&cancel_token));

        let app_handle = app.clone();
        let cancel_token_clone = Arc::clone(&cancel_token);

        std::thread::spawn(move || {
            let sleep_duration = Duration::from_secs(delay_seconds);
            let start = std::time::Instant::now();

            while start.elapsed() < sleep_duration {
                if cancel_token_clone.load(Ordering::SeqCst) {
                    return;
                }
                let remaining = sleep_duration.saturating_sub(start.elapsed());
                let step = if remaining > Duration::from_millis(500) {
                    Duration::from_millis(500)
                } else {
                    remaining
                };
                std::thread::sleep(step);
            }

            if !cancel_token_clone.load(Ordering::SeqCst) {
                match app_handle
                    .notification()
                    .builder()
                    .title(&title)
                    .body(&body)
                    .show()
                {
                    Ok(_) => {
                        println!("[DESKTOP_NOTIF] Successfully dispatched native Windows toast (id={})", id);
                    }
                    Err(err) => {
                        eprintln!("[DESKTOP_NOTIF_ERROR] Windows toast delivery failed (id={}): {:?}", id, err);
                    }
                }
            }
        });

        Ok(true)
    } else {
        Err("Failed to acquire scheduler lock".to_string())
    }
}

#[tauri::command]
fn cancel_desktop_checkpoint(
    state: State<'_, CheckpointSchedulerState>,
    id: i64,
) -> Result<bool, String> {
    if let Ok(mut alarms) = state.active_alarms.lock() {
        if let Some(token) = alarms.remove(&id) {
            token.store(true, Ordering::SeqCst);
            return Ok(true);
        }
    }
    Ok(false)
}

#[tauri::command]
fn check_desktop_notification_permission(app: AppHandle) -> Result<String, String> {
    match app.notification().permission_state() {
        Ok(state) => Ok(format!("{:?}", state).to_lowercase()),
        Err(e) => Err(format!("Failed to query notification permission: {:?}", e)),
    }
}

#[tauri::command]
fn request_desktop_notification_permission(app: AppHandle) -> Result<String, String> {
    match app.notification().request_permission() {
        Ok(state) => Ok(format!("{:?}", state).to_lowercase()),
        Err(e) => Err(format!("Failed to request notification permission: {:?}", e)),
    }
}

#[tauri::command]
fn show_desktop_notification(app: AppHandle, title: String, body: String) -> Result<bool, String> {
    match app.notification().builder().title(&title).body(&body).show() {
        Ok(_) => Ok(true),
        Err(err) => Err(format!("Failed to show notification: {:?}", err)),
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(CheckpointSchedulerState {
            active_alarms: Mutex::new(HashMap::new()),
        })
        .invoke_handler(tauri::generate_handler![
            schedule_desktop_checkpoint,
            cancel_desktop_checkpoint,
            check_desktop_notification_permission,
            request_desktop_notification_permission,
            show_desktop_notification
        ])
        .run(tauri::generate_context!())
        .expect("error while running Roost desktop application");
}



