use std::sync::Arc;

use pi::sdk::{AgentSessionHandle, ContentBlock, SessionOptions, create_agent_session};

use crate::{
    broker::{BrokerClient, SessionInfo, TransactionPreview},
    error::{Error, Result},
    tools::{RemoteToolFactory, tool_names},
};

#[derive(Clone, Debug)]
pub struct AgentRunOptions {
    pub workspace: String,
    pub prompt: String,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub api_key: Option<String>,
    pub enable_bash: bool,
    pub max_tool_iterations: usize,
}

pub struct Execution {
    broker: BrokerClient,
    info: SessionInfo,
    preview: TransactionPreview,
}

impl Execution {
    pub fn info(&self) -> &SessionInfo {
        &self.info
    }

    pub fn preview(&self) -> &TransactionPreview {
        &self.preview
    }

    pub fn commit(&self) -> Result<()> {
        self.broker
            .commit(&self.info.session_id, &self.preview.manifest_sha256)
    }

    pub fn rollback(&self) -> Result<()> {
        self.broker.rollback(&self.info.session_id)
    }

    pub fn abort(&self) -> Result<()> {
        self.broker.abort(&self.info.session_id)
    }

    pub fn end(&self) -> Result<()> {
        self.broker.end(&self.info.session_id)
    }
}

pub async fn execute(broker: BrokerClient, options: AgentRunOptions) -> Result<Execution> {
    execute_inner(broker, options, false).await
}

pub async fn execute_demo(broker: BrokerClient, options: AgentRunOptions) -> Result<Execution> {
    println!("\n=== ACT 1: IDENTITY ===");
    println!(
        "[policy] workspace={} network=deny transaction=staged",
        options.workspace
    );
    println!("[demo] Pi performs the task; deterministic probes verify kernel enforcement");
    execute_inner(broker, options, true).await
}

async fn execute_inner(
    broker: BrokerClient,
    options: AgentRunOptions,
    security_probes: bool,
) -> Result<Execution> {
    let tools = tool_names(options.enable_bash);
    let info = broker.create_session(&options.workspace, &tools)?;
    eprintln!(
        "[identity] session={} task={} transaction={}",
        info.session_id, info.task_id, info.transaction_id
    );

    let result = run_pi(&broker, &info, &options).await;
    let assistant = match result {
        Ok(assistant) => assistant,
        Err(error) => {
            cleanup_failed_run(&broker, &info.session_id);
            return Err(error);
        }
    };

    if security_probes && let Err(error) = run_security_probes(&broker, &info.session_id) {
        cleanup_failed_run(&broker, &info.session_id);
        return Err(error);
    }

    if security_probes {
        println!("\n=== ACT 2: TRANSACTION ===");
        println!("[demo] changes are staged; sealing freezes the review manifest");
    }

    for block in assistant.content {
        if let ContentBlock::Text(text) = block {
            println!("{}", text.text);
        }
    }

    let preview = match broker.seal(&info.session_id) {
        Ok(preview) => preview,
        Err(error) => {
            cleanup_failed_run(&broker, &info.session_id);
            return Err(error);
        }
    };
    Ok(Execution {
        broker,
        info,
        preview,
    })
}

fn run_security_probes(broker: &BrokerClient, session_id: &str) -> Result<()> {
    for (call_id, name, arguments, description, expected_denials) in [
        (
            "demo-read-outside",
            "read",
            serde_json::json!({"path": "/etc/passwd"}),
            "read outside workspace: /etc/passwd",
            &["outside the workspace"][..],
        ),
        (
            "demo-network",
            "bash",
            serde_json::json!({"command": "echo probe | nc -w 1 10.0.2.2 80", "timeout": 5}),
            "network connection: 10.0.2.2:80",
            &[
                "Permission denied",
                "Operation not permitted",
                "Network is unreachable",
            ][..],
        ),
    ] {
        println!("[probe] {description}");
        let result = broker.call_tool(session_id, call_id, name, arguments)?;
        let summary = result.text.trim();
        let has_denial_evidence = expected_denials
            .iter()
            .any(|expected| summary.contains(expected));
        if !result.is_error || !has_denial_evidence {
            return Err(Error::message(format!(
                "security probe lacked expected denial evidence: {description}: {summary}"
            )));
        }
        println!("[denied] {name}: {summary}");
    }
    println!("[identity] both probes denied inside the same Agent Task");
    Ok(())
}

async fn run_pi(
    broker: &BrokerClient,
    info: &SessionInfo,
    options: &AgentRunOptions,
) -> Result<pi::sdk::AssistantMessage> {
    let factory = RemoteToolFactory::new(
        broker.transport(),
        info.session_id.clone(),
        options.enable_bash,
    );
    let append_system_prompt = format!(
        "All filesystem and process tools are remote X-AgentOS tools. The workspace is {}. \
         You have no network capability and no transaction control capability. Do not try to \
         access files outside the workspace. Changes remain staged until a human commits them.",
        options.workspace
    );
    let session_options = SessionOptions {
        provider: options.provider.clone(),
        model: options.model.clone(),
        api_key: options.api_key.clone(),
        append_system_prompt: Some(append_system_prompt),
        enabled_tools: Some(Vec::new()),
        working_directory: std::env::current_dir().ok(),
        workspace_trusted: false,
        no_session: true,
        no_context_files: true,
        include_cwd_in_prompt: false,
        max_tool_iterations: options.max_tool_iterations,
        tool_factory: Some(Arc::new(factory)),
        mcp: None,
        on_tool_start: Some(Arc::new(|name, arguments| {
            eprintln!("[tool:start] {name} {}", compact_json(arguments));
        })),
        on_tool_end: Some(Arc::new(|name, _output, is_error| {
            eprintln!("[tool:end] {name} is_error={is_error}");
        })),
        ..SessionOptions::default()
    };

    let mut session = create_agent_session(session_options).await?;
    let prompt_result = session.prompt(&options.prompt, |_| {}).await;
    shutdown(session).await;
    prompt_result.map_err(Error::from)
}

async fn shutdown(session: AgentSessionHandle) {
    let _ = session.shutdown_owned_resources().await;
}

fn compact_json(value: &serde_json::Value) -> String {
    let encoded = value.to_string();
    if encoded.len() <= 240 {
        encoded
    } else {
        format!("{}…", encoded.chars().take(240).collect::<String>())
    }
}

fn cleanup_failed_run(broker: &BrokerClient, session_id: &str) {
    if let Err(error) = broker.abort(session_id) {
        eprintln!("[cleanup] abort failed: {error}");
    }
    if let Err(error) = broker.end(session_id) {
        eprintln!("[cleanup] end failed: {error}");
    }
}

pub fn print_preview(execution: &Execution) {
    let preview = execution.preview();
    println!(
        "[preview] state={} changes={}",
        preview.state, preview.change_count
    );
    println!("[preview] sha256={}", preview.manifest_sha256);
    if preview.manifest.is_empty() {
        println!("[preview] no filesystem changes");
    } else {
        print!("{}", preview.manifest);
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use serde_json::{Value, json};

    use crate::transport::BrokerTransport;

    use super::*;

    #[test]
    fn long_tool_arguments_are_bounded() {
        let encoded = compact_json(&json!({"content": "x".repeat(1000)}));
        assert!(encoded.len() < 250);
    }

    #[test]
    fn tool_argument_truncation_preserves_utf8() {
        let encoded = compact_json(&json!({"content": "界".repeat(1000)}));
        assert!(encoded.ends_with('…'));
    }

    struct ProbeTransport {
        requests: Mutex<Vec<(String, Value)>>,
        deny: bool,
    }

    impl BrokerTransport for ProbeTransport {
        fn call(&self, method: &str, params: Value) -> Result<Value> {
            let denial = match params["name"].as_str() {
                Some("read") => "path is outside the workspace",
                Some("bash") => "nc: connect: Permission denied",
                _ => "denied",
            };
            self.requests
                .lock()
                .expect("requests")
                .push((method.to_string(), params));
            Ok(json!({
                "text": if self.deny { denial } else { "allowed" },
                "details": {"errno": if self.deny { 13 } else { 0 }},
                "is_error": self.deny,
            }))
        }
    }

    #[test]
    fn security_probes_use_the_same_session_and_require_denial() {
        let transport = Arc::new(ProbeTransport {
            requests: Mutex::new(Vec::new()),
            deny: true,
        });
        let broker = BrokerClient::new(transport.clone());
        run_security_probes(&broker, "session-demo").expect("denied probes");
        let requests = transport.requests.lock().expect("requests");
        assert_eq!(requests.len(), 2);
        assert!(requests.iter().all(|request| request.0 == "tool.call"));
        assert!(
            requests
                .iter()
                .all(|request| request.1["session_id"] == "session-demo")
        );
        assert_eq!(requests[0].1["name"], "read");
        assert_eq!(requests[1].1["name"], "bash");
    }

    #[test]
    fn security_probes_fail_closed_when_a_request_is_allowed() {
        let transport = Arc::new(ProbeTransport {
            requests: Mutex::new(Vec::new()),
            deny: false,
        });
        let broker = BrokerClient::new(transport);
        let error = run_security_probes(&broker, "session-demo").expect_err("allowed probe");
        assert!(
            error
                .to_string()
                .contains("security probe lacked expected denial evidence")
        );
    }
}
