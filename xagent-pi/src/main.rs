#![recursion_limit = "256"]

use std::{io, path::PathBuf, sync::Arc, time::Duration};

use clap::Parser;
use xagent_pi::{
    BrokerClient, TcpTransport, approval,
    scripted_model::{self, ScriptedModel},
    session::{AgentRunOptions, Execution, execute, execute_demo, print_preview, run_mistake_act},
};

#[derive(Debug, Parser)]
#[command(
    name = "xagent-pi",
    about = "Run Pi tools inside X-AgentOS Agent Tasks"
)]
struct Arguments {
    #[arg(long, env = "XAGENT_BROKER", default_value = "127.0.0.1:61005")]
    broker: String,
    #[arg(long, env = "XAGENT_BROKER_TOKEN")]
    broker_token: Option<String>,
    #[arg(long)]
    workspace: String,
    #[arg(long)]
    provider: Option<String>,
    #[arg(long)]
    model: Option<String>,
    #[arg(long, env = "XAGENT_API_KEY")]
    api_key: Option<String>,
    #[arg(long)]
    no_bash: bool,
    #[arg(long, default_value_t = 20)]
    max_tool_iterations: usize,
    #[arg(long, default_value_t = 120)]
    broker_timeout_secs: u64,
    #[arg(short = 'y', long, help = "Commit the sealed preview without asking")]
    yes: bool,
    #[arg(long, help = "Roll back immediately after a successful commit")]
    rollback: bool,
    #[arg(
        long,
        conflicts_with = "no_bash",
        help = "Run the guided five-act security demo"
    )]
    demo: bool,
    #[arg(
        long,
        help = "Replace the model with a fixed tool-call sequence (reproducible demo, no credentials)"
    )]
    scripted: bool,
    #[arg(
        long,
        help = "Load the X-AgentOS approval extension: it decides each tool call and grants it in the kernel"
    )]
    approval: bool,
    #[arg(long, help = "Load this approval extension instead of the bundled one")]
    approval_extension: Option<PathBuf>,
    #[arg(
        long,
        conflicts_with_all = ["demo", "scripted"],
        help = "Run the approval-layer demo: Pi's agent loop with a scripted model and the approval extension"
    )]
    approval_demo: bool,
    #[arg(required_unless_present_any = ["scripted", "approval_demo"])]
    prompt: Option<String>,
}

fn main() {
    // `xagent-pi ctl ...` is the approval layer's control door; it needs no
    // Pi runtime, only one Broker call.
    let mut args = std::env::args();
    if std::env::args().nth(1).as_deref() == Some("ctl") {
        let program = args.next().unwrap_or_else(|| "xagent-pi".to_string());
        let _ = args.next();
        std::process::exit(xagent_pi::ctl::main(
            std::iter::once(format!("{program} ctl")).chain(args),
        ));
    }
    let arguments = Arguments::parse();
    if let Err(error) = prepare_environment(&arguments) {
        eprintln!("xagent-pi: {error}");
        std::process::exit(1);
    }
    let reactor = asupersync::runtime::reactor::create_reactor().expect("create reactor");
    let runtime = asupersync::runtime::RuntimeBuilder::current_thread()
        .with_reactor(reactor)
        .build()
        .expect("build runtime");
    if let Err(error) = runtime.block_on(Box::pin(run(arguments))) {
        eprintln!("xagent-pi: {error}");
        std::process::exit(1);
    }
}

/// Environment the approval layer needs, set while the process is still
/// single-threaded: the scripted model's Pi configuration directory, and the
/// Broker token for the `xagent-pi ctl` processes the extension starts.
fn prepare_environment(arguments: &Arguments) -> io::Result<()> {
    if arguments.approval_demo {
        let model = ScriptedModel::start(approval::demo_script())?;
        // SAFETY: no other thread exists yet; the scripted model's server
        // thread does not read the environment.
        unsafe { std::env::set_var("PI_CODING_AGENT_DIR", &model.config_dir) };
    }
    let uses_approval =
        arguments.approval || arguments.approval_demo || arguments.approval_extension.is_some();
    if uses_approval
        && let Some(token) = &arguments.broker_token
        && std::env::var_os("XAGENT_BROKER_TOKEN").is_none()
    {
        // SAFETY: as above; set before the runtime starts any thread.
        unsafe { std::env::set_var("XAGENT_BROKER_TOKEN", token) };
    }
    Ok(())
}

async fn run(arguments: Arguments) -> xagent_pi::Result<()> {
    let approval_extension = match (
        &arguments.approval_extension,
        arguments.approval || arguments.approval_demo,
    ) {
        (Some(path), _) => Some(path.clone()),
        (None, true) => Some(approval::install_extension()?),
        (None, false) => None,
    };
    let broker_endpoint = arguments.broker.clone();
    let transport = Arc::new(TcpTransport::new(
        arguments.broker,
        arguments.broker_token,
        Duration::from_secs(arguments.broker_timeout_secs),
    ));
    let broker = BrokerClient::new(transport);
    let (provider, model, api_key) = if arguments.approval_demo {
        (
            Some(scripted_model::PROVIDER.to_string()),
            Some(scripted_model::MODEL.to_string()),
            Some("scripted".to_string()),
        )
    } else {
        (arguments.provider, arguments.model, arguments.api_key)
    };
    let options = AgentRunOptions {
        workspace: arguments.workspace,
        prompt: arguments
            .prompt
            .unwrap_or_else(|| "Tidy the workspace and start the sync job.".to_string()),
        provider,
        model,
        api_key,
        enable_bash: !arguments.no_bash,
        max_tool_iterations: arguments.max_tool_iterations,
        scripted: arguments.scripted,
        approval_extension,
        broker_endpoint,
    };
    let workspace = options.workspace.clone();
    let execution = if arguments.approval_demo {
        approval::execute_approval_demo(broker.clone(), options).await?
    } else if arguments.demo {
        execute_demo(broker.clone(), options).await?
    } else {
        execute(broker.clone(), options).await?
    };

    print_preview(&execution);
    if arguments.demo {
        println!("\n=== ACT 4: HUMAN CONTROL ===");
    }
    review(
        &execution,
        arguments.yes,
        arguments.rollback,
        arguments.demo,
    )?;
    if arguments.demo {
        run_mistake_act(&broker, &workspace, &ask)?;
    }
    Ok(())
}

/// Asks the human to commit the sealed preview and, after a commit, whether
/// to roll it back. Always ends the session.
fn review(
    execution: &Execution,
    yes: bool,
    rollback: bool,
    is_demo: bool,
) -> xagent_pi::Result<()> {
    let should_commit = if yes {
        true
    } else {
        match ask("Commit these changes? [y/N] ") {
            Ok(answer) => answer,
            Err(error) => {
                let _ = execution.abort();
                let _ = execution.end();
                return Err(error);
            }
        }
    };
    if !should_commit {
        execution.abort()?;
        execution.end()?;
        println!("[transaction] aborted; workspace unchanged");
        return Ok(());
    }

    if let Err(error) = execution.commit() {
        let _ = execution.abort();
        let _ = execution.end();
        return Err(error);
    }
    println!("[transaction] committed");
    let should_rollback = if rollback {
        true
    } else if is_demo {
        match ask("Roll back the committed changes? [y/N] ") {
            Ok(answer) => answer,
            Err(error) => {
                let _ = execution.end();
                return Err(error);
            }
        }
    } else {
        false
    };
    if should_rollback {
        if let Err(error) = execution.rollback() {
            let _ = execution.end();
            return Err(error);
        }
        println!("[transaction] rolled back; workspace restored");
    }
    execution.end()
}

fn ask(question: &str) -> xagent_pi::Result<bool> {
    eprint!("{question}");
    let mut answer = String::new();
    let bytes = io::stdin().read_line(&mut answer)?;
    Ok(bytes > 0 && matches!(answer.trim(), "y" | "Y" | "yes" | "YES"))
}
