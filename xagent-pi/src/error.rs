use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("broker I/O failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("broker JSON codec failed: {0}")]
    Json(#[from] serde_json::Error),
    #[error("broker protocol error: {0}")]
    Protocol(String),
    #[error("broker returned {code}: {message}")]
    Remote { code: i64, message: String },
    #[error("Pi session failed: {0}")]
    Pi(#[from] pi::sdk::Error),
    #[error("{0}")]
    Message(String),
}

impl Error {
    pub fn protocol(message: impl Into<String>) -> Self {
        Self::Protocol(message.into())
    }

    pub fn message(message: impl Into<String>) -> Self {
        Self::Message(message.into())
    }
}

pub type Result<T> = std::result::Result<T, Error>;
