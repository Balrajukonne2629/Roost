#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri_plugin_notification::NotificationExt;

#[tauri::command]
fn notify_checkpoint(app: tauri::AppHandle, subject: String, minutes: u32) -> Result<(), String> {
    app.notification()
        .builder()
        .title(format!("{minutes}m focus checkpoint"))
        .body(format!("Keep going on {subject}!"))
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn notify_cap(app: tauri::AppHandle, subject: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title("Session auto-stopped at 6 hours")
        .body(format!("{subject} was saved at the 6-hour limit."))
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn notify_calendar(app: tauri::AppHandle, title: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title("Upcoming event")
        .body(title)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn notify_task_due(app: tauri::AppHandle, title: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title("Task due soon")
        .body(title)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_platform_info() -> &'static str {
    "windows-tauri"
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            notify_checkpoint,
            notify_cap,
            notify_calendar,
            notify_task_due,
            get_platform_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running Roost desktop");
}
