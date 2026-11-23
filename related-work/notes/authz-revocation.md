# Authorization Revocation for Long-Running AI Agents: Root-Scoped Quiescence under Delegation and Asynchronous Execution

- **arXiv**：[2609.21284](https://arxiv.org/abs/2609.21284)（2026-09，cs.PL），39 页，附完整证明
- **作者**：Genliang Zhu, Chu Wang（Accentrust、Georgia Tech、UIUC）
- **分类**：A · 撤销（分布式协议与形式化）
- **PDF**：[`../papers/authz-revocation/paper.pdf`](../papers/authz-revocation/paper.pdf)

## 做了什么

长时间运行的 agent 会通过凭据、委托出去的子任务、队列、回调、预约和服务方侧的操作“活得比发起它的进程更久”。取消请求、进程退出、凭据吊销都关不干净这些载体。论文定义了**以根为范围的授权静默**（root-scoped authorization quiescence），并给出协议：

1. 对一个根做线性化的切割（root cut），写入一次持久的根纪元（root-epoch）迁移，冻结新的授权签发；
2. 在受保护的接收端（sink）设纪元栅栏，阻断旧纪元的请求；
3. 用“权威—义务图”跟踪持久载体；
4. 各服务方给出本地的边界证书，再组合成全局的割集（cutset）；
5. 用通道令牌核对跨服务方传递的工作。

## 创新点

- **“停止 agent 是授权问题，不等于关掉发起它的进程。”**
- 用极小充分根集组成的反链（antichain）表示“替代授权”和“合取授权”，允许把工作**精确地重新绑定**到一个当前仍然独立充分的授权上，而不是一刀切。
- 证明了六条性质：切割后签发方不再扩张、投影是 support-sound 的、在通道守恒下组合可靠、保留独立的授权支持、与合并顺序无关、崩溃和重放后稳定。

## 优势

- 形式化程度高，有独立实现的检查器：17/17 条 trace 全部通过，44/44 个回归全部被拒绝。
- 用实验区分了几类做法：只取消、只切割的执行都会接受迟到的效果；“切割 + 栅栏”的执行会拒绝。

## 不足

- 评测是一套不依赖具体服务方的测试，没有接入真实的 agent 系统。
- 证书只保证在给定清单（manifest）内、相对于某个根的静默，不保证全局空闲、回滚或业务完成。
- 很重，工程落地成本高。

## 与 X-AgentOS 的关系

- **X-AgentOS 的 `end` 等于“撤销 + 对子树 SIGKILL”，只覆盖单机内核里的进程载体。** 这篇论文指出，真正的 agent 还会通过远端任务、凭据、定时器继续造成效果。这是 X-AgentOS 威胁模型里**应当明确声明不覆盖**的部分（可以放在混淆代理和持久载体那一节）。
- 概念上相通：X-AgentOS 的 `is_revoked()` 先于一切授权检查，相当于在本地执行点上设了一道“纪元栅栏”。
