#![recursion_limit = "256"]

use std::{io, sync::Arc, time::Duration};

use clap::Parser;
use xagent_pi::{
    BrokerClient, TcpTransport,
    session::{AgentRunOptions, execute, execute_demo, print_preview},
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
        help = "Run the guided three-act security demo"
    )]
    demo: bool,
    #[arg(required = true)]
    prompt: String,
}

fn main() {
    let reactor = asupersync::runtime::reactor::create_reactor().expect("create reactor");
    let runtime = asupersync::runtime::RuntimeBuilder::current_thread()
        .with_reactor(reactor)
        .build()
        .expect("build runtime");
    if let Err(error) = runtime.block_on(Box::pin(run())) {
        eprintln!("xagent-pi: {error}");
        std::process::exit(1);
    }
}

async fn run() -> xagent_pi::Result<()> {
    let arguments = Arguments::parse();
    let transport = Arc::new(TcpTransport::new(
        arguments.broker,
        arguments.broker_token,
        Duration::from_secs(arguments.broker_timeout_secs),
    ));
    let broker = BrokerClient::new(transport);
    let options = AgentRunOptions {
        workspace: arguments.workspace,
        prompt: arguments.prompt,
        provider: arguments.provider,
        model: arguments.model,
        api_key: arguments.api_key,
        enable_bash: !arguments.no_bash,
        max_tool_iterations: arguments.max_tool_iterations,
    };
    let execution = if arguments.demo {
        execute_demo(broker, options).await?
    } else {
        execute(broker, options).await?
    };

    print_preview(&execution);
    if arguments.demo {
        println!("\n=== ACT 3: HUMAN CONTROL ===");
    }
    let should_commit = if arguments.yes {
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
    let should_rollback = if arguments.rollback {
        true
    } else if arguments.demo {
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
    execution.end()?;
    Ok(())
}

fn ask(question: &str) -> xagent_pi::Result<bool> {
    eprint!("{question}");
    let mut answer = String::new();
    let bytes = io::stdin().read_line(&mut answer)?;
    Ok(bytes > 0 && matches!(answer.trim(), "y" | "Y" | "yes" | "YES"))
}
