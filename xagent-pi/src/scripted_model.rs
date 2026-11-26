//! A scripted stand-in for the model, so Pi's real agent loop (and every
//! extension hook in it) runs without model credentials.
//!
//! It is a local OpenAI-compatible `chat/completions` endpoint that answers
//! each request with the next step of a fixed script: one tool call, or the
//! final text. Pi reaches it through a `models.json` in a private Pi config
//! directory, so the user's own `~/.pi` is never read or written.
//!
//! Output from runs that use it is labelled as scripted; it shows what the
//! kernel and the approval layer do, not what a model would decide.

use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
};

use serde_json::{Value, json};

pub const PROVIDER: &str = "xagent-script";
pub const MODEL: &str = "scripted";

/// One reply of the scripted model.
#[derive(Clone, Debug)]
pub enum Step {
    ToolCall {
        id: String,
        name: String,
        arguments: Value,
    },
    Text(String),
}

pub struct ScriptedModel {
    /// Private Pi configuration directory holding `models.json`; point
    /// `PI_CODING_AGENT_DIR` here before Pi starts.
    pub config_dir: PathBuf,
}

impl ScriptedModel {
    /// Binds the endpoint, writes the Pi configuration and serves `steps`
    /// on a background thread. Requests past the end get `done`.
    pub fn start(steps: Vec<Step>) -> io::Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let address = listener.local_addr()?;
        let config_dir =
            std::env::temp_dir().join(format!("xagent-pi-model-{}", std::process::id()));
        fs::create_dir_all(&config_dir)?;
        let models = json!({
            "providers": {
                PROVIDER: {
                    "baseUrl": format!("http://{address}/v1"),
                    "api": "openai-completions",
                    "apiKey": "scripted",
                    "models": [{
                        "id": MODEL,
                        "name": "Scripted tool calls (no model)",
                        "input": ["text"],
                        "reasoning": false,
                        "contextWindow": 32000,
                        "maxTokens": 4096,
                    }],
                }
            }
        });
        fs::write(
            config_dir.join("models.json"),
            serde_json::to_vec_pretty(&models).map_err(io::Error::other)?,
        )?;
        let steps = Arc::new(Mutex::new(steps.into_iter()));
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(stream) = stream else { continue };
                let step = steps
                    .lock()
                    .ok()
                    .and_then(|mut steps| steps.next())
                    .unwrap_or_else(|| Step::Text("done".to_string()));
                let _ = serve(stream, &step);
            }
        });
        Ok(Self { config_dir })
    }
}

fn serve(stream: TcpStream, step: &Step) -> io::Result<()> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut content_length = 0_usize;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            return Ok(());
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            content_length = value.trim().parse().unwrap_or(0);
        }
    }
    // Drain the request body so closing the socket does not reset it.
    let mut body = vec![0_u8; content_length];
    reader.read_exact(&mut body)?;

    let mut stream = stream;
    stream.write_all(
        b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncache-control: no-cache\r\n\
          connection: close\r\n\r\n",
    )?;
    for chunk in chunks(step) {
        write!(stream, "data: {chunk}\n\n")?;
    }
    stream.write_all(b"data: [DONE]\n\n")?;
    stream.flush()
}

fn chunks(step: &Step) -> Vec<Value> {
    let chunk = |delta: Value, finish: Value| {
        json!({
            "id": "scripted",
            "object": "chat.completion.chunk",
            "created": 0,
            "model": MODEL,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
        })
    };
    match step {
        Step::ToolCall {
            id,
            name,
            arguments,
        } => vec![
            chunk(
                json!({
                    "role": "assistant",
                    "tool_calls": [{
                        "index": 0,
                        "id": id,
                        "type": "function",
                        "function": {"name": name, "arguments": arguments.to_string()},
                    }],
                }),
                Value::Null,
            ),
            chunk(json!({}), json!("tool_calls")),
        ],
        Step::Text(text) => vec![
            chunk(json!({"role": "assistant", "content": text}), Value::Null),
            chunk(json!({}), json!("stop")),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tool_calls_stream_as_one_openai_tool_call() {
        let chunks = chunks(&Step::ToolCall {
            id: "c1".to_string(),
            name: "bash".to_string(),
            arguments: json!({"command": "ls"}),
        });
        let call = &chunks[0]["choices"][0]["delta"]["tool_calls"][0];
        assert_eq!(call["id"], "c1");
        assert_eq!(call["function"]["arguments"], r#"{"command":"ls"}"#);
        assert_eq!(chunks[1]["choices"][0]["finish_reason"], "tool_calls");
    }

    #[test]
    fn the_endpoint_serves_steps_in_order_then_done() {
        let model = ScriptedModel::start(vec![Step::Text("first".to_string())]).expect("start");
        let models: Value = serde_json::from_slice(
            &fs::read(model.config_dir.join("models.json")).expect("models.json"),
        )
        .expect("json");
        let base = models["providers"][PROVIDER]["baseUrl"]
            .as_str()
            .expect("base url")
            .to_string();
        let address = base
            .trim_start_matches("http://")
            .trim_end_matches("/v1")
            .to_string();
        let ask = || {
            let mut stream = TcpStream::connect(&address).expect("connect");
            stream
                .write_all(b"POST /v1/chat/completions HTTP/1.1\r\ncontent-length: 2\r\n\r\n{}")
                .expect("write");
            let mut response = String::new();
            stream.read_to_string(&mut response).expect("read");
            response
        };
        assert!(ask().contains("\"first\""));
        assert!(ask().contains("\"done\""));
    }
}
