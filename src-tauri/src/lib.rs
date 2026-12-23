pub mod commands;
pub mod errors;
pub mod note;
pub mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .plugin(tauri_plugin_dialog::init())
    .manage(vault::root::VaultState::default())
    .invoke_handler(tauri::generate_handler![
      commands::app::set_vault,
      commands::app::list_notes,
      commands::app::read_note,
      commands::app::write_note,
      commands::app::create_note,
      commands::app::create_folder,
      commands::app::rename_entry,
      commands::app::move_entry,
      commands::app::delete_entry
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
