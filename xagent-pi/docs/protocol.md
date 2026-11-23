# X-AgentOS Pi Broker Protocol 0.1

传输为换行分隔的 JSON-RPC 2.0。每个 TCP 连接只发送一个请求并接收一个响应，
随后双方可以关闭连接。请求 ID 由客户端单调分配。响应必须携带相同 ID。

## 通用信封

```json
{"jsonrpc":"2.0","id":1,"method":"session.create","params":{},"auth":"optional-token"}
```

成功：

```json
{"jsonrpc":"2.0","id":1,"result":{"ok":true}}
```

失败：

```json
{"jsonrpc":"2.0","id":1,"error":{"code":-32013,"message":"EACCES","data":null}}
```

实现应使用 `-32000` 到 `-32099` 映射系统错误，例如 `-32013` 表示 `EACCES`。
工具的业务拒绝也可以成功返回 `ToolResult`，但必须设置 `is_error=true`。

## session.create

```json
{
  "protocol_version": 1,
  "workspace": "/workspace",
  "tools": ["read", "ls", "grep", "find", "write", "edit", "bash"],
  "network": false,
  "transaction": true
}
```

协议版本不匹配时必须返回错误。服务端必须创建独立 Agent Task、私有 mount namespace 和 eager transaction，不能把
`network=false` 解释为仅不暴露网络工具。结果：

```json
{"session_id":"session-1","task_id":7,"transaction_id":2}
```

## tool.call

```json
{
  "session_id": "session-1",
  "tool_call_id": "provider-call-42",
  "name": "read",
  "arguments": {"path": "src/lib.rs", "offset": 1, "limit": 200}
}
```

`tool_call_id` 用于审计关联和后续幂等处理；首版服务端仍应把每次调用视为新操作。
结果：

```json
{
  "text": "file contents or a readable EACCES error",
  "details": {"errno": 0},
  "is_error": false
}
```

`bash` 参数只包含 `command` 和可选 `timeout`。首版不支持后台任务。

## session.seal

参数只包含 `session_id`。服务端冻结 current 并返回：

```json
{
  "state": "sealed",
  "manifest": "/README.md ...\n",
  "manifest_sha256": "64 lowercase hexadecimal characters",
  "change_count": 1
}
```

## session.commit

```json
{"session_id":"session-1","manifest_sha256":"the exact sealed digest"}
```

服务端必须核对摘要，成功结果必须是 `{"ok":true}`。只有 Broker 控制器可以执行；
Agent Task 内的 Worker 没有此权限。

## session.rollback / abort / end

参数只包含 `session_id`，成功结果均为 `{"ok":true}`。

- `rollback`：恢复已经提交的修改；冲突时返回 `EBUSY`。
- `abort`：丢弃未提交修改，不改变 lower workspace。
- `end`：结束 Agent Task 并回收其进程和资源，不隐式 Commit。

## 参考实现

`x-kernel/uapps/agent-broker` 的 `agent-broker-server` 实现本协议，默认监听 guest
`0.0.0.0:5555`；`make run HOSTFWD_PORT=61005` 对应主机 `127.0.0.1:61005`。
服务串行处理连接，最多保留 16 个会话，请求上限 2 MiB。`grep` / `find` 首版使用子串匹配。
