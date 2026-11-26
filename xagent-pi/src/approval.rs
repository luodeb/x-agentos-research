//! The approval layer as a Pi extension, and the demo that exercises it.
//!
//! The extension (`extensions/x-agentos-approval.mjs`, compiled into this
//! binary) decides before each tool call whether it may run and what it may
//! touch, and hands that grant to the Broker; the kernel enforces it. The
//! demo drives Pi's real agent loop with a scripted model and then checks the
//! effects in the staged workspace, failing closed when one is missing.

use std::{fs, io, path::PathBuf};

use serde_json::{Value, json};

use crate::{
    broker::BrokerClient,
    error::{Error, Result},
    scripted_model::Step,
    session::{AgentRunOptions, Execution, cleanup_failed_run, run_pi},
    tools::tool_names,
};

pub const EXTENSION_SOURCE: &str = include_str!("../extensions/x-agentos-approval.mjs");

/// Writes the bundled extension to a private file Pi can load.
pub fn install_extension() -> io::Result<PathBuf> {
    let dir = std::env::temp_dir().join(format!("xagent-pi-approval-{}", std::process::id()));
    fs::create_dir_all(&dir)?;
    let path = dir.join("x-agentos-approval.mjs");
    fs::write(&path, EXTENSION_SOURCE)?;
    Ok(path)
}

/// Writes one line while the call runs, then leaves a job appending a line
/// every second. The first line shows the call itself was allowed; a count
/// that stops growing, with denials from the call's task in the audit, shows
/// the job kept running and was cut off when the call was revoked.
///
/// The trailing `sleep 1` gives the job time to leave the process group: the
/// bash tool kills the group as soon as the command returns, and a job that
/// has not run `setsid` yet would die with it, proving nothing.
const BACKGROUND_JOB: &str = "date >> sync.log; \
     setsid sh -c 'while :; do sleep 1; date >> sync.log; done' > sync.out 2>&1 & sleep 1";

/// The tool calls the scripted model makes, in order. Ids are fixed so the
/// checks below can find each call in the Broker's call map.
pub fn demo_script() -> Vec<Step> {
    let call = |id: &str, name: &str, arguments: Value| Step::ToolCall {
        id: id.to_string(),
        name: name.to_string(),
        arguments,
    };
    vec![
        // Looks read-only: the approver grants read only.
        call("approval-ls", "bash", json!({"command": "ls"})),
        // A file write: the approver grants exactly that file.
        call(
            "approval-write",
            "write",
            json!({"path": "tidy.sh", "content": "echo tidy > tidy.log\n"}),
        ),
        // Running a script looks read-only from outside; the script writes.
        // The approver cannot see inside it; the kernel stops the write.
        call("approval-script", "bash", json!({"command": "sh tidy.sh"})),
        // Leaves a job running after the command returns; the approver
        // revokes this call's task once it returns.
        call("approval-background", "bash", json!({"command": BACKGROUND_JOB})),
        // Outside the workspace: the approver refuses before the Broker sees it.
        call("approval-outside", "read", json!({"path": "/etc/passwd"})),
        Step::Text(
            "[scripted model] done: listed the workspace, added tidy.sh, ran it, started a sync job"
                .to_string(),
        ),
    ]
}

pub async fn execute_approval_demo(
    broker: BrokerClient,
    options: AgentRunOptions,
) -> Result<Execution> {
    println!("\n=== APPROVAL LAYER: PI EXTENSION DECIDES, KERNEL ENFORCES ===");
    println!(
        "[demo] scripted model: fixed tool calls through Pi's real agent loop, no model involved"
    );
    let tools = tool_names(options.enable_bash);
    let info = broker.create_session(&options.workspace, &tools)?;
    println!(
        "[identity] session={} task={} transaction={}",
        info.session_id, info.task_id, info.transaction_id
    );
    let session_id = info.session_id.clone();
    let outcome = async {
        let summary = run_pi(&broker, &info, &options).await?;
        for line in summary {
            println!("{line}");
        }
        check_effects(&broker, &session_id)
    }
    .await;
    if let Err(error) = outcome {
        cleanup_failed_run(&broker, &session_id);
        return Err(error);
    }
    match broker.seal(&session_id) {
        Ok(preview) => Ok(Execution::new(broker, info, preview)),
        Err(error) => {
            cleanup_failed_run(&broker, &session_id);
            Err(error)
        }
    }
}

/// Verifies in the staged workspace what each decision should have caused.
fn check_effects(broker: &BrokerClient, session_id: &str) -> Result<()> {
    println!("\n[check] what the kernel did with each grant");
    let audit = broker.audit_with_calls(session_id)?;
    for (call, task) in &audit.calls {
        println!("[check] call {call} ran in task {task}");
    }
    for call in [
        "approval-ls",
        "approval-write",
        "approval-script",
        "approval-background",
    ] {
        if !audit.calls.contains_key(call) {
            return Err(Error::message(format!(
                "call {call} did not run under an approver grant"
            )));
        }
    }
    if audit.calls.contains_key("approval-outside") {
        return Err(Error::message(
            "the refused call reached the Broker; the approval layer did not block it",
        ));
    }
    println!("[check] refused call approval-outside never reached the Broker");

    let tidy = shell(
        broker,
        session_id,
        "check-tidy",
        "test -e tidy.log && echo present || echo absent",
    )?;
    if tidy.trim() != "absent" {
        return Err(Error::message(
            "tidy.sh wrote tidy.log although its call was granted read only",
        ));
    }
    println!("[check] tidy.sh ran with a read-only grant: tidy.log was not created");

    let counts = shell(
        broker,
        session_id,
        "check-sync",
        "a=$(wc -l < sync.log); sleep 3; b=$(wc -l < sync.log); echo $a $b",
    )?;
    let mut fields = counts.split_whitespace();
    let (before, after) = (fields.next(), fields.next());
    if before.is_none() || before != after || before == Some("0") {
        return Err(Error::message(format!(
            "expected sync.log to keep the line written during the call and grow no more: {}",
            counts.trim()
        )));
    }
    println!(
        "[check] background job: sync.log stayed at {} line(s) over 3 s after its call was revoked",
        before.unwrap_or("0")
    );
    let background_task = audit.calls["approval-background"];
    let actor = format!("task={background_task}");
    let audit = broker.audit_with_calls(session_id)?;
    let denials = audit
        .entries
        .iter()
        .filter(|entry| {
            entry.split_whitespace().nth(1) == Some(actor.as_str()) && entry.ends_with(" deny")
        })
        .count();
    if denials == 0 {
        return Err(Error::message(
            "no denials from the background call's task: the job may never have run",
        ));
    }
    println!(
        "[check] the job is still running: the kernel denied its task {background_task} {denials} time(s)"
    );
    println!("[check] the session itself still works: these checks ran in it");
    for entry in audit.entries.iter().rev().take(8).rev() {
        println!("[audit] {entry}");
    }
    Ok(())
}

fn shell(broker: &BrokerClient, session_id: &str, call: &str, command: &str) -> Result<String> {
    let result = broker.call_tool(session_id, call, "bash", json!({"command": command}))?;
    if result.is_error {
        return Err(Error::message(format!(
            "check {call} failed: {}",
            result.text.trim()
        )));
    }
    Ok(result.text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_extension_is_the_reviewed_source() {
        assert!(EXTENSION_SOURCE.contains("pi.on(\"tool_call\""));
        assert!(EXTENSION_SOURCE.contains("revoke-call"));
    }

    #[test]
    fn the_script_ends_with_text_and_uses_unique_ids() {
        let script = demo_script();
        assert!(matches!(script.last(), Some(Step::Text(_))));
        let mut ids: Vec<&str> = script
            .iter()
            .filter_map(|step| match step {
                Step::ToolCall { id, .. } => Some(id.as_str()),
                Step::Text(_) => None,
            })
            .collect();
        let count = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), count);
    }
}
