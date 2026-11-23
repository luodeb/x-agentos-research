# An Agentic OS Kernel for Flexible and Enhanced Semantics（IntentOS）

- **arXiv**：[2611.00002](https://arxiv.org/abs/2611.00002)（2026-08，cs.OS），15 页
- **作者**：Haocheng Wang, Xinyue Sun, Hao Yi, Dong Du, Haibo Chen 等（上海交通大学 IPADS / Agent-Oriented OS 研究中心）
- **分类**：B · Agent OS 架构（“LLM 进内核”路线）
- **PDF**：[`../papers/intentos/paper.pdf`](../papers/intentos/paper.pdf)

## 做了什么

**这篇不是给 agent 做的 OS，而是让 LLM 参与内核本身。** 做法是把单体的系统调用拆成细粒度、可组合的内核原生 **micro-syscall**，并新增一个入口 `isyscall`（intent syscall）：应用提交一个高层意图，内核用 LLM 把它解析成 micro-syscall 的组合计划，运行时还可以继续优化。验证过的计划会被缓存，后续请求直接走缓存，绕过 LLM 推理。安全性不依赖 LLM 是否正确，因为每个 micro-syscall 都沿用 syscall 级的安全检查。

## 创新点

- **“LLM 编排内核原语”这个新范式**：解决 Linux syscall 接口演进慢的问题（论文统计了提案到合并的时间分布）。
- 用计划缓存把 LLM 推理挪出关键路径。
- 安全性和 LLM 解耦：任意组合都落在原有的 syscall 安全语义之内。

## 优势

- 在 Linux 上实现，覆盖 4 个内核版本、3 个应用领域，每个领域约 10 个意图。
- 有实际收益：后端进程创建延迟最多降低 17.55%，多文件操作性能提升 6.97%，后端内存操作对前端 Nginx 的影响降低 75.52%。
- 出自顶尖 OS 团队（IPADS），很可能冲击顶会。

## 不足

- 意图数量少（约 30 个），能否推广存疑。
- 计划的“验证”依赖测试和对比，不是形式化的。
- 和 agent 安全基本无关，是另一条研究线。

## 与 X-AgentOS 的关系

- **哲学正好相反**：X-AgentOS 明确主张“不要把 LLM 放进内核”（愿景文档第 10 节）；IntentOS 恰恰把 LLM 引入内核的编排过程，只是用“安全性和 LLM 无关”来兜底。
- 可以在论文里作为“Agent-Oriented OS 的另一条路线”来引用，借此说明 X-AgentOS 的边界选择（内核只认自己能核实的量）。
- **注意**：IPADS 已经成立“Agent-Oriented OS 研究中心”，是国内这个方向最强的竞争者。
