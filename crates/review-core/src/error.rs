use std::path::PathBuf;

#[derive(Debug, thiserror::Error)]
pub enum ReviewError {
    #[error("git failed: {0}")]
    Git(String),
    #[error("io failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("path is not valid UTF-8: {0}")]
    InvalidPath(PathBuf),
    #[error("template failed: {0}")]
    Template(String),
}

pub type Result<T> = std::result::Result<T, ReviewError>;
