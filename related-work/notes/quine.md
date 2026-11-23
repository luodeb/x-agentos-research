# Quine: Realizing LLM Agents as Native POSIX Processes

- **arXiv**：[2603.18030](https://arxiv.org/abs/2603.18030)（2026-03，v2），10 页
- **作者**：Hao Ke（单作者）
- **代码**：<https://github.com/kehao95/quine>
- **分类**：B · Agent OS 架构（“agent 就是进程”）
- **PDF**：[`../papers/quine/paper.pdf`](../papers/quine/paper.pdf)

## 做了什么

不再新造应用层编排器，而是把 LLM agent **直接实现为 POSIX 进程**，映射关系如下：

| agent 概念 | POSIX 对应 |
|---|---|
| 身份 | PID |
| 接口 | 标准流和退出码 |
| 状态 | 内存、环境变量、文件系统 |
| 生命周期 | fork / exec / exit |

一个可执行文件通过递归派生自己的新实例来实现委托；上下文用满时，通过 `exec` 自我更新。

## 创新点

- **把“OS 进程模型就是 agent runtime”这件事做实**：隔离、组合、资源控制都直接继承自内核。
- 分析了进程模型的边界：进程是可靠的执行基底，但不是完整的认知模型。作者指出还需要两种扩展：**与任务相关的世界视图**（task-relative worlds）和**可修改的时间**（revisable time，即撤销和回滚）。

## 优势

- 极简、优雅，可以直接用 shell 组合。
- 明确列出了不主张什么（不声称任务表现更好）。

## 不足

- 没有安全评测，也没有性能评测，只是设计加参考实现。
- **PID 作为身份**本身就有问题：PID 会复用，double-fork 后会脱离父进程，exec 会改变语义。这些正是 X-AgentOS 背景章节里列出的问题。

## 与 X-AgentOS 的关系

- **是 X-AgentOS 最好的“反面动机”。** Quine 证明进程模型能承载 agent 执行，但它直接用 PID 做身份，恰好暴露了“进程树不等于任务树”的问题。X-AgentOS 的设计文档第 2 节可以直接引用 Quine，说明为什么需要在进程之上补一层任务对象。
- Quine 提出的两个扩展，“与任务相关的世界视图”和“可修改的时间”，恰好对应 X-AgentOS 的 **namespace bundle 和 Transaction**，可以作为外部印证引用。
