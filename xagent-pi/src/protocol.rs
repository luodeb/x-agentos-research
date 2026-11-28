use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const JSONRPC_VERSION: &str = "2.0";
pub const PROTOCOL_VERSION: u32 = 3;
pub const SESSION_CREATE: &str = "session.create";
pub const SESSION_SEAL: &str = "session.seal";
pub const SESSION_COMMIT: &str = "session.commit";
pub const SESSION_ROLLBACK: &str = "session.rollback";
pub const SESSION_ABORT: &str = "session.abort";
pub const SESSION_END: &str = "session.end";
pub const SESSION_REVOKE: &str = "session.revoke";
pub const SESSION_STATUS: &str = "session.status";
pub const SESSION_AUDIT: &str = "session.audit";
pub const SESSION_GRANT: &str = "session.grant";
pub const CALL_REVOKE: &str = "call.revoke";
pub const TOOL_CALL: &str = "tool.call";

#[derive(Debug, Serialize)]
pub struct Request {
    pub jsonrpc: &'static str,
    pub id: u64,
    pub method: String,
    pub params: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auth: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct Response {
    pub jsonrpc: String,
    pub id: u64,
    pub result: Option<Value>,
    pub error: Option<ResponseError>,
}

#[derive(Debug, Deserialize)]
pub struct ResponseError {
    pub code: i64,
    pub message: String,
    #[allow(dead_code)]
    pub data: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct CreateSessionParams<'a> {
    pub protocol_version: u32,
    pub workspace: &'a str,
    pub tools: &'a [String],
    pub network: bool,
    pub transaction: bool,
}

#[derive(Debug, Serialize)]
pub struct ToolCallParams<'a> {
    pub session_id: &'a str,
    pub tool_call_id: &'a str,
    pub name: &'a str,
    pub arguments: Value,
}

#[derive(Debug, Deserialize)]
pub struct ToolResult {
    pub text: String,
    #[serde(default)]
    pub details: Option<Value>,
    #[serde(default)]
    pub is_error: bool,
}

/// What an approver lets one tool call do. The Broker runs that call in a
/// task the kernel derives from the session task with exactly these grants,
/// so a grant can only narrow the session.
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
pub struct Grant {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub read: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub write: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spawn: Option<u32>,
}

pub fn session_params(session_id: &str) -> Value {
    serde_json::json!({ "session_id": session_id })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_request_never_implies_network_access() {
        let params = CreateSessionParams {
            protocol_version: PROTOCOL_VERSION,
            workspace: "/workspace",
            tools: &["read".to_string()],
            network: false,
            transaction: true,
        };
        let encoded = serde_json::to_value(params).expect("encode");
        assert_eq!(encoded["protocol_version"], PROTOCOL_VERSION);
        assert_eq!(encoded["network"], false);
        assert_eq!(encoded["transaction"], true);
    }
}
