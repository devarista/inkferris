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
    .manage(vault::VaultState::default())
    .invoke_handler(tauri::generate_handler![
      commands::set_vault,
      commands::list_notes,
      commands::read_note,
      commands::write_note,
      commands::create_note
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
