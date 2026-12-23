use crate::errors::CommandError;
use crate::note::file::{self as note, LineEnding, NoteFile};
use crate::vault::root::{self as vault, VaultState};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{Manager, State};

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    File,
    Dir,
}

#[derive(Serialize)]
pub struct NoteEntry {
    pub path: String,
    pub name: String,
    pub kind: EntryKind,
}

#[tauri::command]
pub fn set_vault(
    path: PathBuf,
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
) -> Result<String, CommandError> {
    // dunce, not std::fs::canonicalize: std returns a `\\?\`-prefixed path on
    // Windows, which would not match the dunce-normalized paths vault::resolve
    // hands back (make_folder strips the root off one of those).
    let canon = dunce::canonicalize(&path).map_err(|e| CommandError::Io(e.to_string()))?;
    if !canon.is_dir() {
        return Err(CommandError::Io("not a directory".into()));
    }
    // Images are served over the asset protocol; its scope must include the
    // vault or every local image is blocked. Recursive: notes live in subdirs.
    // Grant the scope before storing the root so a failure leaves no half-open
    // vault behind (the scope cannot be taken back once granted).
    app.asset_protocol_scope()
        .allow_directory(&canon, true)
        .map_err(|e| CommandError::Io(e.to_string()))?;
    // The caller keeps the canonical path as the vault it shows and compares
    // against OS-dropped paths (a trailing slash or an 8.3 case would not
    // match disk). Forward slashes, the same convention as every other path
    // this API returns to the frontend.
    let shown = canon.to_string_lossy().replace('\\', "/");
    vault::set_root(&state, canon);
    Ok(shown)
}

/// Lists notes under `dir`. An entry that cannot be read (permissions, a file
/// deleted mid-walk, a broken link) is skipped rather than failing the whole
/// listing: one bad file should not hide the rest of the vault. The top-level
/// `read_dir` of the root still errors, since nothing could be listed.
fn walk(root: &Path, dir: &Path, out: &mut Vec<NoteEntry>) -> Result<(), CommandError> {
    let entries = std::fs::read_dir(dir).map_err(|e| CommandError::Io(e.to_string()))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        // file_type() does not follow links: a symlink or junction is neither a
        // directory nor a file here, so it is skipped. Following one could list
        // notes outside the vault, or recurse forever on a link to an ancestor.
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        let p = entry.path();
        if ft.is_dir() {
            let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
            out.push(NoteEntry { path: rel, name, kind: EntryKind::Dir });
            // A subdirectory that cannot be read is skipped for the same reason.
            let _ = walk(root, &p, out);
        } else if ft.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")) {
            let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
            out.push(NoteEntry { path: rel, name, kind: EntryKind::File });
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

/// Adds the `.md` extension unless the name already ends with one, in any case
/// (`NOTE.MD` is a markdown file too, and must not become `NOTE.MD.md`).
fn note_file_name(name: &str) -> String {
    if name.to_ascii_lowercase().ends_with(".md") { name.to_string() } else { format!("{name}.md") }
}

#[tauri::command]
pub fn create_note(name: String, parent: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    make_note(&state, &name, &parent)
}

#[tauri::command]
pub fn create_folder(path: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    make_folder(&state, &path)
}

/// The vault root, canonicalized the same way `vault::resolve` does.
fn canonical_root(state: &VaultState) -> Result<PathBuf, CommandError> {
    vault::root(state)
}

/// Creates `path` (and any missing parents) under the vault root, and returns
/// its normalized vault-relative path (the form `list_notes` reports).
/// Refuses a path that already exists, so a typo cannot silently merge two
/// folders, and a hidden segment, which `walk` would skip: the folder would be
/// created but never shown.
fn make_folder(state: &VaultState, path: &str) -> Result<String, CommandError> {
    let root = canonical_root(state)?;
    let full = vault::resolve(state, Path::new(path))?;
    let rel = full
        .strip_prefix(&root)
        .map_err(|_| CommandError::OutsideVault)?
        .to_string_lossy()
        .replace('\\', "/");
    if rel.split('/').any(|seg| seg.starts_with('.')) {
        return Err(CommandError::Io("folder names cannot start with a dot".into()));
    }
    if full.exists() {
        return Err(CommandError::Io("already exists".into()));
    }
    std::fs::create_dir_all(&full).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(rel)
}

/// Creates an empty note `name` (`.md` added unless already present) inside
/// `parent`, and returns its vault-relative path. The name is one segment: a
/// separator would let it pick its own directory, so it is refused. An empty
/// name is refused too: it would write a hidden ".md". A hidden name is
/// refused for the same reason as in `make_folder`: `walk` skips it. Every
/// refusal is an Io error carrying a message the app can show as is.
fn make_note(state: &VaultState, name: &str, parent: &str) -> Result<String, CommandError> {
    if name.trim().is_empty() {
        return Err(CommandError::Io("note name cannot be empty".into()));
    }
    if name.contains('/') || name.contains('\\') {
        return Err(CommandError::Io("note names cannot contain a path separator".into()));
    }
    if name.starts_with('.') {
        return Err(CommandError::Io("note names cannot start with a dot".into()));
    }
    let rel = if parent.is_empty() { note_file_name(name) } else { format!("{parent}/{}", note_file_name(name)) };
    let full = vault::resolve(state, Path::new(&rel))?;
    if full.exists() {
        return Err(CommandError::Io("note already exists".into()));
    }
    std::fs::write(&full, b"").map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(rel)
}

#[tauri::command]
pub fn rename_entry(path: String, new_name: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    rename_entry_in(&state, &path, &new_name)
}

/// Renames the note or folder at `path` to `new_name` (a single segment; `.md`
/// is added to a file unless already present) and returns its new
/// vault-relative path. Both endpoints resolve through `vault::resolve`, so a
/// rename cannot escape the vault, and the new name has no separator, so the
/// target is always a sibling of the source: a rename can never move an entry
/// inside itself. An occupied target is refused, including renaming an entry
/// to another spelling of its own name. A case-only rename (`a.md` ->
/// `A.md`) is not occupied on a case-insensitive filesystem: the target *is*
/// the source, so it goes through a temporary name instead of being refused.
/// A hidden name is refused for the same reason as in `make_note`: `walk`
/// skips it, so the entry would vanish from the list. Every refusal is an Io
/// error with a message the app can show as is.
fn rename_entry_in(state: &VaultState, path: &str, new_name: &str) -> Result<String, CommandError> {
    if new_name.trim().is_empty() || new_name.contains('/') || new_name.contains('\\') || new_name == "." || new_name == ".." {
        return Err(CommandError::Io("name must be one non-empty path segment".into()));
    }
    if new_name.starts_with('.') {
        return Err(CommandError::Io("names cannot start with a dot".into()));
    }
    let full = vault::resolve(state, Path::new(path))?;
    let name = if full.is_file() { note_file_name(new_name) } else { new_name.to_string() };
    let parent = path.rsplit_once('/').map(|(p, _)| p).unwrap_or("");
    let rel = if parent.is_empty() { name.clone() } else { format!("{parent}/{name}") };
    let target = vault::resolve(state, Path::new(&rel))?;
    if target.exists() {
        // On a case-insensitive filesystem the target of a case-only rename is
        // the source itself (canonicalized, both are the same file). Resolve
        // hands back the on-disk spelling, so the rename below uses the
        // intended one (full's folder plus the new name) instead.
        let same = match (dunce::canonicalize(&target), dunce::canonicalize(&full)) {
            (Ok(t), Ok(f)) => t == f,
            _ => false,
        };
        if !same {
            return Err(CommandError::Io("a note or folder with that name already exists".into()));
        }
        let intended = full.with_file_name(&name);
        // Windows refuses `rename(x, X)` outright, so step through a temp
        // name; elsewhere a case-only change renames directly, which keeps
        // the original file on failure.
        #[cfg(windows)]
        {
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let temp = full.with_file_name(format!(".rename-{}-{stamp}.tmp", std::process::id()));
            std::fs::rename(&full, &temp).map_err(|e| CommandError::Io(e.to_string()))?;
            if let Err(e) = std::fs::rename(&temp, &intended) {
                // Put it back rather than leave the entry under the temp name.
                let _ = std::fs::rename(&temp, &full);
                return Err(CommandError::Io(e.to_string()));
            }
        }
        #[cfg(not(windows))]
        std::fs::rename(&full, &intended).map_err(|e| CommandError::Io(e.to_string()))?;
        return Ok(rel);
    }
    std::fs::rename(&full, &target).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(rel)
}

#[tauri::command]
pub fn move_entry(path: String, new_parent: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    move_entry_in(&state, &path, &new_parent)
}

/// Moves the note or folder at `path` into the folder `new_parent` ("" is the
/// vault root) and returns its new vault-relative path. Both endpoints resolve
/// through `vault::resolve`, so neither can escape the vault. A folder cannot
/// be moved inside itself or one of its descendants (the rename would detach
/// the subtree), and an occupied target is refused rather than overwritten.
fn move_entry_in(state: &VaultState, path: &str, new_parent: &str) -> Result<String, CommandError> {
    let from = vault::resolve(state, Path::new(path))?;
    let parent = vault::resolve(state, Path::new(new_parent))?;
    if !parent.is_dir() {
        return Err(CommandError::Io("not a folder".into()));
    }
    let name = from.file_name().ok_or(CommandError::OutsideVault)?.to_owned();
    let target = parent.join(&name);
    // Move into where it already is: a no-op, not a self-move error (the
    // target would otherwise "already exist", being the source).
    if target == from {
        return Ok(target.strip_prefix(vault::root(state)?).unwrap().to_string_lossy().replace('\\', "/"));
    }
    if from.is_dir() && target.starts_with(&from) {
        return Err(CommandError::OutsideVault);
    }
    if target.exists() {
        return Err(CommandError::Io("already exists there".into()));
    }
    std::fs::rename(&from, &target).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(target.strip_prefix(vault::root(state)?).unwrap().to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
pub fn delete_entry(path: String, state: State<'_, VaultState>) -> Result<(), CommandError> {
    delete_entry_in(&state, &path)
}

/// Sends the note or folder at `path` to the OS trash (recoverable; never a
/// hard delete) and returns nothing. The vault root itself is refused: a
/// trashed vault would leave the app pointing at a folder that no longer
/// exists. The check is on the resolved path, not the string: ".", "sub/.."
/// and "" all resolve to the root.
fn delete_entry_in(state: &VaultState, path: &str) -> Result<(), CommandError> {
    if path.trim_matches('/').is_empty() {
        return Err(CommandError::OutsideVault);
    }
    let full = vault::resolve(state, Path::new(path))?;
    if full == vault::root(state)? {
        return Err(CommandError::OutsideVault);
    }
    trash::delete(&full).map_err(|e| CommandError::Io(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Creates a directory link at `link` pointing to `target`.
    /// Symlinks need Developer Mode or elevation on Windows, so fall back to a
    /// junction (`mklink /J`), which needs neither. Returns false if neither works.
    fn create_dir_link(link: &Path, target: &Path) -> bool {
        #[cfg(windows)]
        {
            if std::os::windows::fs::symlink_dir(target, link).is_ok() {
                return true;
            }
            std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(link)
                .arg(target)
                .stdout(std::process::Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
        #[cfg(not(windows))]
        {
            std::os::unix::fs::symlink(target, link).is_ok()
        }
    }

    fn fresh_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("inkferris-commands-{tag}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn walk_does_not_follow_a_link_outside_the_vault() {
        let root = fresh_dir("walk-outside");
        let outside = fresh_dir("walk-outside-target");
        std::fs::write(root.join("real.md"), b"x").unwrap();
        std::fs::write(outside.join("secret.md"), b"x").unwrap();
        let link = root.join("escape");
        if !create_dir_link(&link, &outside) {
            eprintln!("skipping: cannot create a directory link in this environment");
            return;
        }
        let mut out = Vec::new();
        walk(&root, &root, &mut out).unwrap();
        let paths: Vec<&str> = out.iter().filter(|e| matches!(e.kind, EntryKind::File)).map(|e| e.path.as_str()).collect();
        assert_eq!(paths, vec!["real.md"]);
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside);
    }

    #[test]
    fn walk_does_not_recurse_forever_on_a_link_to_an_ancestor() {
        let root = fresh_dir("walk-loop");
        std::fs::write(root.join("real.md"), b"x").unwrap();
        // A link back to the vault root: following it would recurse without end.
        let link = root.join("loop");
        if !create_dir_link(&link, &root) {
            eprintln!("skipping: cannot create a directory link in this environment");
            return;
        }
        let mut out = Vec::new();
        walk(&root, &root, &mut out).unwrap();
        let files: Vec<&str> = out.iter().filter(|e| matches!(e.kind, EntryKind::File)).map(|e| e.path.as_str()).collect();
        assert_eq!(files, vec!["real.md"]);
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn walk_lists_an_uppercase_md_extension() {
        let root = fresh_dir("walk-upper");
        std::fs::write(root.join("NOTE.MD"), b"x").unwrap();
        std::fs::write(root.join("lower.md"), b"x").unwrap();
        std::fs::write(root.join("not-a-note.txt"), b"x").unwrap();
        let mut out = Vec::new();
        walk(&root, &root, &mut out).unwrap();
        let mut paths: Vec<&str> = out.iter().filter(|e| matches!(e.kind, EntryKind::File)).map(|e| e.path.as_str()).collect();
        paths.sort();
        assert_eq!(paths, vec!["NOTE.MD", "lower.md"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn walk_skips_an_unreadable_subdirectory_instead_of_failing() {
        let root = fresh_dir("walk-skip");
        std::fs::write(root.join("real.md"), b"x").unwrap();
        // A dangling directory link: file_type() says dir, read_dir() then errors.
        let link = root.join("broken");
        if !create_dir_link(&link, &root.join("does-not-exist")) {
            eprintln!("skipping: cannot create a directory link in this environment");
            return;
        }
        let mut out = Vec::new();
        walk(&root, &root, &mut out).unwrap();
        let files: Vec<&str> = out.iter().filter(|e| matches!(e.kind, EntryKind::File)).map(|e| e.path.as_str()).collect();
        assert_eq!(files, vec!["real.md"]);
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn walk_lists_directories_and_files() {
        let root = fresh_dir("walk-kinds");
        std::fs::create_dir_all(root.join("sub/deep")).unwrap();
        std::fs::write(root.join("a.md"), b"x").unwrap();
        let mut out = Vec::new();
        walk(&root, &root, &mut out).unwrap();
        // Asserted on the serialized value: the `"file" | "dir"` wire contract is
        // what the TS mirror in src/lib/api.ts depends on, not the Rust enum.
        let mut rows: Vec<(String, serde_json::Value)> =
            out.iter().map(|e| (e.path.clone(), serde_json::to_value(e).unwrap())).collect();
        rows.sort_by(|a, b| a.0.cmp(&b.0));
        let rows: Vec<serde_json::Value> = rows.into_iter().map(|(_, v)| v).collect();
        assert_eq!(
            rows,
            vec![
                serde_json::json!({"path": "a.md", "name": "a.md", "kind": "file"}),
                serde_json::json!({"path": "sub", "name": "sub", "kind": "dir"}),
                serde_json::json!({"path": "sub/deep", "name": "deep", "kind": "dir"}),
            ]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn note_file_name_adds_md_only_when_missing_in_any_case() {
        assert_eq!(note_file_name("hello"), "hello.md");
        assert_eq!(note_file_name("hello.md"), "hello.md");
        assert_eq!(note_file_name("UPPER.MD"), "UPPER.MD");
    }

    #[test]
    fn create_folder_makes_nested_dirs_and_refuses_existing() {
        let root = fresh_dir("mkdir");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        let got = make_folder(&s, "a/b").unwrap();
        assert_eq!(got, "a/b");
        assert!(root.join("a/b").is_dir());
        assert!(make_folder(&s, "a/b").is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_note_inside_a_folder() {
        let root = fresh_dir("note-in-dir");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("sub")).unwrap();
        assert_eq!(make_note(&s, "hello", "sub").unwrap(), "sub/hello.md");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_folder_returns_the_normalized_relative_path() {
        let root = fresh_dir("mkdir-normalize");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        // The returned path must be one list_notes can report back.
        assert_eq!(make_folder(&s, "./a").unwrap(), "a");
        assert!(root.join("a").is_dir());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_folder_refuses_a_hidden_name() {
        let root = fresh_dir("mkdir-hidden");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        assert!(make_folder(&s, ".notes").is_err());
        assert!(make_folder(&s, "a/.notes").is_err());
        assert!(!root.join(".notes").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_note_refuses_a_hidden_name() {
        let root = fresh_dir("note-hidden");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        assert!(make_note(&s, ".secret", "").is_err());
        assert!(!root.join(".secret.md").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_note_refuses_an_empty_name() {
        let root = fresh_dir("note-empty");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        assert!(make_note(&s, "", "").is_err());
        assert!(make_note(&s, "   ", "").is_err());
        // An empty name would otherwise write a hidden ".md" at the root.
        assert!(!root.join(".md").exists());
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn create_note_refuses_a_separator_with_a_human_message() {
        let root = fresh_dir("note-sep");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        // Not OutsideVault (the app would show the bare enum name): an Io
        // error whose message is what the user reads.
        match make_note(&s, "a/b", "") {
            Err(CommandError::Io(msg)) => assert!(msg.contains("separator"), "{msg}"),
            other => panic!("expected an Io error, got {other:?}"),
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rename_keeps_the_md_extension_and_refuses_to_overwrite() {
        let root = fresh_dir("rename");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::write(root.join("a/x.md"), b"").unwrap();
        assert_eq!(rename_entry_in(&s, "a/x.md", "y").unwrap(), "a/y.md");
        std::fs::write(root.join("a/z.md"), b"").unwrap();
        assert!(rename_entry_in(&s, "a/y.md", "z.md").is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rename_can_change_only_the_case() {
        let root = fresh_dir("rename-case");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::write(root.join("a.md"), b"content").unwrap();
        std::fs::create_dir_all(root.join("dir")).unwrap();
        std::fs::write(root.join("dir/inner.md"), b"x").unwrap();
        // On Windows the target "A.md" already exists (it is the source): the
        // rename must still go through, not be refused as occupied.
        assert_eq!(rename_entry_in(&s, "a.md", "A").unwrap(), "A.md");
        // The on-disk spelling is what changed: exists() cannot tell (the
        // filesystem is case-insensitive), the directory listing can.
        let names: Vec<String> = std::fs::read_dir(&root).unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .filter(|n| n.to_ascii_lowercase().ends_with(".md"))
            .collect();
        assert_eq!(names, vec!["A.md"]);
        assert_eq!(std::fs::read(root.join("A.md")).unwrap(), b"content");
        assert_eq!(rename_entry_in(&s, "dir", "DIR").unwrap(), "DIR");
        let dirs: Vec<String> = std::fs::read_dir(&root).unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .filter(|n| !n.to_ascii_lowercase().ends_with(".md"))
            .collect();
        assert_eq!(dirs, vec!["DIR"]);
        assert!(root.join("DIR/inner.md").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rename_to_another_spelling_of_its_own_name_is_a_no_op() {
        let root = fresh_dir("rename-self");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::write(root.join("same.md"), b"kept").unwrap();
        assert_eq!(rename_entry_in(&s, "same.md", "same.md").unwrap(), "same.md");
        assert_eq!(std::fs::read(root.join("same.md")).unwrap(), b"kept");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn move_refuses_an_occupied_target() {
        let root = fresh_dir("move-occupied");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(root.join("dst")).unwrap();
        std::fs::write(root.join("src/a.md"), b"src").unwrap();
        std::fs::write(root.join("dst/a.md"), b"dst").unwrap();
        assert!(move_entry_in(&s, "src/a.md", "dst").is_err());
        // Neither file was touched.
        assert_eq!(std::fs::read(root.join("src/a.md")).unwrap(), b"src");
        assert_eq!(std::fs::read(root.join("dst/a.md")).unwrap(), b"dst");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn move_into_its_own_folder_is_a_no_op() {
        let root = fresh_dir("move-self");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("sub/a.md"), b"x").unwrap();
        assert_eq!(move_entry_in(&s, "sub/a.md", "sub").unwrap(), "sub/a.md");
        assert!(root.join("sub/a.md").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rename_refuses_a_hidden_name() {
        let root = fresh_dir("rename-hidden");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::write(root.join("x.md"), b"").unwrap();
        std::fs::create_dir_all(root.join("d")).unwrap();
        assert!(rename_entry_in(&s, "x.md", ".secret").is_err());
        assert!(rename_entry_in(&s, "d", ".hidden").is_err());
        assert!(root.join("x.md").exists());
        assert!(!root.join(".secret.md").exists());
        assert!(root.join("d").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn move_refuses_into_own_descendant() {
        let root = fresh_dir("move");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("a/b")).unwrap();
        assert!(move_entry_in(&s, "a", "a/b").is_err());
        assert_eq!(move_entry_in(&s, "a/b", "").unwrap(), "b");
        assert!(root.join("b").is_dir());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_refuses_the_vault_root() {
        let root = fresh_dir("delete-root");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        assert!(delete_entry_in(&s, "").is_err());
        // Not just the empty string: any path that resolves to the root
        // ("." or "sub/..") would trash the whole vault.
        std::fs::create_dir_all(root.join("sub")).unwrap();
        assert!(delete_entry_in(&s, ".").is_err());
        assert!(delete_entry_in(&s, "sub/..").is_err());
        assert!(root.exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rename_folder_returns_the_normalized_relative_path() {
        let root = fresh_dir("rename-dir");
        let s = vault::VaultState::default();
        vault::set_root(&s, root.clone());
        std::fs::create_dir_all(root.join("a/inner")).unwrap();
        // The returned path must be one list_notes can report back.
        assert_eq!(rename_entry_in(&s, "a", "b").unwrap(), "b");
        assert!(root.join("b/inner").is_dir());
        assert!(!root.join("a").exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
