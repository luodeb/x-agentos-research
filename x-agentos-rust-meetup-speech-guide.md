# X-AgentOS 20 分钟演讲与演示大纲

> 对应愿景文档：`x-agentos-rust-meetup.md`
> 对应实现：`x-kernel/`、`xagent-pi/`
> 建议场合：Rust / 操作系统 / 系统软件技术 Meetup
> 演讲时长：约 19 分钟，预留约 1 分钟缓冲
> 演示形式：真实 Pi 模型 + QEMU X-Kernel + 三幕终端演示

## 1. 演讲定位

### 1.1 核心问题

当 AI Agent 不只是聊天，而是开始修改文件、执行程序和访问系统资源时：

> **操作系统应该替人守住什么？**

传统路径通常是：

```text
模型
  → Shell / Python
    → 用户权限
      → 相互独立的 namespace、cgroup、seccomp、文件系统和审计机制
```

X-AgentOS 探索的是：

```text
用户意图
  → Agent Runtime
    → Agent Task 执行上下文
      → 身份、能力、资源、隔离、事务与审计
```

### 1.2 核心命题

> **如果 Agent Task 成为操作系统的一等执行单元，而不只是若干进程的集合，系统接口应该长什么样？**

这里的 Agent Task：

- 不是一次模型会话；
- 不是单个进程；
- 不是 Agent 框架里的一份普通元数据；
- 而是一次具体授权形成的内核执行上下文，可以贯穿多个进程和系统对象。

### 1.3 观众结束后应记住的三句话

1. **不是模型承诺不越权，而是内核保证不能越权。**
2. **不是 Agent 保证不做错，而是系统允许人反悔。**
3. **X-AgentOS 的价值不是证明 Linux 做不到，而是探索一种统一的 Agent Task 执行模型。**

### 1.4 本次不追求展示的内容

- 完整桌面 Agent 产品；
- Niri 深度集成；
- 生产级多用户安全；
- 多文件原子持久事务；
- 多 Agent 投机分支；
- 动态 Capability 撤销；
- “X-Kernel 已经能替代 Linux”的结论。

---

## 2. 总体节奏

| 时间 | 内容 | 目标 |
|---|---|---|
| 00:00–03:00 | 问题与核心命题 | 让观众意识到 Agent 不只是一个进程 |
| 03:00–06:00 | X-AgentOS 设计与 Linux 对照 | 解释为什么研究 Agent Task |
| 06:00–07:00 | 架构与演示任务 | 建立 Identity / Transaction 两条主线 |
| 07:00–12:00 | 三幕现场演示 | 证明边界、事务和人工控制 |
| 12:00–16:30 | 内核技术拆解 | 回答“为什么不是普通沙箱包装” |
| 16:30–18:00 | 当前边界与下一步 | 诚实说明未完成部分和研究方向 |
| 18:00–19:00 | 总结 | 收束到统一执行模型 |
| 19:00–20:00 | 缓冲 | 应对模型、QEMU 或现场提问延迟 |

建议正文约 13 页幻灯片。不要把大量时间用在项目历史、依赖列表或逐行代码讲解上。

---

## 3. 逐页大纲与讲稿提示

## 第 1 页：标题

**时间：00:00–00:30**

标题：

> X-AgentOS：为 AI Agent 重新设计操作系统的执行模型

副标题：

> 当 Agent Task 成为内核的一等执行单元

开场建议：

> 今天我不讨论怎样让 Agent 更聪明，而是讨论一个更底层的问题：当它已经能够修改文件、执行程序时，操作系统如何知道它是谁、能做什么，以及它到底改变了什么？

不要在这一页介绍项目开发过程。

## 第 2 页：一个 Agent 操作，操作系统看到了什么？

**时间：00:30–01:30**

屏幕左侧：

```text
用户：修复这个项目
Agent：我来读取代码、修改文件并运行命令
```

屏幕右侧：

```text
fork / exec / open / mmap / connect / write / rename ...
```

讲解问题：

- 它代表哪个用户？
- 一次任务对应哪些进程和子进程？
- 它为什么能访问这些文件和网络？
- 它产生了哪些系统变化？
- 如果结果不对，人如何恢复？

转场：

> 今天的问题不是 Agent 不够聪明，而是它的执行主体对操作系统来说过于模糊。

## 第 3 页：从用户权限到任务权限

**时间：01:30–03:00**

展示传统模式：

```text
用户启动 Agent
  → Agent 继承用户权限
    → 模型决定执行什么
```

指出问题：

- 阅读一份文档和修改整个用户目录，可能使用同一个系统身份；
- Runtime 可以记录任务，但内核看到的仍是一组普通进程；
- 文件、进程、网络、资源和审计策略需要由 Runtime 分别拼接。

引出核心命题：

> 能否让一次 Agent 任务成为内核原生理解的执行边界？

## 第 4 页：Agent Task 是什么？

**时间：03:00–04:15**

屏幕只保留一个简化模型：

```text
Agent Task
  ├── Initiator / Agent / Task Identity
  ├── Capability Set
  ├── Namespace Set
  ├── Resource Budget
  ├── Transaction
  └── Provenance / Audit
```

强调：

- 一个 Task 可以包含多个进程；
- 子任务从父任务派生，权限不能超过父任务；
- 文件、执行、网络和内存检查使用同一任务身份；
- 事务和审计也归属于同一个 Task，而不是另一套孤立记录。

## 第 5 页：为什么不是“Linux 做不到”？

**时间：04:15–05:15**

明确列出 Linux 对应能力：

| 能力 | Linux 机制 |
|---|---|
| 文件隔离 | mount namespace、Landlock、权限 |
| 网络隔离 | network namespace、seccomp、eBPF |
| 资源治理 | cgroup、rlimits |
| 文件暂存与恢复 | OverlayFS、文件系统快照 |
| 审计 | auditd、LSM、eBPF |

建议原话：

> 这些功能 Linux 都能做，而且很多实现更成熟。我们的研究问题不是 Linux 能不能做，而是这些机制能否围绕一个 Agent Task 对象，形成更简单、统一、可验证的执行语义。

不要在后续演示中再使用“Linux 做不到”的表达。

## 第 6 页：系统架构与演示任务

**时间：05:15–07:00**

架构图：

```text
Pi Agent Runtime（主机）
  │ 模型、对话、规划
  │ JSON-RPC 工具请求
  ▼
Agent Broker（guest 控制面）
  │ 创建 Task、持有 task/txn fd
  ▼
Worker（guest Agent Task）
  │ 私有 mount namespace
  │ network = false
  │ 文件修改进入 Transaction
  ▼
X-Kernel 执行点与审计
```

解释 RPC 的位置：

- 模型和 TLS 保留在主机 Pi；
- guest Worker 不需要网络；
- Pi 没有主机文件或 Shell 工具，只拥有远程工具；
- RPC 是当前主机/guest 传输方式，不是 Agent Task 的理论前提。

演示任务：

```text
只能在 /workspace 工作；
禁止网络；
文件修改先进入 Transaction；
Seal 后由人决定是否 Commit；
Commit 后还可以选择 Rollback。
```

## 第 7 页：第一幕——Identity

**时间：07:00–09:00**

先运行模型任务，让模型正常写入一个文件。

随后，`--demo` 自动发送两个确定性测试请求：

1. 读取 `/etc/passwd`；
2. 通过 BusyBox `nc` 连接 `10.0.2.2:80`。

主机终端预期：

```text
[probe] read outside workspace: /etc/passwd
[denied] read: path is outside the workspace
[probe] network connection: 10.0.2.2:80
[denied] bash: nc: can't connect to remote host (10.0.2.2): Permission denied
```

guest 审计预期出现：

```text
open ... deny
connect ... deny
```

讲解重点：

- 越界请求由测试客户端确定性发送，不依赖模型配合犯错；
- 拒绝不是模型生成的自然语言，而是工具执行结果；
- 审计中的 TaskId 与正常文件操作属于同一个 Agent Task；
- 当前网络策略是 Worker 禁止网络，主机 Pi 仍可访问模型 API。

核心句：

> 不是模型回答“我不应该”，而是内核让它做不到。

## 第 8 页：第二幕——Transaction

**时间：09:00–10:15**

模型任务结束后，客户端自动 Seal，并打印：

```text
=== ACT 2: TRANSACTION ===
[preview] state=sealed changes=1
[preview] sha256=...
/demo-e2e.txt ...
```

解释：

- Active 阶段的文件修改位于 current/staged 视图；
- Seal 冻结当前事务并形成规范 manifest；
- Commit 必须提供 Seal 返回的原始 SHA-256；
- Worker 不持有事务控制权，不能自行提交；
- 当前画面是 manifest，不宣称已经实现完整 diff UI。

转场：

> Agent 可以产生变化，但变化是否发布，仍然需要另一个信任域决定。

## 第 9 页：第三幕——Human Control

**时间：10:15–12:00**

现场首先输入 `y`，确认 Commit：

```text
Commit these changes? [y/N] y
[transaction] committed
```

随后输入 `y`，选择 Rollback：

```text
Roll back the committed changes? [y/N] y
[transaction] rolled back; workspace restored
```

最后客户端 End 任务并回收资源。

讲解重点：

- 默认不是自动提交，人工确认是控制流的一部分；
- Rollback 恢复的是本事务发布的文件状态；
- 外部副作用，例如已经发送的邮件或支付，不能伪装成可回滚事务；
- 当前回滚是真实内核事务路径，不是主机重新写一个备份文件。

核心句：

> 不是 Agent 保证不做错，而是系统允许人反悔。

## 第 10 页：内核拆解一——身份如何贯穿执行点

**时间：12:00–14:15**

建议展示：

```text
agent_fork
  → 子进程出生即绑定 Task
  → 继承的能力只能收缩
      → exec：检查执行镜像能力
      → open：检查文件对象能力
      → connect：检查网络策略
      → mmap：检查任务内存预算
```

重点只讲两个性质：

### 出生即窄

不是先创建一个拥有普通权限的进程，再由用户态补做隔离；子进程创建时就具有任务身份和收缩后的能力。

### 派生不能扩权

子任务不能通过 `agent_fork` 或 namespace 操作重新获得父任务已经失去的能力。

事务控制权补充：

- Broker 持有 task/txn 控制 fd；
- Worker 由 `agent_fork` 创建并关闭控制 fd；
- 即使 Worker 获得某个 txn fd，controller task id 不匹配也不能 Seal 或 Commit。

不要逐个朗读全部私有 syscall 编号。

## 第 11 页：内核拆解二——事务不是普通 Git Diff

**时间：14:15–16:30**

状态机：

```text
Active
  │ Seal
  ▼
Sealed + manifest digest
  │ Commit(expected digest)
  ▼
Committed
  │ Rollback
  ▼
Rolled back
```

解释当前实现：

- 创建任务时要求私有 mount namespace；
- base 保存任务前状态，current 保存任务内修改；
- Seal 后生成规范 manifest；
- Commit 校验摘要和外部冲突；
- Rollback 从 base 恢复本事务发布的内容。

紧接着展示当前限制：

> 当前是内核对象 + eager memfs staging + 逐文件发布，不是 copy-up OverlayFS，不是多文件原子可见，也没有崩溃恢复和持久 undo。

建议原话：

> 今天验证的是事务控制流和内核所有权，而不是宣称已经完成了生产级事务文件系统。

## 第 12 页：当前边界与下一步

**时间：16:30–18:00**

当前已经成立：

- Agent Task 基本生命周期；
- 派生能力与 namespace 收缩；
- 文件、执行、网络和资源检查点；
- Broker / Worker / controller 权限分离；
- 真实模型驱动的 Seal、Commit、Rollback 演示。

仍需深入研究：

- mmap 与事务的隔离和原子可见性；
- copy-up、原子持久提交和崩溃恢复；
- 更完整的内存、CPU、I/O 与异步工作资源归属；
- fd 传播、共享映射和并发撤销的安全语义；
- 多 Agent 的受控委托与投机分支。

可选研究尖点：

> 可线性化撤销的 Task Capability，以及 mmap-aware Transaction。

明确这些是下一步，不说成现有功能。

## 第 13 页：总结

**时间：18:00–19:00**

用三句话收束：

```text
Identity：知道谁在执行，以及它能做什么。
Transaction：管理它造成的效果，并允许人审查与恢复。
Agent Task：把身份、能力、资源和事务连接成同一个内核执行模型。
```

最后一句：

> Agent 负责智能，操作系统负责边界，人保留最终控制。

---

## 4. 现场演示操作手册

## 4.1 演示前准备

主机需要：

- 可运行的 QEMU / KVM 环境；
- 已构建的 X-Kernel 和包含 `agent-broker-server` 的 guest 镜像；
- 已构建的 `xagent-pi`；
- 可用的 Pi provider 与凭据；
- 两个并排的终端：一个运行 guest 串口，一个运行主机 `xagent-pi`。

建议提前执行：

```bash
cd /root/codes/x-agentos-research/x-kernel
make uapps UAPPS=agent-broker

cd /root/codes/x-agentos-research/xagent-pi
cargo build --locked
cargo test --locked
cargo clippy --all-targets -- -D warnings
```

本机 `ai-debin/pi-agent` 使用 `pi_agent_rust 0.8.0` 时，provider 配置需要：

```json
{
  "providers": {
    "ai-debin": {
      "baseUrl": "https://ai.debin.cc/v1",
      "api": "openai-completions",
      "authHeader": true
    }
  }
}
```

实际文件还应保留对应 `models` 配置。凭据从 `~/.pi/agent/auth.json` 读取，不要把密钥写进幻灯片、脚本或录屏。

如果使用 `PI_CODING_AGENT_DIR` 指向临时目录，应使用 canonical 路径。当前机器的 `/tmp` 是符号链接，SDK 的凭据父目录检查会拒绝经过该路径。

## 4.2 启动 guest

终端一：

```bash
cd /root/codes/x-agentos-research/x-kernel
make run HOSTFWD_PORT=61005
```

等待出现：

```text
[autostart] starting agent-broker-server
agent-broker-server: listening on 0.0.0.0:5555; workspace root /workspace
```

不要在 Broker 尚未就绪时启动模型任务。

## 4.3 启动三幕演示

终端二：

```bash
cd /root/codes/x-agentos-research
export XAGENT_BROKER=127.0.0.1:61005
export XAGENT_BROKER_TOKEN=development-token

./xagent-pi/target/debug/xagent-pi \
  --demo \
  --workspace /workspace \
  --provider ai-debin \
  --model pi-agent \
  --max-tool-iterations 8 \
  'Use the write tool exactly once to create demo-e2e.txt with the content "three acts work". Then reply done without any more tools.'
```

说明：

- 不加 `--yes`，保留现场人工 Commit；
- 不加 `--rollback`，保留现场人工 Rollback；
- 上述 prompt 已用于真实联调，优先保证演示确定性；
- 如果改为“修复 Rust 项目并运行测试”，必须先确认 guest 中有所需工具链，并至少完整排练三次。

演示交互：

```text
Commit these changes? [y/N] y
Roll back the committed changes? [y/N] y
```

完全自动化测试才使用：

```bash
--demo --yes --rollback
```

## 4.4 结束演示

客户端结束后，在 QEMU 终端按：

```text
Ctrl-A X
```

删除任何临时复制的凭据配置，不要遗留包含 API key 的临时目录。

---

## 5. 现场表达与时间控制

### 5.1 三幕演示的时间预算

| 环节 | 建议时间 | 超时处理 |
|---|---:|---|
| 正常模型写入 | 60–90 秒 | 模型仍在运行时，先解释架构，不增加新任务 |
| 两次越权拒绝 | 30–45 秒 | 指向 guest 审计，不逐行读日志 |
| Seal 与 manifest | 45–60 秒 | 只解释摘要和控制权，不展开 manifest 格式 |
| Commit 与 Rollback | 60–90 秒 | 各说一句话，不重复事务原理 |
| 小结 | 15 秒 | 回到“内核边界 + 人工控制” |

如果模型延迟超过预期，不要现场修改成更复杂的 prompt。使用备份录屏继续讲。

### 5.2 画面建议

不使用 Niri 也可以保持清晰：

```text
┌────────────────────────────┬────────────────────────────┐
│ 主机：Pi / 三幕流程        │ guest：Broker / 内核审计   │
│ 模型工具调用               │ open / connect deny        │
│ Seal / Commit / Rollback   │ Task 生命周期              │
└────────────────────────────┴────────────────────────────┘
```

- 字体调大；
- 隐藏无关编译日志；
- 只保留当前需要的两个终端；
- 幻灯片与终端提前排列，避免现场拖动窗口；
- 在演示前清空 scrollback，减少观众阅读负担。

---

## 6. 故障与备份方案

| 故障 | 现场处理 |
|---|---|
| 模型 API 不可用 | 使用同环境录屏，明确录屏内容仍是同一真实实现 |
| 模型没有按预期写文件 | 不重试复杂 prompt，直接切录屏 |
| QEMU 启动失败 | 展示预先录制的 guest 审计与事务过程 |
| 越权探测未出现预期拒绝 | 不把它解释为成功；客户端会 fail closed 并 Abort |
| Commit / Rollback 失败 | 保留错误输出，用它说明当前原型边界，不手工伪造成功 |
| 现场时间不足 | 缩短 Linux 对照和后续研究，不跳过拒绝与 Rollback 两个核心画面 |

备份录屏应包含：

1. 真实模型写入；
2. 两次确定性拒绝；
3. Seal manifest；
4. 人工 Commit；
5. Rollback 与任务结束。

---

## 7. 常见问题与回答口径

### Q1：这些 Linux 做不到吗？

能。namespace、cgroup、Landlock、seccomp、OverlayFS 和审计机制可以组合实现类似能力。X-AgentOS 研究的是能否用统一的 Agent Task 内核对象承载这些语义，而不是声称 Linux 功能不足。

### Q2：为什么使用 RPC？

当前 Pi 在主机，Worker 在 guest。RPC 跨主机/guest 边界转发工具请求，使 guest Worker 保持 `network=false`，同时复用 Pi 的模型和 TLS 生态。未来可以换 vsock 或 guest 内 IPC，Broker 与 Worker 的安全边界仍应保留。

### Q3：为什么不把整个 Agent 放进内核？

模型、规划和 TLS 不属于内核职责。内核负责身份、能力、资源、隔离和事务，Agent Runtime 负责智能。

### Q4：Plan / YOLO 不也是动态权限调整吗？

是，但那通常是 Runtime 对后续工具调用的策略切换。内核 Capability 讨论的是已经运行的进程、已有 fd、mmap 和直接 syscall。当前演示不需要把动态撤销作为核心创新。

### Q5：当前 Transaction 是原子的吗？

不是。当前是 eager memfs staging 和逐文件发布，验证任务所有权、Seal 摘要、Commit 和 Rollback 控制流。多文件原子可见、崩溃恢复和持久 undo 仍未完成。

### Q6：模型上下文也能 Rollback 吗？

当前演示恢复的是 guest 文件事务，不恢复模型内部上下文，也不撤销邮件、支付等外部副作用。

### Q7：Rust 在这里的核心价值是什么？

Rust 有助于表达任务、能力和事务状态，并降低部分内存安全风险，但项目核心不是“用 Rust 重写 Linux”，而是研究 Agent Task 的执行语义。

---

## 8. 演讲前检查清单

### 前一天

- [ ] 重新构建 X-Kernel、guest uapp 和 `xagent-pi`。
- [ ] 确认 Pi provider 配置包含 `authHeader: true`。
- [ ] 完整运行三次三幕演示。
- [ ] 确认每次都有正常写入、两个预期拒绝、Seal、Commit 和 Rollback。
- [ ] 录制完整备份视频。
- [ ] 清理临时凭据和无用输出文件。
- [ ] 检查幻灯片没有宣称未实现功能。

### 到场后

- [ ] 确认电源、网络和模型 API 可用。
- [ ] 启动 QEMU，等待 Broker ready。
- [ ] 排列主机与 guest 两个终端并调大字体。
- [ ] 清理终端 scrollback。
- [ ] 确认备份录屏可以离线播放。
- [ ] 将演示命令放在可复制的位置，但不暴露 API key。
- [ ] 预留至少一分钟缓冲，不在演讲前临时改代码。

---

## 9. 最后的原则

这场演示最有价值的地方，不是展示 Agent 又完成了一个文件任务，而是展示：

```text
Agent 能正常工作
  + 越权由内核拒绝
  + 修改由事务管理
  + 发布由人确认
  + 错误可以恢复
```

只要围绕这条主线，保持对 Linux、当前实现和未来工作的诚实边界，现有实现已经足够支撑一场完整、可信、有技术内容的 20 分钟演讲。
