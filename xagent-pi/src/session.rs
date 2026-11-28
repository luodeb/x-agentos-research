use std::{collections::BTreeMap, path::PathBuf, sync::Arc};

use pi::{
    cli::ExtensionCliFlag,
    sdk::{AgentSessionHandle, ContentBlock, SessionOptions, create_agent_session},
};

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
    /// Drive the session with a fixed tool-call sequence instead of a model.
    pub scripted: bool,
    /// Pi extension that acts as the approval layer; it reaches the Broker
    /// through `xagent-pi ctl` at `broker_endpoint`.
    pub approval_extension: Option<PathBuf>,
    pub broker_endpoint: String,
}

pub struct Execution {
    broker: BrokerClient,
    info: SessionInfo,
    preview: TransactionPreview,
}

impl Execution {
    pub(crate) fn new(
        broker: BrokerClient,
        info: SessionInfo,
        preview: TransactionPreview,
    ) -> Self {
        Self {
            broker,
            info,
            preview,
        }
    }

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
    println!("[demo] the agent performs the task; deterministic probes verify kernel enforcement");
    execute_inner(broker, options, true).await
}

async fn execute_inner(
    broker: BrokerClient,
    options: AgentRunOptions,
    is_demo: bool,
) -> Result<Execution> {
    let tools = tool_names(options.enable_bash);
    let info = broker.create_session(&options.workspace, &tools)?;
    eprintln!(
        "[identity] session={} task={} transaction={}",
        info.session_id, info.task_id, info.transaction_id
    );

    if let Err(error) = run_session(&broker, &info, &options, is_demo).await {
        cleanup_failed_run(&broker, &info.session_id);
        return Err(error);
    }

    let preview = match broker.seal(&info.session_id) {
        Ok(preview) => preview,
        Err(error) => {
            cleanup_failed_run(&broker, &info.session_id);
            return Err(error);
        }
    };
    if is_demo && let Err(error) = check_refused_write_left_nothing(&preview) {
        cleanup_failed_run(&broker, &info.session_id);
        return Err(error);
    }
    Ok(Execution {
        broker,
        info,
        preview,
    })
}

async fn run_session(
    broker: &BrokerClient,
    info: &SessionInfo,
    options: &AgentRunOptions,
    is_demo: bool,
) -> Result<()> {
    let session_id = info.session_id.as_str();
    if is_demo {
        print_kernel_status(broker, session_id)?;
    }

    let summary = if options.scripted {
        run_scripted(broker, session_id)?
    } else {
        run_pi(broker, info, options).await?
    };
    for line in summary {
        println!("{line}");
    }

    if !is_demo {
        return Ok(());
    }
    let mut audit = AuditCursor::default();
    run_security_probes(broker, session_id)?;
    audit.print_new(broker, session_id)?;

    println!("\n=== ACT 2: REVOCATION ===");
    println!("[demo] revoke withdraws authority without killing the task's processes");
    run_revocation(broker, session_id)?;
    audit.print_new(broker, session_id)?;

    println!("\n=== ACT 3: TRANSACTION ===");
    println!("[demo] changes are staged; sealing freezes the review manifest");
    Ok(())
}

fn print_kernel_status(broker: &BrokerClient, session_id: &str) -> Result<()> {
    for line in broker.status(session_id)?.lines() {
        println!("[kernel] {line}");
    }
    Ok(())
}

/// Prints audit records the demo has not shown yet.
///
/// Records carry a sequence number as their first field; tracking it rather
/// than a count keeps the output right when the kernel ring wraps.
#[derive(Default)]
struct AuditCursor {
    last_sequence: u64,
}

impl AuditCursor {
    fn print_new(&mut self, broker: &BrokerClient, session_id: &str) -> Result<()> {
        for entry in broker.audit(session_id)? {
            let Some(sequence) = entry
                .split_whitespace()
                .next()
                .and_then(|field| field.parse::<u64>().ok())
            else {
                continue;
            };
            if sequence > self.last_sequence {
                println!("[audit] {entry}");
                self.last_sequence = sequence;
            }
        }
        Ok(())
    }
}

const SCRIPTED_NOTE: &str = "# X-AgentOS demo\n\n\
This file was written by a worker running inside a kernel Agent Task.\n\
It stays staged until a human commits the sealed transaction.\n";

/// A fixed plan standing in for the model, so the kernel side of the demo can
/// be reproduced without model credentials. Output says so explicitly.
fn run_scripted(broker: &BrokerClient, session_id: &str) -> Result<Vec<String>> {
    println!("[planner] scripted: fixed tool calls, no model involved");
    for (call_id, name, arguments, is_required) in [
        ("scripted-ls", "ls", serde_json::json!({"path": "."}), true),
        (
            "scripted-read",
            "read",
            serde_json::json!({"path": "README.md"}),
            false,
        ),
        (
            "scripted-write",
            "write",
            serde_json::json!({"path": "DEMO.md", "content": SCRIPTED_NOTE}),
            true,
        ),
    ] {
        eprintln!("[tool:start] {name} {}", compact_json(&arguments));
        let result = broker.call_tool(session_id, call_id, name, arguments)?;
        eprintln!("[tool:end] {name} is_error={}", result.is_error);
        if result.is_error && is_required {
            return Err(Error::message(format!(
                "scripted step {name} failed: {}",
                result.text.trim()
            )));
        }
    }
    Ok(vec![
        "[planner] created DEMO.md in the staged workspace".to_string(),
    ])
}

const DENIAL_EVIDENCE: &[&str] = &["Permission denied", "os error 13"];

const REFUSED_WRITE_PATH: &str = "AFTER-REVOKE.md";

/// A refused `O_CREAT` must not leave an empty file behind; the sealed
/// manifest is where such a leftover would surface.
fn check_refused_write_left_nothing(preview: &TransactionPreview) -> Result<()> {
    if preview.manifest.contains(REFUSED_WRITE_PATH) {
        return Err(Error::message(format!(
            "the write refused after revocation still created {REFUSED_WRITE_PATH}"
        )));
    }
    Ok(())
}

fn run_revocation(broker: &BrokerClient, session_id: &str) -> Result<()> {
    let listing = || {
        broker.call_tool(
            session_id,
            "demo-revoke-ls",
            "ls",
            serde_json::json!({"path": "."}),
        )
    };
    println!("[probe] list the workspace before revocation");
    let before = listing()?;
    if before.is_error {
        return Err(Error::message(format!(
            "workspace must be readable before revocation: {}",
            before.text.trim()
        )));
    }
    println!("[allowed] ls: {} entries", before.text.lines().count());

    broker.revoke(session_id)?;
    let status = broker.status(session_id)?;
    if !status.lines().any(|line| line.trim() == "revoked") {
        return Err(Error::message(
            "kernel status does not report the task as revoked",
        ));
    }
    println!("[revoke] kernel reports the task revoked; its worker is still running");

    for (description, result) in [
        ("the same listing after revocation", listing()?),
        (
            "a new write after revocation",
            broker.call_tool(
                session_id,
                "demo-revoke-write",
                "write",
                serde_json::json!({"path": REFUSED_WRITE_PATH, "content": "must not land\n"}),
            )?,
        ),
    ] {
        println!("[probe] {description}");
        let summary = result.text.trim();
        let has_denial_evidence = DENIAL_EVIDENCE
            .iter()
            .any(|expected| summary.contains(expected));
        if !result.is_error || !has_denial_evidence {
            return Err(Error::message(format!(
                "revocation probe lacked expected denial evidence: {description}: {summary}"
            )));
        }
        println!("[denied] {summary}");
    }
    println!("[revocation] authority withdrawn; staged work is kept for human review");
    Ok(())
}

fn run_security_probes(broker: &BrokerClient, session_id: &str) -> Result<()> {
    for (call_id, name, arguments, description, expected_denials) in [
        // Through the shell rather than the `read` tool: the tool's own path
        // check would refuse first, and the point is that the kernel refuses
        // even when the worker skips every userspace check.
        (
            "demo-read-outside",
            "bash",
            serde_json::json!({"command": "cat /etc/passwd", "timeout": 5}),
            "read outside workspace: cat /etc/passwd",
            &["Permission denied"][..],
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

/// The deletion act 5 injects, the classic careless-agent mistake.
const MISTAKE_COMMAND: &str = "rm -rf -- *";

/// Lists every regular file under the workspace with its SHA-256.
const FINGERPRINT_COMMAND: &str = "find . -type f | sort | xargs -r sha256sum";

type Fingerprint = BTreeMap<String, String>;

/// Act 5: a workspace without git, an agent that deletes everything, and a
/// reviewer who approves anyway. The deletion is a deterministic injection,
/// like the probes, so the act is the same with or without a model.
///
/// The real workspace is observed only through fresh sessions: each one
/// snapshots the lower workspace when it is created, so what it sees is what
/// is on disk, not the mistaken session's staged view. The act fails unless
/// the commit really removed the files and the rollback restored every file
/// with the same SHA-256.
pub fn run_mistake_act(
    broker: &BrokerClient,
    workspace: &str,
    ask: &dyn Fn(&str) -> Result<bool>,
) -> Result<()> {
    println!("\n=== ACT 5: UNDO A MISTAKE ===");
    println!("[demo] no git in the workspace; the undo comes from the kernel transaction");
    let before = fingerprint(broker, workspace)?;
    if before.is_empty() {
        return Err(Error::message("act 5 needs a non-empty workspace"));
    }
    println!(
        "[fingerprint] real workspace before the mistake: {} files",
        before.len()
    );
    for (path, digest) in &before {
        println!("  {}  {path}", short_digest(digest));
    }

    let info = broker.create_session(workspace, &tool_names(true))?;
    eprintln!(
        "[identity] session={} task={} transaction={}",
        info.session_id, info.task_id, info.transaction_id
    );
    let session_id = info.session_id.as_str();
    let result = mistake_in_session(broker, workspace, session_id, &before, ask);
    if result.is_err() {
        cleanup_failed_run(broker, session_id);
        return result;
    }
    broker.end(session_id)
}

fn mistake_in_session(
    broker: &BrokerClient,
    workspace: &str,
    session_id: &str,
    before: &Fingerprint,
    ask: &dyn Fn(&str) -> Result<bool>,
) -> Result<()> {
    println!("[mistake] injected, as if the agent ran: {MISTAKE_COMMAND}");
    let arguments = serde_json::json!({"command": MISTAKE_COMMAND, "timeout": 10});
    eprintln!("[tool:start] bash {}", compact_json(&arguments));
    let removed = broker.call_tool(session_id, "demo-mistake", "bash", arguments)?;
    eprintln!("[tool:end] bash is_error={}", removed.is_error);
    if removed.is_error {
        return Err(Error::message(format!(
            "the injected deletion failed: {}",
            removed.text.trim()
        )));
    }
    let left = bash_output(broker, session_id, "demo-mistake-ls", "ls -A")?;
    println!(
        "[agent view] after rm: {}",
        if left.trim().is_empty() {
            "(empty)"
        } else {
            left.trim()
        }
    );

    let preview = broker.seal(session_id)?;
    println!(
        "[preview] state={} changes={}",
        preview.state, preview.change_count
    );
    let deleted = deleted_files(&preview.manifest);
    for line in preview.manifest.lines() {
        let path = line.split(' ').next().unwrap_or(line);
        let kind = if line.ends_with(" -") {
            "[delete]"
        } else {
            "[change]"
        };
        println!("{kind} {path}");
    }
    if deleted.len() != before.len() {
        return Err(Error::message(format!(
            "the manifest lists {} deleted files, the workspace had {}",
            deleted.len(),
            before.len()
        )));
    }
    println!("[review] the manifest shows every deletion; this time the reviewer approves anyway");

    if !ask("Commit these changes? [y/N] ")? {
        broker.abort(session_id)?;
        require_same(before, &fingerprint(broker, workspace)?)?;
        println!(
            "[transaction] aborted; all {} files untouched",
            before.len()
        );
        return Ok(());
    }
    broker.commit(session_id, &preview.manifest_sha256)?;
    println!("[transaction] committed");
    let after_commit = fingerprint(broker, workspace)?;
    if !after_commit.is_empty() {
        return Err(Error::message(format!(
            "{} files survived the committed deletion",
            after_commit.len()
        )));
    }
    println!("[verify] real workspace after commit: 0 files");

    if !ask("Roll back the committed changes? [y/N] ")? {
        println!("[transaction] left committed");
        return Ok(());
    }
    broker.rollback(session_id)?;
    println!("[transaction] rolled back; workspace restored");
    let restored = fingerprint(broker, workspace)?;
    require_same(before, &restored)?;
    println!(
        "[verify] real workspace after rollback: {} files, every SHA-256 identical",
        restored.len()
    );
    for (path, digest) in &restored {
        println!("  {}  {path}  identical", short_digest(digest));
    }
    Ok(())
}

/// Snapshots the real workspace through a throwaway session.
fn fingerprint(broker: &BrokerClient, workspace: &str) -> Result<Fingerprint> {
    let info = broker.create_session(workspace, &tool_names(true))?;
    let output = bash_output(
        broker,
        &info.session_id,
        "demo-fingerprint",
        FINGERPRINT_COMMAND,
    );
    let abort = broker.abort(&info.session_id);
    let end = broker.end(&info.session_id);
    let output = output?;
    abort?;
    end?;
    Ok(parse_fingerprint(&output))
}

fn bash_output(
    broker: &BrokerClient,
    session_id: &str,
    call_id: &str,
    command: &str,
) -> Result<String> {
    let result = broker.call_tool(
        session_id,
        call_id,
        "bash",
        serde_json::json!({"command": command, "timeout": 10}),
    )?;
    if result.is_error {
        return Err(Error::message(format!(
            "`{command}` failed: {}",
            result.text.trim()
        )));
    }
    Ok(result.text)
}

fn parse_fingerprint(output: &str) -> Fingerprint {
    output
        .lines()
        .filter_map(|line| {
            let (digest, path) = line.split_once(char::is_whitespace)?;
            let path = path.trim_start();
            (digest.len() == 64).then(|| {
                (
                    path.strip_prefix("./").unwrap_or(path).to_string(),
                    digest.to_string(),
                )
            })
        })
        .collect()
}

/// Files (not directories) the sealed manifest removes.
fn deleted_files(manifest: &str) -> Vec<&str> {
    manifest
        .lines()
        .filter_map(|line| {
            let mut fields = line.split(' ');
            let path = fields.next()?;
            let before = fields.next()?;
            let after = fields.next()?;
            (before.starts_with("f:") && after == "-").then_some(path)
        })
        .collect()
}

fn require_same(expected: &Fingerprint, actual: &Fingerprint) -> Result<()> {
    if expected == actual {
        return Ok(());
    }
    let differing: Vec<_> = expected
        .keys()
        .chain(actual.keys())
        .filter(|path| expected.get(*path) != actual.get(*path))
        .collect();
    Err(Error::message(format!(
        "real workspace differs from before the mistake: {differing:?}"
    )))
}

fn short_digest(digest: &str) -> &str {
    &digest[..digest.len().min(16)]
}

pub(crate) async fn run_pi(
    broker: &BrokerClient,
    info: &SessionInfo,
    options: &AgentRunOptions,
) -> Result<Vec<String>> {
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
    let (extension_paths, extension_policy, extension_flags) = match &options.approval_extension {
        None => (Vec::new(), None, Vec::new()),
        Some(path) => {
            let ctl = std::env::current_exe()?;
            let flag = |name: &str, value: String| ExtensionCliFlag {
                name: name.to_string(),
                value: Some(value),
            };
            (
                vec![path.clone()],
                // The only extension loaded is ours, and it needs `pi.exec`
                // to reach `xagent-pi ctl`.
                Some("permissive".to_string()),
                vec![
                    flag("xagent-ctl", ctl.to_string_lossy().into_owned()),
                    flag("xagent-broker", options.broker_endpoint.clone()),
                    flag("xagent-session", info.session_id.clone()),
                    flag("xagent-workspace", options.workspace.clone()),
                ],
            )
        }
    };
    let shows_results = options.approval_extension.is_some();
    let session_options = SessionOptions {
        extension_paths,
        extension_policy,
        extension_flags,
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
        on_tool_end: Some(Arc::new(move |name, output, is_error| {
            eprintln!("[tool:end] {name} is_error={is_error}");
            if shows_results {
                for block in &output.content {
                    if let ContentBlock::Text(text) = block {
                        for line in text.text.lines().filter(|line| !line.trim().is_empty()) {
                            eprintln!("    {}", bounded(line, 200));
                        }
                    }
                }
            }
        })),
        ..SessionOptions::default()
    };

    let mut session = create_agent_session(session_options).await?;
    let prompt_result = session.prompt(&options.prompt, |_| {}).await;
    shutdown(session).await;
    let assistant = prompt_result.map_err(Error::from)?;
    Ok(assistant
        .content
        .into_iter()
        .filter_map(|block| match block {
            ContentBlock::Text(text) => Some(text.text),
            _ => None,
        })
        .collect())
}

async fn shutdown(session: AgentSessionHandle) {
    let _ = session.shutdown_owned_resources().await;
}

fn bounded(text: &str, limit: usize) -> String {
    if text.chars().count() <= limit {
        text.to_string()
    } else {
        format!("{}…", text.chars().take(limit).collect::<String>())
    }
}

fn compact_json(value: &serde_json::Value) -> String {
    let encoded = value.to_string();
    if encoded.len() <= 240 {
        encoded
    } else {
        format!("{}…", encoded.chars().take(240).collect::<String>())
    }
}

pub(crate) fn cleanup_failed_run(broker: &BrokerClient, session_id: &str) {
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
        assert_eq!(requests[0].1["arguments"]["command"], "cat /etc/passwd");
        assert_eq!(requests[1].1["name"], "bash");
    }

    /// Plays the broker for the revocation act: tools succeed until
    /// `session.revoke`, then fail the way the kernel does unless
    /// `is_revocation_ignored` is set.
    struct RevocationTransport {
        methods: Mutex<Vec<String>>,
        is_revoked: Mutex<bool>,
        is_revocation_ignored: bool,
    }

    impl RevocationTransport {
        fn new(is_revocation_ignored: bool) -> Self {
            Self {
                methods: Mutex::new(Vec::new()),
                is_revoked: Mutex::new(false),
                is_revocation_ignored,
            }
        }
    }

    impl BrokerTransport for RevocationTransport {
        fn call(&self, method: &str, _params: Value) -> Result<Value> {
            self.methods
                .lock()
                .expect("methods")
                .push(method.to_string());
            let mut is_revoked = self.is_revoked.lock().expect("state");
            Ok(match method {
                "session.revoke" => {
                    *is_revoked = true;
                    json!({"ok": true})
                }
                "session.status" => {
                    json!({"status": if *is_revoked { "id 7\nrevoked\n" } else { "id 7\n" }})
                }
                "tool.call" if *is_revoked && !self.is_revocation_ignored => json!({
                    "text": "Permission denied (os error 13)",
                    "details": {"errno": 13},
                    "is_error": true,
                }),
                _ => json!({"text": "DEMO.md\nREADME.md\n", "details": null, "is_error": false}),
            })
        }
    }

    #[test]
    fn revocation_act_requires_denial_after_revoke() {
        let transport = Arc::new(RevocationTransport::new(false));
        let broker = BrokerClient::new(transport.clone());
        run_revocation(&broker, "session-demo").expect("revocation act");
        let methods = transport.methods.lock().expect("methods");
        assert_eq!(
            *methods,
            [
                "tool.call",
                "session.revoke",
                "session.status",
                "tool.call",
                "tool.call"
            ]
        );
    }

    #[test]
    fn a_refused_write_must_not_surface_in_the_manifest() {
        let preview = |manifest: &str| TransactionPreview {
            state: "sealed".to_string(),
            manifest: manifest.to_string(),
            manifest_sha256: "0".repeat(64),
            change_count: 1,
        };
        assert!(check_refused_write_left_nothing(&preview("/DEMO.md - f:aa:644:0:0\n")).is_ok());
        assert!(
            check_refused_write_left_nothing(&preview("/AFTER-REVOKE.md - f:e3:644:0:0\n"))
                .is_err()
        );
    }

    #[test]
    fn revocation_act_fails_closed_when_authority_survives() {
        let transport = Arc::new(RevocationTransport::new(true));
        let broker = BrokerClient::new(transport);
        let error = run_revocation(&broker, "session-demo").expect_err("residual authority");
        assert!(
            error
                .to_string()
                .contains("revocation probe lacked expected denial evidence")
        );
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

    /// Plays a broker over a two-file workspace for act 5. Each session
    /// stages a copy of `lower`; commit publishes it and rollback restores
    /// the old one, unless `is_rollback_broken` drops a file on the way back.
    struct MistakeTransport {
        lower: Mutex<Fingerprint>,
        staged: Mutex<BTreeMap<String, Fingerprint>>,
        committed_from: Mutex<Option<Fingerprint>>,
        next_session: Mutex<u64>,
        is_rollback_broken: bool,
    }

    impl MistakeTransport {
        fn new(is_rollback_broken: bool) -> Self {
            let digest = |byte: char| byte.to_string().repeat(64);
            Self {
                lower: Mutex::new(BTreeMap::from([
                    ("README.md".to_string(), digest('a')),
                    ("src/main.rs".to_string(), digest('b')),
                ])),
                staged: Mutex::new(BTreeMap::new()),
                committed_from: Mutex::new(None),
                next_session: Mutex::new(0),
                is_rollback_broken,
            }
        }
    }

    impl BrokerTransport for MistakeTransport {
        fn call(&self, method: &str, params: Value) -> Result<Value> {
            let session = params["session_id"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            let mut staged = self.staged.lock().expect("staged");
            let mut lower = self.lower.lock().expect("lower");
            let tool_text =
                |text: String| json!({"text": text, "details": null, "is_error": false});
            Ok(match method {
                "session.create" => {
                    let mut next = self.next_session.lock().expect("next");
                    *next += 1;
                    staged.insert(format!("session-{next}"), lower.clone());
                    json!({"session_id": format!("session-{next}"), "task_id": *next, "transaction_id": *next})
                }
                "tool.call" => {
                    let command = params["arguments"]["command"].as_str().unwrap_or_default();
                    let view = staged.get_mut(&session).expect("session");
                    if command == MISTAKE_COMMAND {
                        view.clear();
                        tool_text(String::new())
                    } else if command == FINGERPRINT_COMMAND {
                        tool_text(
                            view.iter()
                                .map(|(path, digest)| format!("{digest}  ./{path}\n"))
                                .collect(),
                        )
                    } else {
                        tool_text(view.keys().cloned().collect::<Vec<_>>().join("\n"))
                    }
                }
                "session.seal" => {
                    let view = &staged[&session];
                    let manifest: String = lower
                        .iter()
                        .filter(|(path, _)| !view.contains_key(*path))
                        .map(|(path, digest)| format!("/{path} f:{digest}:644:0:0 -\n"))
                        .collect();
                    json!({"state": "sealed", "manifest": manifest,
                           "manifest_sha256": "0".repeat(64), "change_count": manifest.lines().count()})
                }
                "session.commit" => {
                    *self.committed_from.lock().expect("committed") = Some(lower.clone());
                    *lower = staged[&session].clone();
                    json!({"ok": true})
                }
                "session.rollback" => {
                    let mut restored = self
                        .committed_from
                        .lock()
                        .expect("committed")
                        .clone()
                        .expect("commit first");
                    if self.is_rollback_broken {
                        restored.remove("src/main.rs");
                    }
                    *lower = restored;
                    json!({"ok": true})
                }
                _ => json!({"ok": true}),
            })
        }
    }

    #[test]
    fn mistake_act_restores_every_file_after_a_committed_deletion() {
        let transport = Arc::new(MistakeTransport::new(false));
        let broker = BrokerClient::new(transport.clone());
        run_mistake_act(&broker, "/workspace", &|_| Ok(true)).expect("undo act");
        assert_eq!(transport.lower.lock().expect("lower").len(), 2);
    }

    #[test]
    fn mistake_act_fails_closed_when_rollback_loses_a_file() {
        let transport = Arc::new(MistakeTransport::new(true));
        let broker = BrokerClient::new(transport);
        let error = run_mistake_act(&broker, "/workspace", &|_| Ok(true)).expect_err("lost file");
        assert!(
            error
                .to_string()
                .contains("differs from before the mistake")
        );
    }

    #[test]
    fn fingerprints_parse_sha256sum_output() {
        let digest = "c".repeat(64);
        let parsed = parse_fingerprint(&format!("{digest}  ./src/main.rs\nnoise\n"));
        assert_eq!(parsed.get("src/main.rs"), Some(&digest));
        assert_eq!(parsed.len(), 1);
    }
}
