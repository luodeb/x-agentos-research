# CaMeL: Defeating Prompt Injections by Design

- **arXiv**：[2503.18813](https://arxiv.org/abs/2503.18813)（2025-03，v2），125 页（包括大量附录）
- **作者**：Edoardo Debenedetti, Ilia Shumailov, Nicholas Carlini, Florian Tramèr 等（Google、Google DeepMind、ETH Zürich）
- **代码**：<https://github.com/google-research/camel-prompt-injection>
- **分类**：E · 应用层能力与信息流控制（目前最有影响力的“按设计防注入”工作）
- **PDF**：[`../papers/camel/paper.pdf`](../papers/camel/paper.pdf)

## 做了什么

在 LLM 外面加一层保护性的系统层，即使模型本身容易被注入也能保证安全。

- **双 LLM 架构**：特权 LLM（P-LLM）只看可信的用户请求，并把它转写成受限 Python 子集的代码，**控制流和数据流在这一步就固定下来**，不可信数据不能改变程序流程。隔离 LLM（Q-LLM）负责解析不可信数据，但不能调用工具。
- **定制解释器**：执行 P-LLM 生成的代码，跟踪数据依赖图（STRICT 模式还会把条件分支带来的隐式依赖算进去）。
- **能力（capability）**：给每个值附上元数据，记录来源和允许的读者；调用工具时按安全策略检查，防止私有数据经由未授权的数据流泄露。

## 创新点

- 把传统软件安全里的**控制流完整性、信息流控制、能力**系统地用在 LLM agent 上。
- **可证明的安全性**：不可信数据对控制流的影响在结构上被消除了。

## 优势

- 在 AgentDojo 上以可证明的安全完成 77% 的任务（不设防的系统是 84%），效用损失很小。
- 团队权威，开源，被后续工作广泛当作基线。

## 不足

- **只作用于工具调用层**：要求所有效果都经过它定义的工具，管不了 shell、子进程和系统调用。
- 需要人写安全策略；STRICT 模式会降低效用；受限 Python 的表达力有限。
- 防不住侧信道和“策略允许但有害”的动作。

## 与 X-AgentOS 的关系

- **不同层，互补**：CaMeL 防的是“注入改变了 agent 的意图”，X-AgentOS 防的是“不管意图是什么，越出边界的效果都会在内核执行点被拒绝”。
- 论文里可以借用 CaMeL 的说法：X-AgentOS 是**执行层的按设计防御**，CaMeL 是规划层的按设计防御。
- Sandlock 的讨论部分明确把 CaMeL 和沙箱定位为互补关系，可以一起引用。
