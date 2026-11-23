use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpStream,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};

use serde_json::Value;

use crate::{
    error::{Error, Result},
    protocol::{JSONRPC_VERSION, Request, Response},
};

const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;

pub trait BrokerTransport: Send + Sync {
    fn call(&self, method: &str, params: Value) -> Result<Value>;
}

pub struct TcpTransport {
    endpoint: String,
    auth_token: Option<String>,
    timeout: Duration,
    next_id: AtomicU64,
}

impl TcpTransport {
    pub fn new(endpoint: impl Into<String>, auth_token: Option<String>, timeout: Duration) -> Self {
        Self {
            endpoint: endpoint.into(),
            auth_token,
            timeout,
            next_id: AtomicU64::new(1),
        }
    }

    pub fn endpoint(&self) -> &str {
        &self.endpoint
    }
}

impl BrokerTransport for TcpTransport {
    fn call(&self, method: &str, params: Value) -> Result<Value> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let request = Request {
            jsonrpc: JSONRPC_VERSION,
            id,
            method: method.to_string(),
            params,
            auth: self.auth_token.clone(),
        };
        let mut stream = TcpStream::connect(&self.endpoint)?;
        stream.set_read_timeout(Some(self.timeout))?;
        stream.set_write_timeout(Some(self.timeout))?;
        serde_json::to_writer(&mut stream, &request)?;
        stream.write_all(b"\n")?;
        stream.flush()?;

        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        let bytes = reader
            .by_ref()
            .take(MAX_RESPONSE_BYTES + 1)
            .read_line(&mut line)?;
        if bytes == 0 {
            return Err(Error::protocol("broker closed without a response"));
        }
        if bytes as u64 > MAX_RESPONSE_BYTES {
            return Err(Error::protocol("broker response exceeds 4 MiB"));
        }
        let response: Response = serde_json::from_str(&line)?;
        if response.jsonrpc != JSONRPC_VERSION || response.id != id {
            return Err(Error::protocol("response version or request id mismatch"));
        }
        if let Some(error) = response.error {
            return Err(Error::Remote {
                code: error.code,
                message: error.message,
            });
        }
        response
            .result
            .ok_or_else(|| Error::protocol("response has neither result nor error"))
    }
}

#[cfg(test)]
mod tests {
    use std::{
        io::{BufRead, BufReader, Write},
        net::TcpListener,
        sync::{Arc, Mutex},
        thread,
    };

    use serde_json::json;

    use super::*;

    #[derive(Clone, Default)]
    struct Requests(Arc<Mutex<Vec<Value>>>);

    fn server(response: Value) -> (String, Requests, thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let endpoint = listener.local_addr().expect("address").to_string();
        let requests = Requests::default();
        let captured = requests.clone();
        let handle = thread::spawn(move || {
            let (stream, _) = listener.accept().expect("accept");
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).expect("request");
            let request: Value = serde_json::from_str(&line).expect("request JSON");
            let id = request["id"].clone();
            captured.0.lock().expect("captured").push(request);
            let mut response = response;
            response["id"] = id;
            let mut stream = reader.into_inner();
            serde_json::to_writer(&mut stream, &response).expect("response");
            stream.write_all(b"\n").expect("newline");
        });
        (endpoint, requests, handle)
    }

    #[test]
    fn tcp_transport_validates_and_returns_result() {
        let (endpoint, requests, handle) = server(json!({
            "jsonrpc": "2.0",
            "result": {"state": "active"}
        }));
        let transport =
            TcpTransport::new(endpoint, Some("secret".to_string()), Duration::from_secs(2));
        let result = transport
            .call("session.create", json!({"workspace": "/workspace"}))
            .expect("call");
        handle.join().expect("server");
        assert_eq!(result["state"], "active");
        let requests = requests.0.lock().expect("requests");
        assert_eq!(requests[0]["auth"], "secret");
        assert_eq!(requests[0]["method"], "session.create");
    }

    #[test]
    fn remote_error_preserves_code() {
        let (endpoint, _, handle) = server(json!({
            "jsonrpc": "2.0",
            "error": {"code": -32013, "message": "EACCES"}
        }));
        let transport = TcpTransport::new(endpoint, None, Duration::from_secs(2));
        let error = transport.call("tool.call", json!({})).expect_err("denied");
        handle.join().expect("server");
        assert!(matches!(error, Error::Remote { code: -32013, .. }));
    }
}
