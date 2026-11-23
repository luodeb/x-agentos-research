# FIDES: Securing AI Agents with Information-Flow Control

- **arXiv**：[2505.23643](https://arxiv.org/abs/2505.23643)（2025-05，v2），40 页
- **作者**：Manuel Costa, Boris Köpf, Aashish Kolluri, Andrew Paverd, Mark Russinovich, Santiago Zanella-Béguelin 等（**Microsoft**）
- **代码**：<https://github.com/microsoft/fides>（教程）
- **分类**：E · 应用层能力与信息流控制
- **PDF**：[`../papers/fides/paper.pdf`](../papers/fides/paper.pdf)

## 做了什么

- 建立了一个**形式化模型**，用来推理 agent planner 的安全性和表达力；刻画了动态污点跟踪能够强制执行的性质类别；给出了一套任务分类法，用来评估不同 planner 设计在安全和效用之间的取舍。
- 在此基础上实现 **FIDES planner**：
  - 同时跟踪**机密性**和**完整性**两种标签，并确定性地执行安全策略；
  - 提出选择性**隐藏和揭示**信息的新原语：把不可信的工具结果存进变量，只把变量名交给 LLM，需要时再展开。

## 创新点

- **形式化**：哪些性质能通过动态污点跟踪来保证，哪些不能。
- 变量传递式 planner：LLM 看不到原始的不可信内容，只能通过引用来操作它。

## 优势

- 在 AgentDojo 上打开策略检查后，能拦住所有 prompt 注入攻击，同时还能完成相当多的任务。
- 理论扎实，出自 MSR 团队，是 IFC 应用到 agent 上的代表作。

## 不足

- 同样**只在 planner 和工具层**；agent 执行任意代码或 shell 时，标签无法跟踪。
- 标签传播会过度污染，导致效用下降。ActPlane 的评测里，把 FIDES 作为看不到间接路径的基线。

## 与 X-AgentOS 的关系

- 这是 IFC 路线的上层代表；ContractWarden 和 ActPlane 把 IFC 下沉到了内核。X-AgentOS 目前**完全没有信息流控制**，只有访问控制。写论文时要说明这是有意的取舍（内核只裁决“对象能否被访问”，不跟踪“数据流向哪里”），或者把它列为未来工作。
