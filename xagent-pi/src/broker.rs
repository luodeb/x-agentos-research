use std::sync::Arc;

use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::{
    error::{Error, Result},
    protocol::{
        CreateSessionParams, PROTOCOL_VERSION, SESSION_ABORT, SESSION_COMMIT, SESSION_CREATE,
        SESSION_END, SESSION_ROLLBACK, SESSION_SEAL, TOOL_CALL, ToolCallParams, ToolResult,
        session_params,
    },
    transport::BrokerTransport,
};

#[derive(Clone, Debug, Deserialize)]
pub struct SessionInfo {
    pub session_id: String,
    pub task_id: u64,
    pub transaction_id: u64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct TransactionPreview {
    pub state: String,
    pub manifest: String,
    pub manifest_sha256: String,
    pub change_count: u32,
}

#[derive(Clone)]
pub struct BrokerClient {
    transport: Arc<dyn BrokerTransport>,
}

impl BrokerClient {
    pub fn new(transport: Arc<dyn BrokerTransport>) -> Self {
        Self { transport }
    }

    pub fn transport(&self) -> Arc<dyn BrokerTransport> {
        self.transport.clone()
    }

    pub fn create_session(&self, workspace: &str, tools: &[String]) -> Result<SessionInfo> {
        let result = self.transport.call(
            SESSION_CREATE,
            serde_json::to_value(CreateSessionParams {
                protocol_version: PROTOCOL_VERSION,
                workspace,
                tools,
                network: false,
                transaction: true,
            })?,
        )?;
        decode(result)
    }

    pub fn call_tool(
        &self,
        session_id: &str,
        tool_call_id: &str,
        name: &str,
        arguments: Value,
    ) -> Result<ToolResult> {
        let result = self.transport.call(
            TOOL_CALL,
            serde_json::to_value(ToolCallParams {
                session_id,
                tool_call_id,
                name,
                arguments,
            })?,
        )?;
        decode(result)
    }

    pub fn seal(&self, session_id: &str) -> Result<TransactionPreview> {
        decode(
            self.transport
                .call(SESSION_SEAL, session_params(session_id))?,
        )
    }

    pub fn commit(&self, session_id: &str, manifest_sha256: &str) -> Result<()> {
        self.empty(
            SESSION_COMMIT,
            json!({
                "session_id": session_id,
                "manifest_sha256": manifest_sha256,
            }),
        )
    }

    pub fn rollback(&self, session_id: &str) -> Result<()> {
        self.empty(SESSION_ROLLBACK, session_params(session_id))
    }

    pub fn abort(&self, session_id: &str) -> Result<()> {
        self.empty(SESSION_ABORT, session_params(session_id))
    }

    pub fn end(&self, session_id: &str) -> Result<()> {
        self.empty(SESSION_END, session_params(session_id))
    }

    fn empty(&self, method: &str, params: Value) -> Result<()> {
        let result = self.transport.call(method, params)?;
        let value = result.get("ok").and_then(Value::as_bool);
        if value == Some(true) {
            Ok(())
        } else {
            Err(Error::protocol(format!(
                "{method} result must contain ok=true"
            )))
        }
    }
}

fn decode<T: DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(Error::from)
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    struct FakeTransport {
        requests: Mutex<Vec<(String, Value)>>,
        response: Value,
    }

    impl BrokerTransport for FakeTransport {
        fn call(&self, method: &str, params: Value) -> Result<Value> {
            self.requests
                .lock()
                .expect("requests")
                .push((method.to_string(), params));
            Ok(self.response.clone())
        }
    }

    #[test]
    fn commit_replays_the_sealed_digest() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"ok": true}),
        });
        let broker = BrokerClient::new(transport.clone());
        broker.commit("session-1", "abc123").expect("commit");
        let requests = transport.requests.lock().expect("requests");
        assert_eq!(requests[0].0, SESSION_COMMIT);
        assert_eq!(requests[0].1["manifest_sha256"], "abc123");
    }

    #[test]
    fn malformed_success_is_not_accepted() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"state": "committed"}),
        });
        let broker = BrokerClient::new(transport);
        assert!(broker.end("session-1").is_err());
    }
}
