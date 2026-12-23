use crate::errors::CommandError;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum LineEnding {
    Lf,
    Crlf,
}

#[derive(Debug, Serialize)]
pub struct NoteFile {
    pub text: String,
    pub line_ending: LineEnding,
    pub has_bom: bool,
    pub mtime_ms: u64,
}

pub fn mtime_ms(path: &Path) -> Result<u64, CommandError> {
    let t = std::fs::metadata(path)
        .map_err(|e| CommandError::Io(e.to_string()))?
        .modified()
        .map_err(|e| CommandError::Io(e.to_string()))?
        .duration_since(UNIX_EPOCH)
        .map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(t.as_millis() as u64)
}

pub fn read_note(path: &Path) -> Result<NoteFile, CommandError> {
    let bytes = std::fs::read(path).map_err(|e| CommandError::Io(e.to_string()))?;
    let mtime = mtime_ms(path)?;
    let (has_bom, rest) = match bytes.strip_prefix(b"\xEF\xBB\xBF".as_slice()) {
        Some(r) => (true, r),
        None => (false, bytes.as_slice()),
    };
    let raw = std::str::from_utf8(rest).map_err(|_| CommandError::NotUtf8)?;
    let line_ending = if raw.contains("\r\n") { LineEnding::Crlf } else { LineEnding::Lf };
    let text = raw.replace("\r\n", "\n");
    Ok(NoteFile { text, line_ending, has_bom, mtime_ms: mtime })
}

pub fn write_note(
    path: &Path,
    text: &str,
    line_ending: &LineEnding,
    has_bom: bool,
    expected_mtime_ms: u64,
) -> Result<u64, CommandError> {
    if path.exists() && mtime_ms(path)? != expected_mtime_ms {
        return Err(CommandError::Conflict);
    }
    let body = match line_ending {
        LineEnding::Lf => text.to_string(),
        LineEnding::Crlf => text.replace('\n', "\r\n"),
    };
    let mut out = Vec::new();
    if has_bom {
        out.extend_from_slice(b"\xEF\xBB\xBF");
    }
    out.extend_from_slice(body.as_bytes());
    std::fs::write(path, out).map_err(|e| CommandError::Io(e.to_string()))?;
    mtime_ms(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::errors::CommandError;

    fn tmp(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("inkferris-{name}.md"));
        std::fs::write(&p, bytes).unwrap();
        p
    }

    #[test]
    fn reads_lf_file() {
        let p = tmp("lf", b"# hi\nbody\n");
        let n = read_note(&p).unwrap();
        assert_eq!(n.text, "# hi\nbody\n");
        assert!(matches!(n.line_ending, LineEnding::Lf));
        assert!(!n.has_bom);
    }

    #[test]
    fn detects_crlf_and_bom() {
        let p = tmp("crlf", b"\xEF\xBB\xBF# hi\r\nbody\r\n");
        let n = read_note(&p).unwrap();
        assert_eq!(n.text, "# hi\nbody\n");
        assert!(matches!(n.line_ending, LineEnding::Crlf));
        assert!(n.has_bom);
    }

    #[test]
    fn rejects_non_utf8() {
        let p = tmp("latin1", &[b'c', b'a', b'f', 0xE9]);
        let err = read_note(&p).unwrap_err();
        assert!(matches!(err, CommandError::NotUtf8));
    }

    #[test]
    fn mtime_is_set() {
        let p = tmp("mtime", b"x");
        assert!(read_note(&p).unwrap().mtime_ms > 0);
    }

    #[test]
    fn line_ending_serializes_as_lf_or_crlf() {
        assert_eq!(serde_json::to_string(&LineEnding::Lf).unwrap(), "\"LF\"");
        assert_eq!(serde_json::to_string(&LineEnding::Crlf).unwrap(), "\"CRLF\"");
    }

    #[test]
    fn round_trip_preserves_crlf_and_bom() {
        let p = tmp("roundtrip", b"\xEF\xBB\xBFa\r\nb\r\n");
        let n = read_note(&p).unwrap();
        // User edited: new line added, editor text is LF-only.
        write_note(&p, "a\nb\nc\n", &n.line_ending, n.has_bom, n.mtime_ms).unwrap();
        let on_disk = std::fs::read(&p).unwrap();
        assert_eq!(on_disk, b"\xEF\xBB\xBFa\r\nb\r\nc\r\n");
    }

    #[test]
    fn stale_mtime_is_a_conflict_and_leaves_file() {
        let p = tmp("conflict", b"original\n");
        let n = read_note(&p).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        std::fs::write(&p, b"changed by another editor\n").unwrap();
        let err = write_note(&p, "mine\n", &n.line_ending, n.has_bom, n.mtime_ms).unwrap_err();
        assert!(matches!(err, CommandError::Conflict));
        assert_eq!(std::fs::read(&p).unwrap(), b"changed by another editor\n");
    }
}
