use std::{
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    sync::Arc,
    thread,
    time::Duration,
};

use serde_json::{Value, json};
use xagent_pi::{BrokerClient, TcpTransport};

#[test]
fn real_tcp_flow_keeps_transaction_control_outside_tool_calls() {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
    let endpoint = listener.local_addr().expect("address").to_string();
    let server = thread::spawn(move || {
        for expected in [
            "session.create",
            "tool.call",
            "session.seal",
            "session.commit",
            "session.end",
        ] {
            let (stream, _) = listener.accept().expect("accept");
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).expect("request");
            let request: Value = serde_json::from_str(&line).expect("JSON");
            assert_eq!(request["method"], expected);
            assert_eq!(request["auth"], "test-token");
            let result = match expected {
                "session.create" => {
                    assert_eq!(request["params"]["network"], false);
                    assert_eq!(request["params"]["transaction"], true);
                    json!({"session_id":"s1","task_id":7,"transaction_id":9})
                }
                "tool.call" => {
                    assert_eq!(request["params"]["session_id"], "s1");
                    assert!(request["params"].get("manifest_sha256").is_none());
                    json!({"text":"staged","details":null,"is_error":false})
                }
                "session.seal" => json!({
                    "state":"sealed",
                    "manifest":"/a.txt before after\n",
                    "manifest_sha256":"abc",
                    "change_count":1
                }),
                "session.commit" => {
                    assert_eq!(request["params"]["manifest_sha256"], "abc");
                    json!({"ok":true})
                }
                "session.end" => json!({"ok":true}),
                _ => unreachable!(),
            };
            let response = json!({"jsonrpc":"2.0","id":request["id"],"result":result});
            let mut stream = reader.into_inner();
            serde_json::to_writer(&mut stream, &response).expect("response");
            stream.write_all(b"\n").expect("newline");
        }
    });

    let transport = Arc::new(TcpTransport::new(
        endpoint,
        Some("test-token".to_string()),
        Duration::from_secs(2),
    ));
    let broker = BrokerClient::new(transport);
    let tools = vec!["read".to_string(), "write".to_string()];
    let session = broker.create_session("/workspace", &tools).expect("create");
    assert_eq!(session.task_id, 7);
    let output = broker
        .call_tool("s1", "call-1", "write", json!({"path":"a.txt"}))
        .expect("tool");
    assert_eq!(output.text, "staged");
    let preview = broker.seal("s1").expect("seal");
    broker
        .commit("s1", &preview.manifest_sha256)
        .expect("commit");
    broker.end("s1").expect("end");
    server.join().expect("server");
}
