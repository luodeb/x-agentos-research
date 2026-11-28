//! `xagent-pi ctl`: one Broker control call per process.
//!
//! This is the door an approval layer uses. The Pi approval extension runs
//! it through `pi.exec` to grant one tool call, revoke one call or the whole
//! session, and read the kernel audit. Every command prints one JSON object
//! on stdout; failures print `{"ok":false,...}` and exit non-zero.

use std::{sync::Arc, time::Duration};

use clap::{Parser, Subcommand};
use serde_json::{Value, json};

use crate::{BrokerClient, Result, TcpTransport, protocol::Grant};

#[derive(Debug, Parser)]
#[command(
    name = "xagent-pi ctl",
    about = "Grant, revoke and audit an X-AgentOS session from an approval layer"
)]
pub struct CtlArguments {
    #[arg(long, env = "XAGENT_BROKER", default_value = "127.0.0.1:61005")]
    pub broker: String,
    #[arg(long, env = "XAGENT_BROKER_TOKEN")]
    pub broker_token: Option<String>,
    #[arg(long, default_value_t = 30)]
    pub timeout_secs: u64,
    #[arg(long)]
    pub session: String,
    #[command(subcommand)]
    pub command: CtlCommand,
}

#[derive(Debug, Subcommand, PartialEq, Eq)]
pub enum CtlCommand {
    /// Let the upcoming tool call run with only these grants.
    Grant {
        #[arg(long)]
        call: String,
        #[arg(long)]
        read: Vec<String>,
        #[arg(long)]
        write: Vec<String>,
        #[arg(long)]
        spawn: Option<u32>,
    },
    /// Revoke the task one granted call ran in; the session keeps working.
    RevokeCall {
        #[arg(long)]
        call: String,
    },
    /// Revoke the whole session task.
    Revoke,
    /// The kernel's description of the session task.
    Status,
    /// Kernel audit records of the session and its per-call tasks.
    Audit,
}

/// Runs `xagent-pi ctl ...`; `args` starts with the program name.
pub fn main(args: impl IntoIterator<Item = String>) -> i32 {
    let arguments = match CtlArguments::try_parse_from(args) {
        Ok(arguments) => arguments,
        Err(error) => {
            let _ = error.print();
            return 2;
        }
    };
    let transport = Arc::new(TcpTransport::new(
        arguments.broker.clone(),
        arguments.broker_token.clone(),
        Duration::from_secs(arguments.timeout_secs),
    ));
    match run(
        &BrokerClient::new(transport),
        &arguments.session,
        &arguments.command,
    ) {
        Ok(value) => {
            println!("{value}");
            0
        }
        Err(error) => {
            println!("{}", json!({"ok": false, "error": error.to_string()}));
            1
        }
    }
}

pub fn run(broker: &BrokerClient, session: &str, command: &CtlCommand) -> Result<Value> {
    Ok(match command {
        CtlCommand::Grant {
            call,
            read,
            write,
            spawn,
        } => {
            let grant = Grant {
                read: read.clone(),
                write: write.clone(),
                spawn: *spawn,
            };
            broker.grant(session, call, &grant)?;
            json!({"ok": true, "call": call, "grant": grant})
        }
        CtlCommand::RevokeCall { call } => {
            let task = broker.revoke_call(session, call)?;
            json!({"ok": true, "call": call, "call_task_id": task})
        }
        CtlCommand::Revoke => {
            broker.revoke(session)?;
            json!({"ok": true})
        }
        CtlCommand::Status => json!({"ok": true, "status": broker.status(session)?}),
        CtlCommand::Audit => {
            let audit = broker.audit_with_calls(session)?;
            json!({"ok": true, "entries": audit.entries, "calls": audit.calls})
        }
    })
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;
    use crate::BrokerTransport;

    fn parse(args: &[&str]) -> CtlArguments {
        CtlArguments::try_parse_from(std::iter::once("xagent-pi ctl").chain(args.iter().copied()))
            .expect("parse")
    }

    #[test]
    fn grants_take_repeated_paths() {
        let arguments = parse(&[
            "--session",
            "session-1",
            "grant",
            "--call",
            "c1",
            "--read",
            "/workspace",
            "--write",
            "/workspace/out",
            "--write",
            "/workspace/log",
        ]);
        assert_eq!(
            arguments.command,
            CtlCommand::Grant {
                call: "c1".to_string(),
                read: vec!["/workspace".to_string()],
                write: vec!["/workspace/out".to_string(), "/workspace/log".to_string()],
                spawn: None,
            }
        );
    }

    struct Recorder(Mutex<Vec<(String, Value)>>, Value);

    impl BrokerTransport for Recorder {
        fn call(&self, method: &str, params: Value) -> Result<Value> {
            self.0
                .lock()
                .expect("requests")
                .push((method.to_string(), params));
            Ok(self.1.clone())
        }
    }

    #[test]
    fn revoke_call_reports_the_task_it_revoked() {
        let transport = Arc::new(Recorder(
            Mutex::new(Vec::new()),
            json!({"ok": true, "call_task_id": 9}),
        ));
        let broker = BrokerClient::new(transport.clone());
        let output = run(
            &broker,
            "session-1",
            &CtlCommand::RevokeCall {
                call: "c1".to_string(),
            },
        )
        .expect("run");
        assert_eq!(output["call_task_id"], 9);
        let requests = transport.0.lock().expect("requests");
        assert_eq!(requests[0].0, "call.revoke");
        assert_eq!(requests[0].1["tool_call_id"], "c1");
    }
}
