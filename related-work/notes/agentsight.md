# AgentSight: System-Level Observability for AI Agents Using eBPF

- **arXiv**：[2508.02736](https://arxiv.org/abs/2508.02736)（2025-08，v2），6 页
- **作者**：Yusheng Zheng, Yanpeng Hu, Tong Yu 等（eunomia-bpf 团队，和 ActPlane 是同一批人）
- **分类**：A · 内核层（观测）
- **PDF**：[`../papers/agentsight/paper.pdf`](../papers/agentsight/paper.pdf)

## 做了什么

提出“边界追踪”（boundary tracing）：同时采集两路数据，再关联起来。

- **意图流**：用 eBPF uprobe 挂在 OpenSSL 的 `SSL_read` 和 `SSL_write` 上，截获解密后的 LLM 请求和响应；
- **动作流**：内核事件，包括系统调用和进程事件。

然后用另一个 LLM 把两路数据对上，推断风险，并解释“为什么这串事件可疑”。

## 创新点

- **不插桩、不依赖具体框架**：在 TLS 边界和内核边界上同时观测，绕过了“应用层监控看得到意图但容易被绕过、系统层监控看得到动作但不懂语义”的两难。

## 优势

- 平均开销 2.9%（三个开发者工作流里在 0.4% 到 4.9% 之间）。
- 案例研究覆盖了 prompt 注入、浪费资源的推理循环、多 agent 协作瓶颈。
- 可以直接套在 Claude Code、Cursor、Gemini CLI 这类闭源 agent 上。

## 不足

- **只观测、不强制。**
- 依赖 OpenSSL 的 uprobe：静态链接、使用其他 TLS 库（例如 Go 和 Rust 的原生实现）或者证书固定时会失效。
- 关联靠 LLM，本身不确定，也可能被注入。
- 6 页的 workshop 篇幅，评测以案例为主，没有系统的检测率数据。

## 与 X-AgentOS 的关系

- 关系不大，属于相邻方向。X-AgentOS 的哲学是“名字和语义不进内核”，和 AgentSight“把语义拉到系统层”正好相反，可以在论文里作为另一条路线来讨论。
- 参考价值在于：X-AgentOS 的跨层 trace（runtime 层 + 内核层）可以借鉴它的意图流和动作流的关联思路。
