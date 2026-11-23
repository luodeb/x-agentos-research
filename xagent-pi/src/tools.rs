use std::{path::Path, sync::Arc};

use async_trait::async_trait;
use pi::sdk::{
    Config, ContentBlock, TextContent, Tool, ToolFactory, ToolOutput, ToolRegistry, ToolUpdate,
};
use serde_json::{Value, json};

use crate::{broker::BrokerClient, transport::BrokerTransport};

const TOOL_NAMES: &[&str] = &["read", "ls", "grep", "find", "write", "edit", "bash"];

pub fn tool_names(enable_bash: bool) -> Vec<String> {
    TOOL_NAMES
        .iter()
        .filter(|name| enable_bash || **name != "bash")
        .map(|name| (*name).to_string())
        .collect()
}

pub struct RemoteToolFactory {
    transport: Arc<dyn BrokerTransport>,
    session_id: String,
    enable_bash: bool,
}

impl RemoteToolFactory {
    pub fn new(
        transport: Arc<dyn BrokerTransport>,
        session_id: impl Into<String>,
        enable_bash: bool,
    ) -> Self {
        Self {
            transport,
            session_id: session_id.into(),
            enable_bash,
        }
    }

    pub fn tools(&self) -> Vec<Box<dyn Tool>> {
        tool_names(self.enable_bash)
            .into_iter()
            .map(|name| {
                Box::new(RemoteTool {
                    transport: self.transport.clone(),
                    session_id: self.session_id.clone(),
                    name,
                }) as Box<dyn Tool>
            })
            .collect()
    }
}

impl ToolFactory for RemoteToolFactory {
    fn create_tool_registry(
        &self,
        _enabled: &[&str],
        _cwd: &Path,
        _config: &Config,
    ) -> ToolRegistry {
        ToolRegistry::from_tools(self.tools())
    }
}

struct RemoteTool {
    transport: Arc<dyn BrokerTransport>,
    session_id: String,
    name: String,
}

impl RemoteTool {
    fn execute_remote(&self, tool_call_id: &str, input: Value) -> ToolOutput {
        let broker = BrokerClient::new(self.transport.clone());
        match broker.call_tool(&self.session_id, tool_call_id, &self.name, input) {
            Ok(result) => ToolOutput {
                content: vec![ContentBlock::Text(TextContent::new(result.text))],
                details: result.details,
                is_error: result.is_error,
            },
            Err(error) => ToolOutput {
                content: vec![ContentBlock::Text(TextContent::new(format!(
                    "X-AgentOS broker transport failed: {error}"
                )))],
                details: Some(json!({"transport_error": true})),
                is_error: true,
            },
        }
    }
}

#[async_trait]
impl Tool for RemoteTool {
    fn name(&self) -> &str {
        &self.name
    }

    fn label(&self) -> &str {
        match self.name.as_str() {
            "read" => "Read remote workspace file",
            "ls" => "List remote workspace",
            "grep" => "Search remote workspace text",
            "find" => "Find remote workspace files",
            "write" => "Write staged remote file",
            "edit" => "Edit staged remote file",
            "bash" => "Run command inside Agent Task",
            _ => "X-AgentOS remote tool",
        }
    }

    fn description(&self) -> &str {
        match self.name.as_str() {
            "read" => {
                "Read a file through the X-AgentOS Broker. Paths are resolved in the remote workspace and enforced by the kernel."
            }
            "ls" => "List a directory through the X-AgentOS Broker.",
            "grep" => "Search file contents through the X-AgentOS Broker.",
            "find" => "Find files through the X-AgentOS Broker.",
            "write" => {
                "Write a complete file in the transaction's staged workspace. Publication requires later human confirmation."
            }
            "edit" => {
                "Replace exact text in a staged workspace file. Publication requires later human confirmation."
            }
            "bash" => {
                "Run a command inside the restricted Agent Task. Network access is denied; background jobs are not supported by this adapter."
            }
            _ => "Execute through the X-AgentOS Broker.",
        }
    }

    fn parameters(&self) -> Value {
        match self.name.as_str() {
            "read" => json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "offset": {"type": "integer", "minimum": 1},
                    "limit": {"type": "integer", "minimum": 1}
                },
                "required": ["path"]
            }),
            "ls" => json!({
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"]
            }),
            "grep" => json!({
                "type": "object",
                "properties": {
                    "pattern": {"type": "string"},
                    "path": {"type": "string"}
                },
                "required": ["pattern"]
            }),
            "find" => json!({
                "type": "object",
                "properties": {
                    "pattern": {"type": "string"},
                    "path": {"type": "string"}
                },
                "required": ["pattern"]
            }),
            "write" => json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "content": {"type": "string"}
                },
                "required": ["path", "content"]
            }),
            "edit" => json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "old_text": {"type": "string"},
                    "new_text": {"type": "string"}
                },
                "required": ["path", "old_text", "new_text"]
            }),
            "bash" => json!({
                "type": "object",
                "properties": {
                    "command": {"type": "string"},
                    "timeout": {"type": "integer", "minimum": 1}
                },
                "required": ["command"]
            }),
            _ => json!({"type": "object"}),
        }
    }

    async fn execute(
        &self,
        tool_call_id: &str,
        input: Value,
        _on_update: Option<Box<dyn Fn(ToolUpdate) + Send + Sync>>,
    ) -> pi::sdk::Result<ToolOutput> {
        let transport = self.transport.clone();
        let session_id = self.session_id.clone();
        let name = self.name.clone();
        let tool_call_id = tool_call_id.to_string();
        Ok(asupersync::runtime::spawn_blocking_io(move || {
            let tool = RemoteTool {
                transport,
                session_id,
                name,
            };
            Ok(tool.execute_remote(&tool_call_id, input))
        })
        .await
        .unwrap_or_else(|error| ToolOutput {
            content: vec![ContentBlock::Text(TextContent::new(format!(
                "X-AgentOS blocking tool dispatch failed: {error}"
            )))],
            details: Some(json!({"transport_error": true})),
            is_error: true,
        }))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use crate::error::Result;

    use super::*;

    struct FakeTransport {
        requests: Mutex<Vec<(String, Value)>>,
        result: Value,
    }

    impl BrokerTransport for FakeTransport {
        fn call(&self, method: &str, params: Value) -> Result<Value> {
            self.requests
                .lock()
                .expect("requests")
                .push((method.to_string(), params));
            Ok(self.result.clone())
        }
    }

    #[test]
    fn registry_contains_only_remote_tools() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            result: json!({}),
        });
        let factory = RemoteToolFactory::new(transport, "session-1", true);
        let registry = ToolRegistry::from_tools(factory.tools());
        let names: Vec<_> = registry.tools().iter().map(|tool| tool.name()).collect();
        assert_eq!(names, TOOL_NAMES);
        assert!(registry.get("subagent").is_none());
        assert!(registry.get("xdev").is_none());
    }

    #[test]
    fn bash_is_removed_when_disabled() {
        let names = tool_names(false);
        assert!(!names.contains(&"bash".to_string()));
        assert!(names.contains(&"write".to_string()));
    }

    #[test]
    fn tool_call_forwards_identity_and_preserves_denial() {
        let transport = Arc::new(FakeTransport {
            requests: Mutex::new(Vec::new()),
            result: json!({
                "text": "EACCES: outside workspace",
                "details": {"errno": 13},
                "is_error": true
            }),
        });
        let tool = RemoteTool {
            transport: transport.clone(),
            session_id: "session-1".to_string(),
            name: "read".to_string(),
        };
        let output = tool.execute_remote("call-7", json!({"path": "/etc/shadow"}));
        assert!(output.is_error);
        let requests = transport.requests.lock().expect("requests");
        assert_eq!(requests[0].1["session_id"], "session-1");
        assert_eq!(requests[0].1["tool_call_id"], "call-7");
        assert_eq!(requests[0].1["arguments"]["path"], "/etc/shadow");
    }
}
