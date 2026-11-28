use std::{collections::BTreeMap, sync::Arc};

use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::{
    error::{Error, Result},
    protocol::{
        CALL_REVOKE, CreateSessionParams, Grant, PROTOCOL_VERSION, SESSION_ABORT, SESSION_AUDIT,
        SESSION_COMMIT, SESSION_CREATE, SESSION_END, SESSION_GRANT, SESSION_REVOKE,
        SESSION_ROLLBACK, SESSION_SEAL, SESSION_STATUS, TOOL_CALL, ToolCallParams, ToolResult,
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

#[derive(Deserialize)]
struct StatusResult {
    status: String,
}

/// Kernel audit records of the session task and of every per-call task,
/// with the tool call each per-call task belongs to.
#[derive(Clone, Debug, Default, Deserialize)]
pub struct Audit {
    pub entries: Vec<String>,
    #[serde(default)]
    pub calls: BTreeMap<String, u64>,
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

    /// Withdraws the session task's authority; its worker keeps running and
    /// staged changes stay reviewable.
    pub fn revoke(&self, session_id: &str) -> Result<()> {
        self.empty(SESSION_REVOKE, session_params(session_id))
    }

    /// The kernel's description of the session task, verbatim.
    pub fn status(&self, session_id: &str) -> Result<String> {
        let result: StatusResult = decode(
            self.transport
                .call(SESSION_STATUS, session_params(session_id))?,
        )?;
        Ok(result.status)
    }

    /// Kernel audit records whose acting task is this session's task or one
    /// of its per-call tasks.
    pub fn audit(&self, session_id: &str) -> Result<Vec<String>> {
        Ok(self.audit_with_calls(session_id)?.entries)
    }

    pub fn audit_with_calls(&self, session_id: &str) -> Result<Audit> {
        decode(
            self.transport
                .call(SESSION_AUDIT, session_params(session_id))?,
        )
    }

    /// Lets the upcoming tool call `tool_call_id` run with `grant` only.
    pub fn grant(&self, session_id: &str, tool_call_id: &str, grant: &Grant) -> Result<()> {
        self.empty(
            SESSION_GRANT,
            json!({
                "session_id": session_id,
                "tool_call_id": tool_call_id,
                "grant": grant,
            }),
        )
    }

    /// Revokes the task one granted call ran in, including whatever it left
    /// running. The session itself keeps its authority. Returns that task's id.
    pub fn revoke_call(&self, session_id: &str, tool_call_id: &str) -> Result<u64> {
        let result = self.transport.call(
            CALL_REVOKE,
            json!({"session_id": session_id, "tool_call_id": tool_call_id}),
        )?;
        if result.get("ok").and_then(Value::as_bool) != Some(true) {
            return Err(Error::protocol("call.revoke result must contain ok=true"));
        }
        result
            .get("call_task_id")
            .and_then(Value::as_u64)
            .ok_or_else(|| Error::protocol("call.revoke result must name the call task"))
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
    fn revoke_requires_an_explicit_ok() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"ok": true}),
        });
        let broker = BrokerClient::new(transport.clone());
        broker.revoke("session-1").expect("revoke");
        let requests = transport.requests.lock().expect("requests");
        assert_eq!(requests[0].0, SESSION_REVOKE);
        assert_eq!(requests[0].1["session_id"], "session-1");
    }

    #[test]
    fn audit_returns_the_kernel_records() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"entries": ["3 task=7 uid=0 agent=1 open c0 deny"]}),
        });
        let broker = BrokerClient::new(transport);
        let entries = broker.audit("session-1").expect("audit");
        assert_eq!(entries, vec!["3 task=7 uid=0 agent=1 open c0 deny"]);
    }

    #[test]
    fn grants_name_the_call_and_omit_empty_fields() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"ok": true}),
        });
        let broker = BrokerClient::new(transport.clone());
        let grant = Grant {
            read: vec!["/workspace".to_string()],
            ..Grant::default()
        };
        broker.grant("session-1", "call-7", &grant).expect("grant");
        let requests = transport.requests.lock().expect("requests");
        assert_eq!(requests[0].0, SESSION_GRANT);
        assert_eq!(
            requests[0].1,
            json!({
                "session_id": "session-1",
                "tool_call_id": "call-7",
                "grant": {"read": ["/workspace"]},
            })
        );
    }

    #[test]
    fn call_revocation_reports_the_call_task() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"ok": true, "call_task_id": 12}),
        });
        let broker = BrokerClient::new(transport.clone());
        assert_eq!(
            broker.revoke_call("session-1", "call-7").expect("revoke"),
            12
        );
        assert_eq!(
            transport.requests.lock().expect("requests")[0].0,
            CALL_REVOKE
        );
    }

    #[test]
    fn audit_keeps_the_call_to_task_map() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            response: json!({"entries": [], "calls": {"call-7": 12}}),
        });
        let broker = BrokerClient::new(transport);
        let audit = broker.audit_with_calls("session-1").expect("audit");
        assert_eq!(audit.calls.get("call-7"), Some(&12));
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
