# 同行工作调研：Agent 的 OS 级隔离、能力与事务

> 调研时间：2026-11-22
> 范围：2024-03 至 2026-11 公开的 31 篇论文和预印本，都是与“为 AI agent 提供 OS 级的身份、能力、资源、事务和审计”直接相关的工作。
> 方法：逐篇阅读摘要、贡献、设计、评测、局限和结论（不是逐字精读全文）。每篇的笔记都单独成文，并写明它与 X-AgentOS 的关系。

## 目录结构

```text
related-work/
├── README.md        ← 本文件：总览、对比矩阵、结论与建议
├── sources.tsv      ← 下载清单（slug、分类、arXiv ID、URL）
├── namespace-mutation.md ← 专题：删除、改名、新建、改属性这类不经过 open 的调用，别人怎么管
├── notes/           ← 每篇一份笔记：做了什么 / 创新点 / 优势 / 不足 / 与 X-AgentOS 的关系
└── papers/<slug>/   ← 原文 paper.pdf（以及由它生成的 paper.txt）
```

重新生成文本，用于 grep：

```bash
cd related-work/papers && for d in */; do pdftotext "$d/paper.pdf" "$d/paper.txt"; done
```

---

## 一、总览

“威胁度”指这项工作对 X-AgentOS 新颖性主张的冲击程度：**高** = 审稿人一定会拿来对比，必须正面回应；**中** = 需要在相关工作中区分清楚；**低** = 只作为背景引用。

### A · 内核层强制（Linux 上，用 eBPF、LSM、Landlock、seccomp）

| 论文 | 团队 | 时间 / 状态 | 一句话 | 威胁度 |
|---|---|---|---|---|
| [ContractWarden](notes/contractwarden.md) | Cui 等 | 2026-09，投 IEEE | 用 eBPF LSM 强制执行人批准的资产合同；exec 前绑定；`no_egress` 沿进程、文件、IPC 单调传播 | **高** |
| [ActPlane](notes/actplane.md) | UCSC、eunomia-bpf、阿里 | 2026-06 | agent 自己写 IFC DSL，编译成 eBPF 在内核执行；开销 1.9–8.4% | **高** |
| [Sandlock](notes/sandlock.md) | Cong Wang（内核开发者） | AgenticOS@ASPLOS'26 | 非特权沙箱：Landlock + seccomp 管静态策略，`pidfd_getfd` 做对 TOCTOU 安全的动态策略，还有 COW 工作区 | **高** |
| [Agent-Warden](notes/agent-warden.md) | Cui 等 | IEEE TPS 2026 | 用 eBPF 跟踪进程和文件之间的因果溯源 | 中 |
| [AgentSight](notes/agentsight.md) | eunomia-bpf | 2025-08 | TLS uprobe 加内核事件做“边界追踪”，只观测 | 低 |
| [Lingering Authority](notes/lingering-authority.md) | 单作者 | 2026-06 | 能力有生命周期，阶段关闭即撤销（在工具接口层） | 中 |
| [Authz Revocation](notes/authz-revocation.md) | Accentrust、GT、UIUC | 2026-09 | 跨服务方的根范围撤销协议，附形式化证明 | 低 |
| [Agent Is the Adversary](notes/agent-is-adversary.md) | 单作者 | 2026-04 | 从模型逃逸事件推导出 5 条遏制要求（立场论文） | 低 |

### B · Agent OS 架构

| 论文 | 团队 | 时间 / 状态 | 一句话 | 威胁度 |
|---|---|---|---|---|
| [**Agate**](notes/agate.md) | **华为** | AgenticOS@SOSP'26 | **AArch64 能力微内核；子树撤销；Image 能力绑定 ELF 的 SHA-256** | **高（撞车最严重）** |
| [Agent libOS](notes/agent-libos.md) | 单作者 | 2026-06 | 用户态 library OS：Task Authority 上限 + 有类型的能力 + 层级额度 + IFC | **高（概念最像）** |
| [AgentKernel](notes/agentkernel.md) | DeepKernel Lab | 2026-08 | 四根支柱（身份、感知、认知、执行）的安全优先 agent OS，只有设计 | 中 |
| [AaOS](notes/aaos.md) | Li 等 | 2026-10 | 把 agent 当作 OS 分析：116 个机制里缺 65 个；在 3 款 CLI 上做了 13 个实验 | 低（**极好的动机**） |
| [AIOS](notes/aios.md) | Rutgers | COLM 2025 | 开山之作；“内核”是用户态的 LLM 资源调度器 | 低 |
| [IntentOS](notes/intentos.md) | **上海交大 IPADS** | 2026-08 | 让 LLM 编排内核的 micro-syscall（“LLM 进内核”路线） | 低（方向相反） |
| [AgenticOS（意图）](notes/agenticos-intent.md) | Zhao 等 | 2026-06 | 把 OS 重构成“意图过滤器”，纯概念 | 低 |
| [Quine](notes/quine.md) | 单作者 | 2026-03 | agent 就是 POSIX 进程，身份等于 PID | 低（**好的反面动机**） |

### C · 事务与回滚

| 论文 | 团队 | 时间 / 状态 | 一句话 | 威胁度 |
|---|---|---|---|---|
| [Cordon](notes/cordon.md) | **清华** | EuroSys'27 | 语义事务：意图、血缘、影子状态、效果发件箱一起提交或回滚 | **中高** |
| [DeltaBox](notes/deltabox.md) | **上海交大 IPADS** | **ATC 2026** | 差量 checkpoint/restore：overlayfs 换层 + 模板 fork，回滚约 1.86 ms | 中 |
| [Crab](notes/crab.md) | HKUST | 2026-04 | 按 OS 可见效果决定 checkpoint 时机 | 低 |
| [NaSh](notes/nash.md) | Kallas 等 | 2025-06 | 自然语言 shell：overlay → 效果摘要 → 人工提交 | 中（交互模式先驱） |
| [Fault-Tolerant Sandboxing](notes/fault-tolerant-sandboxing.md) | 单作者 | 2025-12 | 拦截 + 快照回滚，分量轻 | 低 |

### D · 审计与溯源

| 论文 | 团队 | 时间 | 一句话 | 威胁度 |
|---|---|---|---|---|
| [Right to History](notes/right-to-history.md) | 独立研究者 | 2026-02 | Rust 写的“主权内核”：Merkle 审计 + 能力 + 能量额度 | 低 |
| [Notarized Agents](notes/notarized-agents.md) | 单作者 | 2026-06 | 接收方签发的回执 + 透明日志 | 低 |

### E · 应用层能力与信息流控制

| 论文 | 团队 | 时间 / 状态 | 一句话 | 威胁度 |
|---|---|---|---|---|
| [CaMeL](notes/camel.md) | Google / DeepMind / ETH | 2025-03 | 双 LLM + 解释器 + 值级能力；AgentDojo 上以可证明安全完成 77% 任务 | 低（互补） |
| [FIDES](notes/fides.md) | Microsoft | 2025-05 | 形式化的 IFC planner，同时跟踪机密性和完整性标签 | 低（互补） |
| [Progent](notes/progent.md) | Berkeley 等 | 2025-04 | 工具级权限 DSL；AgentDojo 攻击成功率从 39.9% 降到 1.0% | 低（互补） |
| [Learned Capability Governance](notes/learned-capability-governance.md) | BGU | 2026-04 | 用 PPO 学出最小工具集 | 低 |

### F · 综述与测量

| 论文 | 团队 | 一句话 |
|---|---|---|
| [guardscope](notes/guardscope.md) | Vulcan / 庆应 | **用内核真值测量运行时控制的覆盖率**；ActPlane 有 8 个动作被绕过。**可以直接拿来评测 X-AgentOS** |
| [Systems Security Foundations](notes/surveys.md#1-systems-security-foundations-for-agentic-computing) | Google、UCSD、UW 等 | 从系统安全视角给出 agent 安全的问题清单 |
| [Towards an Agent OS](notes/surveys.md#2-towards-an-agent-operating-system--lessons-from-classical-and-cloud-os) | IBM | 主张走 POSIX 和 K8s 的路：先提炼抽象，再收敛 |
| [Securing Agents Like OS](notes/surveys.md#3-toward-securing-ai-agents-like-operating-systems) | TU Berlin、MPI-SP | 用 OS 安全作框架分析 agent 攻击面（但把 runtime 比作内核） |

---

## 二、横向对比矩阵

这张表只比较“想在 OS 层给 agent 任务划边界”的系统，以及几个代表性的上层工作。

图例：✅ 有　◐ 部分　❌ 无　— 不适用

| 维度 | **X-AgentOS** | Agate | ContractWarden | ActPlane | Sandlock | Agent libOS | AgentKernel | Cordon | DeltaBox |
|---|---|---|---|---|---|---|---|---|---|
| 在哪一层强制 | **宏内核执行点** | 微内核 | eBPF LSM | eBPF | Landlock + seccomp | 用户态 runtime | 语义层 + eBPF | 用户态 runtime | OS（overlay + CRIU） |
| 能跑现有 Linux 程序 | ✅（Linux ABI） | ❌ | ✅ | ✅ | ✅ | ◐ | ◐ | ◐ | ✅ |
| 任务身份是一等对象 | ✅ | ✅（能力） | ◐（位图 + local storage） | ◐（标签） | ❌ | ✅（用户态） | ✅（签名） | ◐ | ❌ |
| 创建时绑定，没有事后窗口 | ✅ | ✅ | ✅ | ✅ | ✅ | — | ◐ | — | — |
| 派生只能收窄 | ✅ | ✅ | ✅ | ✅（只增不减） | ✅（Landlock） | ✅ | ✅ | — | — |
| **从外部撤销** | ✅ | ✅（子树） | ❌ | ❌ | ❌ | ◐ | ◐ | — | — |
| 按对象 / inode 授权 | ✅ | ✅（能力） | ✅ | ◐（路径 glob） | ✅ | ◐ | ❌ | — | — |
| **exec 按内容哈希** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | — | — |
| **子树资源额度** | ✅（进程、内存） | ❌ | ❌ | ❌ | ❌ | ✅（用户态） | ❌ | — | — |
| 网络按字面地址 | ✅ | — | ◐ | ✅ | ✅（含 HTTP ACL） | ◐ | ◐ | — | — |
| 信息流控制 | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅（血缘） | ❌ |
| 事务 / 回滚 | ◐（memfs 暂存，非原子） | ◐（上下文对象） | ❌ | ❌ | ✅（COW 工作区） | ◐ | ❌ | ✅ | ✅ |
| 人工确认后提交 | ✅（Seal 预览） | ❌ | ✅（确认合同） | ❌ | ◐（dry-run） | ✅ | ◐ | ✅ | ❌ |
| 审计 | ◐（128 条内存环） | ✅（IPC 溯源） | ❌ | ◐ | ❌ | ✅（证据平面） | ✅ | ✅ | ❌ |
| 端到端 agent 实验 | ✅（Pi，QEMU） | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ | ✅ | ✅ |
| **安全评测** | ◐（对照实验 3 例） | ❌ | ✅（570 次运行） | ✅（361 个任务） | ❌ | ✅（33 个任务） | ❌ | ✅ | — |
| **性能开销数据** | **❌** | ❌ | ✅ | ✅ | ✅ | ◐ | ❌ | ✅ | ✅ |

---

## 三、格局判断

1. **这个方向在 2026 年已经变成热点赛道。** 有了专门的会议（AgenticOS workshop 在 ASPLOS'26 和 SOSP'26 各办一届，NeurIPS'26 也有一个），顶会也开始接收（DeltaBox 进了 ATC'26，Cordon 标注的是 EuroSys'27）。国内的强队已经入场：上海交大 IPADS（IntentOS、DeltaBox）、清华（Cordon）、华为（Agate）。
2. **“Linux 上做内核层强制”这条路已经被 eBPF 路线占满。** ContractWarden、ActPlane、Sandlock、Agent-Warden 都在原生 Linux 上实现了“exec 前绑定”“单调收窄”“按对象而不是按 PID 判定”，而且有安全评测和开销数据。**X-AgentOS 不能再把这几点当作核心创新。**
3. **同时做到“真正的 OS 内核 + 一等任务对象 + 有实现”的只有两家：Agate 和 X-AgentOS。** Agate 走微内核路线，不兼容现有程序，只有单元测试；X-AgentOS 走 Linux ABI 兼容的宏内核路线，并且端到端跑通了。**这是 X-AgentOS 现在最清晰的差异点。**
4. **多数“Agent OS”论文的“内核”其实是用户态 runtime**，包括 AIOS、Agent libOS、AgentKernel、PunkGo，也包括 “Securing Agents Like OS” 的类比层级。它们自己都承认，agent 绕过类型边界直接调用系统调用时就管不住。这正是 X-AgentOS 可以强调的定位：**把这些 runtime 的准入模型下沉到内核执行点。**
5. **事务和回滚已经有很强的已发表工作**（DeltaBox 偏性能，Cordon 偏语义）。X-AgentOS 的 Transaction 还没做完，**不宜作为主要卖点**，而应定位为“内核任务对象 + 人工确认”这一完整闭环的组成部分。
6. **信息流控制是 X-AgentOS 明显的空白**：ContractWarden、ActPlane、FIDES、Agent libOS 都有。需要在论文里说明这是有意的取舍（内核只裁决访问），或者列入未来工作。

## 四、调研之后 X-AgentOS 还剩下的独特点

按从强到弱排序：

1. **在 Linux ABI 兼容的宏内核里，把 agent 任务做成一等对象。** Agent 在任务里执行的现有程序（bash、busybox）不用修改就能运行在任务边界内；需要新写的是控制面（guest 里调 `agent_ctl` 的 Broker，以及把 Pi 的工具调用转发过去的 xagent-pi 适配层）。Agate 需要重写软件栈，eBPF 方案没有统一的对象。
2. **四种机制在同一个对象上组合，并且原子地一致**：外部撤销（撤销状态先于一切授权检查）、exec 按内容哈希、子树额度（用量每次从活进程现算）、namespace bundle。在对比矩阵里，没有第二个系统同时具备这四项。Agate 有撤销和哈希，但没有额度；eBPF 方案一项都没有。
3. **“内核只裁决自己能核实的量”这条边界原则**：拒绝域名、只接受字面地址；内核和 Broker 分离。可以和 IntentOS、AgenticOS 这类“让 OS 理解意图”的路线形成鲜明对比。
4. **完整的端到端闭环**：Pi 规划 → Broker → 内核任务 → Seal 预览 → 人工 Commit 或 Rollback。目前没有一篇论文覆盖了整条链路。

## 五、建议

### 必须补的实验

| 优先级 | 实验 | 来源 | 目的 |
|---|---|---|---|
| P0 | 对照组加入 **Landlock 和 Sandlock** | Sandlock | 现在只测了 seccomp + `CONTINUE`，会被审稿人认为是稻草人 |
| P0 | **用 guardscope 的 15 条动作路径测 X-AgentOS** | guardscope | 和 ActPlane（8 个被绕过）放在同一张表里，证明 X-AgentOS 没有被绕过的路径 |
| P0 | **性能开销**（系统调用微基准 + 真实 agent 工作负载） | ActPlane、ContractWarden | 对比表里所有同类工作都有这项，X-AgentOS 是空白 |
| P1 | 在 X-AgentOS 上复测 **AaOS 的 13 个实验** | AaOS | 直接证明 X-AgentOS 补上了哪几个缺失机制 |
| P1 | 拿 ContractWarden 的 19 项安全属性逐项对照 | ContractWarden | 正面对比最直接的竞品 |
| P2 | 对抗评测集：SandboxEscapeBench（arXiv 2603.02277） | Agent Is the Adversary | 引入“agent 本身就是对手”的威胁模型 |

### 可借鉴的设计

- 拒绝时返回语义化反馈（ActPlane）；
- 跨文件和 IPC 的 `no_egress` 传播（ContractWarden）；
- 按能力条目设置生命周期和撤销（Lingering Authority）；
- “证据不授予权限”，以及 prepare → dispatch → settle 的外部效果协议（Agent libOS）；
- 用效果发件箱处理外部效果（Cordon）；
- overlay 换层实现原子提交（DeltaBox）；
- 用 Merkle 日志持久化审计（Right to History）。

### 论文写法

- 学习 Agate 对 Linux 基线的论证方式：**不说“Linux 做不到”，只主张几条结构性差异**，例如撤销按构造组合、单一对象原子一致、创建时绑定、没有环境权限。
- 用 Quine（PID 作为身份的问题）和 AaOS（子 agent 继承父权限、task id 指向包装层）作为动机。
- 威胁模型里明确写出不覆盖的部分：跨服务方的持久载体（Authz Revocation）、混淆代理、信息流。

## 六、没有纳入的内容

- **经典先行工作**没有下载，但写论文时必须引用：Capsicum（USENIX Sec'10）、KeyKOS/EROS、seL4、Landlock（Linux 5.13+）、TxOS（SOSP'09）、IMA/EVM、CamFlow 和 PASS（溯源）、Plan 9（每进程独立的 namespace）。
- SandboxEscapeBench（arXiv 2603.02277）、2606.26479（针对 Progent 等工作的自适应攻击评测）这类评测资源，可以按需补充下载。
- 所有结论都来自对论文自述内容的阅读，**没有复现任何一项实验数据**。
