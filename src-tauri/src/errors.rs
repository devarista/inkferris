use serde::Serialize;

#[derive(Debug, Serialize)]
pub enum CommandError {
    OutsideVault,
    NoVault,
    Io(String),
    NotUtf8,
    Conflict,
}
