use crate::errors::CommandError;
use crate::note::{self, LineEnding, NoteFile};
use crate::vault::{self, VaultState};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::State;

#[derive(Serialize)]
pub struct NoteEntry {
    pub path: String,
    pub name: String,
}

#[tauri::command]
pub fn set_vault(path: PathBuf, state: State<'_, VaultState>) -> Result<(), CommandError> {
    // dunce, not std::fs::canonicalize: std returns a `\\?\`-prefixed path on
    // Windows, which would not match the dunce-normalized paths vault::resolve
    // hands back (create_note strips the root off one of those).
    let canon = dunce::canonicalize(&path).map_err(|e| CommandError::Io(e.to_string()))?;
    vault::set_root(&state, canon);
    Ok(())
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<NoteEntry>) -> Result<(), CommandError> {
    let entries = std::fs::read_dir(dir).map_err(|e| CommandError::Io(e.to_string()))?;
    for entry in entries {
        let entry = entry.map_err(|e| CommandError::Io(e.to_string()))?;
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if p.is_dir() {
            walk(root, &p, out)?;
        } else if p.extension().is_some_and(|e| e == "md") {
            let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
            out.push(NoteEntry { path: rel, name });
        }
    }
    Ok(())
}

#[tauri::command]
pub fn list_notes(state: State<'_, VaultState>) -> Result<Vec<NoteEntry>, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    let mut out = Vec::new();
    walk(&root, &root, &mut out)?;
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

#[tauri::command]
pub fn read_note(path: PathBuf, state: State<'_, VaultState>) -> Result<NoteFile, CommandError> {
    note::read_note(&vault::resolve(&state, &path)?)
}

#[tauri::command]
pub fn write_note(
    path: PathBuf,
    text: String,
    line_ending: LineEnding,
    has_bom: bool,
    expected_mtime_ms: u64,
    state: State<'_, VaultState>,
) -> Result<u64, CommandError> {
    note::write_note(&vault::resolve(&state, &path)?, &text, &line_ending, has_bom, expected_mtime_ms)
}

#[tauri::command]
pub fn create_note(name: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    if name.contains('/') || name.contains('\\') {
        return Err(CommandError::OutsideVault);
    }
    let file_name = if name.ends_with(".md") { name } else { format!("{name}.md") };
    let full = vault::resolve(&state, Path::new(&file_name))?;
    if full.exists() {
        return Err(CommandError::Io("note already exists".into()));
    }
    std::fs::write(&full, b"").map_err(|e| CommandError::Io(e.to_string()))?;
    let rel = full.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/");
    Ok(rel)
}
