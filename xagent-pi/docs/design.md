# xagent-pi 设计

## 模块

- `protocol`：与 Pi 无关的 JSON-RPC 数据契约；
- `transport`：同步、可替换的 Broker 传输；TCP 每次调用独立连接；
- `broker`：会话、工具和事务的强类型客户端；
- `tools`：Pi `Tool` 适配器与不含本地实现的 `ToolFactory`；
- `session`：Pi 生命周期、远程会话创建、确定性越权探测、撤销一幕、脚本化规划器、Seal 和资源清理；
- `ctl`：`xagent-pi ctl`，审批层调 Broker 的入口（grant、revoke-call、revoke、status、audit）；
- `approval`：打包审批插件、`--approval-demo` 的脚本和效果核对；
- `scripted_model`：本地 OpenAI 兼容端点，按脚本返回工具调用，让 Pi 真实的 agent loop 不需要模型凭据；
- `main`：演示的人工控制部分（Commit、Abort、演示 Rollback），以及第 5 幕的人工确认。

## 调用关系

```text
pi provider → AgentSession → RemoteTool → BrokerTransport
                                         → guest tool.call
xagent-pi → session.seal → human → session.commit
```

工具执行通过 `spawn_blocking_io` 离开 Pi 异步执行线程。默认 `Tool` effect 为 write，
因此首版调用按串行 barrier 调度；TCP 客户端本身仍支持并发请求。

## 五幕演示

`--demo` 前四幕在同一个会话里依次展示，第 5 幕另开会话：

1. **Identity**：打印内核对任务的描述；Agent 完成任务；确定性越权探测（shell 里 `cat /etc/passwd`、`nc 10.0.2.2 80`，绕过工具自己的路径检查，由内核拒绝）
   必须被拒绝；打印本任务新增的内核审计记录；
2. **Revocation**：撤销前列出工作区成功 → `session.revoke` → 内核状态必须报告 `revoked` →
   同一列目录和一次新写入都必须以 `Permission denied` 失败 → 打印 `revoke` 与拒绝的审计记录；
3. **Transaction**：Seal，打印 manifest 与摘要；撤销前暂存的改动仍在；
4. **Human Control**：人工确认 Commit，可选 Rollback，最后 End；
5. **Undo a mistake**（`session::run_mistake_act`）：误删撤回。真实工作区只通过新会话观察：每个会话创建时
   快照 lower，所以新会话看到的是盘上的状态，不是误删会话的暂存视图。流程是指纹（`find | sha256sum`）→
   新会话注入 `rm -rf -- *` → Seal，清单里的删除打印为 `[delete]` → 人工确认 Commit → 新会话必须看到 0 个文件 →
   人工确认 Rollback → 新会话的指纹必须与误删前逐个相同。任何一步不符都 fail closed；人拒绝提交时
   改为 Abort，并核对工作区未变。

每个探测都要求"失败且带预期的拒绝证据"，否则 Abort 并以非零退出。

`--scripted` 用固定的工具调用序列（`ls`、`read README.md`、`write DEMO.md`）代替模型，用于没有模型
凭据时复现内核侧行为；输出里会明确打印 `scripted: ... no model involved`，不能当作模型演示。

## 失败处理

Pi 创建、提示或 Seal 失败时，客户端尽力 Abort 和 End。传输错误会作为
`is_error=true` 的工具结果返回给模型，但不会被视为内核拒绝。Commit 必须使用 Seal
返回的原始摘要，不能重新由主机计算 manifest。

## Guest 服务端

`x-kernel/uapps/agent-broker` 已实现 JSON-RPC 服务和每会话 Worker。Broker 持有 task/txn
控制 fd；Worker 由 `agent_fork` 创建并关闭控制 fd，只接收工具 IPC。TCP accept loop 当前串行，
客户端并发连接会被依次处理。

## 审批层

```text
pi provider → AgentSession ─ tool_call 事件 → 审批插件 ─ pi.exec → xagent-pi ctl grant → session.grant
                           → RemoteTool → tool.call（Broker 在这次调用的任务里执行）
                           ─ tool_result 事件 → 审批插件 → xagent-pi ctl revoke-call → call.revoke
```

插件只看得到调用的样子，给出的是清单；执行和拦截都在内核。插件判断宽了，清单也只能比会话窄；
判断窄了，调用被内核拒绝。

## 后续

- 带双向认证的 vsock 传输；
- bash 流式输出和取消；
- tool call 幂等、会话恢复和断线清理；
- 事务审计事件到 Pi UI 的映射（当前只在 `--demo` 里以文本打印）；
- 第二个 Agent 适配器，用于验证协议与 Pi 解耦。
