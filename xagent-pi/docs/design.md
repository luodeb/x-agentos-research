# xagent-pi 设计

## 模块

- `protocol`：与 Pi 无关的 JSON-RPC 数据契约；
- `transport`：同步、可替换的 Broker 传输；TCP 每次调用独立连接；
- `broker`：会话、工具和事务的强类型客户端；
- `tools`：Pi `Tool` 适配器与不含本地实现的 `ToolFactory`；
- `session`：Pi 生命周期、远程会话创建、确定性越权探测、Seal 和资源清理；
- `main`：三幕演示、人工确认、Commit、Abort 和演示 Rollback。

## 调用关系

```text
pi provider → AgentSession → RemoteTool → BrokerTransport
                                         → guest tool.call
xagent-pi → session.seal → human → session.commit
```

工具执行通过 `spawn_blocking_io` 离开 Pi 异步执行线程。默认 `Tool` effect 为 write，
因此首版调用按串行 barrier 调度；TCP 客户端本身仍支持并发请求。

## 失败处理

Pi 创建、提示或 Seal 失败时，客户端尽力 Abort 和 End。传输错误会作为
`is_error=true` 的工具结果返回给模型，但不会被视为内核拒绝。Commit 必须使用 Seal
返回的原始摘要，不能重新由主机计算 manifest。

## Guest 服务端

`x-kernel/uapps/agent-broker` 已实现 JSON-RPC 服务和每会话 Worker。Broker 持有 task/txn
控制 fd；Worker 由 `agent_fork` 创建并关闭控制 fd，只接收工具 IPC。TCP accept loop 当前串行，
客户端并发连接会被依次处理。

## 后续

- 带双向认证的 vsock 传输；
- bash 流式输出和取消；
- tool call 幂等、会话恢复和断线清理；
- 事务审计事件到 Pi UI 的映射；
- 第二个 Agent 适配器，用于验证协议与 Pi 解耦。
