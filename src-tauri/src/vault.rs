use crate::errors::CommandError;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
pub struct VaultState(pub Mutex<Option<PathBuf>>);

pub fn set_root(state: &VaultState, root: PathBuf) {
    *state.0.lock().unwrap() = Some(root);
}

pub fn resolve(state: &VaultState, path: &Path) -> Result<PathBuf, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    let root = dunce::canonicalize(&root).map_err(|e| CommandError::Io(e.to_string()))?;
    // Join relative paths onto the root; absolute paths stay as given.
    let candidate = if path.is_absolute() { path.to_path_buf() } else { root.join(path) };
    // Canonicalize the nearest existing ancestor, then re-append the rest,
    // so writes to not-yet-existing files are still checked.
    let mut existing = candidate.as_path();
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    while !existing.exists() {
        rest.push(existing.file_name().ok_or(CommandError::OutsideVault)?);
        existing = existing.parent().ok_or(CommandError::OutsideVault)?;
    }
    let mut canon = dunce::canonicalize(existing).map_err(|e| CommandError::Io(e.to_string()))?;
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
}
