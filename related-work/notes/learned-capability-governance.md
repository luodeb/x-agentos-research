# Beyond Static Sandboxing: Learned Capability Governance for Autonomous AI Agents（AgentWarden）

- **arXiv**：[2604.11839](https://arxiv.org/abs/2604.11839)（2026-04，v2），13 页；投稿 NeurIPS 2026 Agent Safety Workshop
- **作者**：Bronislav Sidik, Lior Rokach（本-古里安大学）
- **代码**：<https://github.com/sidikbro/agentwarden-core/>（数据需要申请）
- **分类**：E · 应用层能力（学习式最小权限）
- **PDF**：[`../papers/learned-capability-governance/paper.pdf`](../papers/learned-capability-governance/paper.pdf)
- 注意：和 ContractWarden 团队的 Agent-Warden 不是同一个系统。这篇论文的不同版本里，系统名也不一致。

## 做了什么

论文提出“**能力过度供给**”问题：OpenClaw 这类 runtime 默认把所有工具暴露给每一个会话，做摘要的任务也能执行 shell、派生子 agent、访问凭据，论文估计过度供给达到 15 倍。框架分三层：

- **L1 Capability Governor**：按会话决定 agent 能“看到”哪些工具；
- **L2 RL 学习策略**：用 PPO 在审计日志上学出每类任务的最小可用工具集；
- **L3 Safety Router**：每次工具调用前，用规则加微调的 LLM 分类器拦截。

## 创新点

- 把最小权限的划定**看成一个学习问题**。
- 提出 Skill Economy Ratio（SER）指标。

## 优势

- 摘要类任务的工具减少 73%，危险工具被 100% 移除。
- 在 AgentDojo（97 个任务、949 个注入用例）上对工具调用攻击覆盖 100%，正常任务效用 89.7%，只比不设防低 1.0 个百分点。

## 不足

- **作者自己承认的问题很多**：SER = 1.0 是合成训练环境造成的假象；两个 PPO checkpoint 在生产测试中都**塌缩了**；真实评测只有 20 个任务。
- 中间件路线，和 agent 处在同一个信任边界内；用 LLM 分类器做决策，结论不确定。

## 与 X-AgentOS 的关系

- 关系弱。它的“能力过度供给”数据可以作为动机引用，说明需要按任务收窄权限。
- 它的 L1“控制 agent 能看到哪些工具”，和 Lingering Authority 的“暴露给 planner 的接口就是安全状态”是同一个观点。
