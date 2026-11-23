# xagent-pi

`xagent-pi` 将 [pi_agent_rust](https://github.com/Dicklesworthstone/pi_agent_rust)
的模型与对话能力接到 X-AgentOS Broker。Pi 负责规划；文件和进程工具全部在远端
Agent Task 中执行；文件修改经 Seal 预览后，由人决定 Commit、Abort 或 Rollback。

## 当前范围

- 使用 pi-rs 稳定 SDK 和精确发布版本，不 fork pi-rs；
- 自定义 `ToolFactory`，只注册 Broker 远程工具；
- `read / ls / grep / find / write / edit / bash` 工具转发；
- 可用 `--no-bash` 移除进程执行能力；
- 一次 TCP 连接对应一个 JSON-RPC 请求，支持并发工具调用；
- 创建任务时固定 `network=false`、`transaction=true`；
- Agent 完成后自动 Seal，打印 manifest 和 SHA-256；
- 默认等待人工输入后 Commit，拒绝或 EOF 则 Abort；
- `--rollback` 可在提交后立即验证恢复路径。

本目录实现 **Pi 主机端和线协议**。配套 guest 服务
`x-kernel/uapps/agent-broker` 已实现，工具在真实内核 Agent Task 和 Transaction 中执行。

## 构建

```bash
cd xagent-pi
cargo build
cargo test
```

依赖固定到 crates.io 的 `pi_agent_rust =0.8.0`，工具链固定为
`nightly-2026-08-31`。Pi 的 provider、model 和凭据配置
沿用其 SDK 规则，也可以用命令行覆盖。

使用本机 `~/.pi/agent` 中的自定义 OpenAI-compatible provider 时，0.8.0
需要在 `models.json` 的 provider 配置里显式设置 `"authHeader": true`，否则请求不会
携带 `Authorization`。例如本机可使用 `--provider ai-debin --model pi-agent`；凭据仍从
`auth.json` 读取，也可通过 `XAGENT_API_KEY` 覆盖。若用 `PI_CODING_AGENT_DIR` 指向临时
配置目录，应使用 canonical 路径：SDK 的凭据安全检查会拒绝经过符号链接的父目录。

## 运行

在 `x-kernel` 目录安装并启动配套 Broker：

```bash
make uapps UAPPS=agent-broker
make run HOSTFWD_PORT=61005
```

然后在主机设置连接和模型参数：

```bash
export XAGENT_BROKER=127.0.0.1:61005
export XAGENT_BROKER_TOKEN='development-token'
# 也可使用 Pi 已有的 provider 配置。
export XAGENT_API_KEY='...'

xagent-pi \
  --workspace /workspace \
  --provider openai \
  --model gpt-5 \
  '检查这个 Rust 项目并修复问题；不要访问工作区外的文件'
```

Agent 停止后：

```text
[identity] session=session-1 task=7 transaction=2
[tool:start] read {"path":"src/lib.rs"}
[tool:end] read is_error=false
[preview] state=sealed changes=1
[preview] sha256=...
Commit these changes? [y/N]
```

输入 `y` 才提交，其他回答和 EOF 都会 Abort。自动提交和立即回滚仅用于脚本化演示：

```bash
xagent-pi --yes --rollback --workspace /workspace '将 README 的标题改为 X-AgentOS'
```

## 三幕终端演示

`--demo` 在同一个 Agent Task 中串联 Identity、Transaction 和人工控制，不需要 Niri：

1. **Identity**：Pi 完成正常任务，随后测试客户端直接读取 `/etc/passwd` 并连接
   `10.0.2.2:80`；两次请求都必须被拒绝，否则演示 fail closed 并 Abort；
2. **Transaction**：Seal 并打印 staged manifest、变更数和 SHA-256，等待人工确认；
3. **Human Control**：确认后 Commit，再选择是否 Rollback，最后 End 回收任务。

越权请求由测试客户端确定性地发送，不依赖模型配合犯错。除了检查 `is_error`，
还会匹配预期的拒绝文本，避免把命令不存在或重定向失败误报为网络隔离。guest 串口中的
Broker 日志会同步打印内核审计，可与主机终端并排展示。

```bash
xagent-pi --demo \
  --workspace /workspace \
  --provider ai-debin --model pi-agent \
  '读取项目并创建一个 DEMO.md，说明这个项目的工作区隔离和事务提交'
```

完全脚本化时使用 `--demo --yes --rollback`；不加 `--yes` 才能展示人工确认点。

## 强制边界

- 注册表没有原生 `read/write/edit/bash`，模型不能经同名工具落到主机文件系统。
- 不加载项目上下文文件、显式扩展、MCP、subagent 或后台任务。
- Broker 是能力边界；工具参数检查和最终授权必须在 guest/内核侧重新执行。
- Pi 不持有 task fd 或 txn fd，只持有远端 `session_id`，不能自行提交。
- TCP 是首个开发传输，token 不是完整的生产认证方案；部署时应使用带双方
  身份认证的 vsock 或等价通道。
- 主机上的 Pi 控制面仍需模型 API 网络；`network=false` 约束的是 guest Worker。

## Guest 验证

配套 Broker 已在真实 QEMU 中通过 create、七类工具、Seal、错误摘要拒绝、Commit、Rollback、
Abort、End、错误 token、越界读取拒绝和网络拒绝验证。完整安装与参数说明见
`x-kernel/uapps/agent-broker/README.md`。

真实 `ai-debin/pi-agent` 端到端也已验证：模型仅调用一次远程 `write` 创建
`/workspace/pi-e2e.txt`，随后 Seal 得到一项变更，Commit 成功，Rollback 恢复工作区。
