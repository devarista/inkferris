use crate::errors::CommandError;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
pub struct VaultState(pub Mutex<Option<PathBuf>>);

pub fn set_root(state: &VaultState, root: PathBuf) {
    *state.0.lock().unwrap() = Some(root);
}

/// The one open vault root, canonicalized the same way `resolve` does, so a
/// path it returns can be compared against (or stripped from) resolved paths.
pub fn root(state: &VaultState) -> Result<PathBuf, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    dunce::canonicalize(&root).map_err(|e| CommandError::Io(e.to_string()))
}

pub fn resolve(state: &VaultState, path: &Path) -> Result<PathBuf, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    let root = dunce::canonicalize(&root).map_err(|e| CommandError::Io(e.to_string()))?;
    // Join relative paths onto the root; absolute paths stay as given.
    let candidate = if path.is_absolute() { path.to_path_buf() } else { root.join(path) };
    // Canonicalize the nearest existing ancestor, then re-append the rest,
    // so writes to not-yet-existing files are still checked.
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    let mut canon = {
        let mut existing = candidate.as_path();
        loop {
            let is_link = std::fs::symlink_metadata(existing)
                .map(|m| m.file_type().is_symlink())
                .unwrap_or(false);
            if is_link {
                // A link (even one whose target is missing) must never be kept as
                // a plain tail component: a later write would follow it. Resolve
                // it now, and reject it if the target cannot be verified.
                break dunce::canonicalize(existing).map_err(|_| CommandError::OutsideVault)?;
            }
            if existing.exists() {
                break dunce::canonicalize(existing).map_err(|e| CommandError::Io(e.to_string()))?;
            }
            rest.push(existing.file_name().ok_or(CommandError::OutsideVault)?);
            existing = existing.parent().ok_or(CommandError::OutsideVault)?;
        }
    };
    for part in rest.iter().rev() {
        canon.push(part);
    }
    if canon.starts_with(&root) {
        Ok(canon)
    } else {
        Err(CommandError::OutsideVault)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state_with(root: &std::path::Path) -> VaultState {
        let s = VaultState::default();
        set_root(&s, root.to_path_buf());
        s
    }

    #[test]
    fn relative_path_inside_vault_resolves() {
        let root = std::env::temp_dir().join("inkferris-vault-rel");
        std::fs::create_dir_all(root.join("sub")).unwrap();
        let s = state_with(&root);
        let got = resolve(&s, std::path::Path::new("sub/a.md")).unwrap();
        assert_eq!(got, root.join("sub/a.md"));
    }

    #[test]
    fn parent_traversal_is_rejected() {
        let root = std::env::temp_dir().join("inkferris-vault-dotdot");
        std::fs::create_dir_all(&root).unwrap();
        let s = state_with(&root);
        let err = resolve(&s, std::path::Path::new("../escape.md")).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::OutsideVault));
    }

    #[test]
    fn absolute_path_outside_vault_is_rejected() {
        let root = std::env::temp_dir().join("inkferris-vault-abs");
        std::fs::create_dir_all(&root).unwrap();
        let s = state_with(&root);
        let outside = std::env::temp_dir().join("elsewhere.md");
        let err = resolve(&s, &outside).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::OutsideVault));
    }

    #[test]
    fn resolve_without_vault_errors() {
        let s = VaultState::default();
        let err = resolve(&s, std::path::Path::new("a.md")).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::NoVault));
    }

    /// Creates a directory link at `link` pointing to `target`.
    /// Symlinks need Developer Mode or elevation on Windows, so fall back to a
    /// junction (`mklink /J`), which needs neither. Returns false if neither works.
    fn create_dir_link(link: &std::path::Path, target: &std::path::Path) -> bool {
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

    #[test]
    fn dangling_link_outside_vault_is_not_followed() {
        let root = std::env::temp_dir().join("inkferris-vault-dangling");
        let outside = std::env::temp_dir().join("inkferris-vault-dangling-outside");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside);
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        // Link inside the vault whose target does not exist and lies outside the vault.
        let target = outside.join("missing-dir");
        let link = root.join("escape");
        if !create_dir_link(&link, &target) {
            eprintln!("skipping: cannot create a directory link in this environment");
            return;
        }
        let s = state_with(&root);
        // A write to the returned path would follow the link and create the file
        // outside the vault, so resolve must not hand back an Ok path at all.
        let err = resolve(&s, std::path::Path::new("escape/x.md")).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::OutsideVault));
        let _ = std::fs::remove_dir(&link);
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside);
    }
}
