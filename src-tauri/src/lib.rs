use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, Wry};

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://github.com/gexiaowei/kakko/releases")
        || url == "https://github.com/gexiaowei/kakko"
        || url == "https://referenceerror.xyz/kakko/")
    {
        return Err("Blocked unsupported external URL".into());
    }

    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open").arg(&url).status();

    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("cmd")
        .args(["/C", "start", "", &url])
        .status();

    #[cfg(target_os = "linux")]
    let result = std::process::Command::new("xdg-open").arg(&url).status();

    result
        .map_err(|error| format!("Failed to open URL: {error}"))
        .and_then(|status| {
            if status.success() {
                Ok(())
            } else {
                Err(format!("Open URL command exited with {status}"))
            }
        })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![open_external_url])
        .setup(|app| {
            let menu = build_menu(&app.handle())?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().0.clone();
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("menu-action", id);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn build_menu(app: &tauri::AppHandle<Wry>) -> tauri::Result<Menu<Wry>> {
    let app_sub = Submenu::new(app, "Kakko", true)?;
    let about_item = MenuItem::with_id(app, "app_about", "About Kakko", true, None::<&str>)?;
    let check_updates_item =
        MenuItem::with_id(app, "app_check_updates", "Check for Updates...", true, None::<&str>)?;
    let settings_item =
        MenuItem::with_id(app, "app_settings", "Settings...", true, Some("CmdOrCtrl+,"))?;
    app_sub.append(&about_item)?;
    app_sub.append(&PredefinedMenuItem::separator(app)?)?;
    app_sub.append(&check_updates_item)?;
    app_sub.append(&PredefinedMenuItem::separator(app)?)?;
    app_sub.append(&settings_item)?;
    app_sub.append(&PredefinedMenuItem::separator(app)?)?;
    app_sub.append(&PredefinedMenuItem::hide(app, Some("Hide Kakko"))?)?;
    app_sub.append(&PredefinedMenuItem::hide_others(app, Some("Hide Others"))?)?;
    app_sub.append(&PredefinedMenuItem::show_all(app, Some("Show All"))?)?;
    app_sub.append(&PredefinedMenuItem::separator(app)?)?;
    app_sub.append(&PredefinedMenuItem::quit(app, Some("Quit Kakko"))?)?;

    let file_new = MenuItem::with_id(app, "file_new", "New", true, Some("CmdOrCtrl+N"))?;
    let file_open = MenuItem::with_id(app, "file_open", "Open...", true, Some("CmdOrCtrl+O"))?;
    let file_save = MenuItem::with_id(app, "file_save", "Save", true, Some("CmdOrCtrl+S"))?;
    let file_save_as = MenuItem::with_id(
        app,
        "file_save_as",
        "Save As...",
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let file_sub = Submenu::new(app, "File", true)?;
    file_sub.append(&file_new)?;
    file_sub.append(&file_open)?;
    file_sub.append(&PredefinedMenuItem::separator(app)?)?;
    file_sub.append(&file_save)?;
    file_sub.append(&file_save_as)?;
    file_sub.append(&PredefinedMenuItem::separator(app)?)?;
    file_sub.append(&PredefinedMenuItem::close_window(app, Some("Close Window"))?)?;

    let edit_undo = MenuItem::with_id(app, "edit_undo", "Undo", true, Some("CmdOrCtrl+Z"))?;
    let edit_redo = MenuItem::with_id(
        app,
        "edit_redo",
        "Redo",
        true,
        Some("CmdOrCtrl+Shift+Z"),
    )?;
    let edit_search =
        MenuItem::with_id(app, "edit_search", "Search Tree", true, Some("CmdOrCtrl+F"))?;
    let edit_format = MenuItem::with_id(
        app,
        "edit_format",
        "Format",
        true,
        Some("CmdOrCtrl+Shift+F"),
    )?;
    let edit_minify = MenuItem::with_id(
        app,
        "edit_minify",
        "Minify",
        true,
        Some("CmdOrCtrl+Shift+M"),
    )?;
    let edit_validate = MenuItem::with_id(
        app,
        "edit_validate",
        "Validate",
        true,
        Some("CmdOrCtrl+Shift+V"),
    )?;
    let edit_sub = Submenu::new(app, "Edit", true)?;
    edit_sub.append(&edit_undo)?;
    edit_sub.append(&edit_redo)?;
    edit_sub.append(&PredefinedMenuItem::separator(app)?)?;
    edit_sub.append(&PredefinedMenuItem::cut(app, Some("Cut"))?)?;
    edit_sub.append(&PredefinedMenuItem::copy(app, Some("Copy"))?)?;
    edit_sub.append(&PredefinedMenuItem::paste(app, Some("Paste"))?)?;
    edit_sub.append(&PredefinedMenuItem::select_all(app, Some("Select All"))?)?;
    edit_sub.append(&PredefinedMenuItem::separator(app)?)?;
    edit_sub.append(&edit_search)?;
    edit_sub.append(&PredefinedMenuItem::separator(app)?)?;
    edit_sub.append(&edit_format)?;
    edit_sub.append(&edit_minify)?;
    edit_sub.append(&edit_validate)?;

    let view_expand = MenuItem::with_id(
        app,
        "view_expand",
        "Expand All",
        true,
        Some("CmdOrCtrl+Shift+]"),
    )?;
    let view_collapse = MenuItem::with_id(
        app,
        "view_collapse",
        "Collapse All",
        true,
        Some("CmdOrCtrl+Shift+["),
    )?;
    let view_sub = Submenu::new(app, "View", true)?;
    view_sub.append(&view_expand)?;
    view_sub.append(&view_collapse)?;

    let menu = Menu::new(app)?;
    menu.append(&app_sub)?;
    menu.append(&file_sub)?;
    menu.append(&edit_sub)?;
    menu.append(&view_sub)?;

    Ok(menu)
}
