# X-AgentOS Pi Broker Protocol 0.3

0.3 相对 0.2 新增 `session.grant`、`call.revoke`，`session.audit` 多返回 `calls`，`protocol_version` 改为 `3`。
0.2 相对 0.1 新增 `session.revoke`、`session.status`、`session.audit`。
两端须同时升级：服务端只接受自己的版本。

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
  "protocol_version": 3,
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

## session.revoke

参数只包含 `session_id`，成功结果为 `{"ok":true}`。服务端对会话的 Agent Task 执行内核撤销
（`agent_ctl` 的 `TASK_REVOKE`）：

- Worker 进程**不被杀死**，transaction 保持打开，控制器仍可 Seal、Commit、Abort、End；
- 此后 Worker 的新获取（open、connect、fork…）和对已持有描述符、共享映射的使用都返回 `EACCES`，
  所以撤销后的工具调用以 `is_error=true` 返回；
- 撤销不可逆，重复撤销无副作用。

## session.status

参数只包含 `session_id`。结果是内核对该任务的原文描述，客户端不应解析除 `revoked` 一行以外的字段：

```json
{"status":"id 7\nparent 0\n...\nrevoked\ngrants 3\n  fs.read /workspace\n..."}
```

## session.audit

参数只包含 `session_id`。结果是内核审计环中**行为主体为本会话任务或其每次调用的任务**的记录，每条第一个字段是全局递增序号；
`calls` 是带授权运行过的工具调用到其任务号的映射：

```json
{"entries":["12 task=7 uid=0 agent=- open c0 deny","13 task=9 uid=0 agent=- revoke 0 allow"],
 "calls":{"provider-call-42":9}}
```

## session.grant

审批层在一次工具调用**之前**，规定这次调用能碰什么：

```json
{
  "session_id": "session-1",
  "tool_call_id": "provider-call-42",
  "grant": {"read": ["/workspace"], "write": ["/workspace/notes.md"], "spawn": 8}
}
```

成功结果为 `{"ok":true}`。规则：

- 路径必须是绝对路径，不能含控制字符（换行会夹带清单行）；最多 32 条；`spawn` 省略时为 8，不能为 0；
- 随后同一 `tool_call_id` 的 `tool.call` 不在会话任务里跑，而是在 Broker 的 worker 从会话任务**派生**的任务里跑：
  清单是 `grant` 渲染出的行加上会话的程序映像行（`fs.read <image>`、`fs.exec <identity>`）；会话任务没有的条目由内核直接丢掉，
  所以这次调用只能比会话窄；
- 执行这次调用的进程由 `agent_fork` 直接出生在这个任务里；它留在后台的进程也都在这个任务里；
- `tool.call` 的结果 `details.call_task_id` 是这个任务的编号；
- 没有授权的 `tool.call` 照旧在会话任务里跑；同一调用已经跑过后再授权返回错误；未被使用的授权最多保留 64 条。

## call.revoke

```json
{"session_id":"session-1","tool_call_id":"provider-call-42"}
```

撤销该调用的任务，成功结果为 `{"ok":true,"call_task_id":9}`。会话任务不受影响，之后的调用照常；
该调用留下的进程不被杀，但它们的新获取和已持有对象的使用都返回 `EACCES`。只有带授权运行过的调用能撤销，
否则返回 `ENOENT`。worker 最多保留 64 个调用任务，更早的会被结束（连同其中的进程）。

审计环是固定容量的内存环，旧记录会被覆盖；它是演示与排错用的证据，不是持久审计。

## 参考实现

`x-kernel/uapps/agent-broker` 的 `agent-broker-server` 实现本协议，默认监听 guest
`0.0.0.0:5555`；`make run HOSTFWD_PORT=61005` 对应主机 `127.0.0.1:61005`。
服务串行处理连接，最多保留 16 个会话，请求上限 2 MiB。`grep` / `find` 首版使用子串匹配。
