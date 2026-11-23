# Agent libOS: A Runtime Substrate for Capability-Controlled Self-Evolving LLM Agents

- **arXiv**：[2606.03895](https://arxiv.org/abs/2606.03895)（2026-06，v3），20 页
- **作者**：Yingqi Zhang（单作者）
- **代码**：<https://github.com/yingqi-z20/Agent-libOS>
- **分类**：B · Agent OS 架构（library OS 式的用户态 runtime）
- **PDF**：[`../papers/agent-libos/paper.pdf`](../papers/agent-libos/paper.pdf)

## 做了什么

一个面向“会自我演化的 agent”的 library OS 式 runtime。这里的自我演化指：持久化、积累记忆、激活 Skill、自己合成工具、派生子进程、挂载远程资源、把 checkpoint 提交成可复用镜像。设计分三个平面：

1. **操作准入**：一个操作被允许，当且仅当同时满足以下条件：
   - 进程身份；
   - 适用的 **Task Authority 上限**；
   - 有类型的能力；
   - 确定性策略或人的批准；
   - 资源额度；
   - 通过具体的原语执行。
2. **信息流准入**：runtime 维护标签和不可变的来源引用，到达出口（Sink）时检查密级；高敏感数据的出站需要人对这一次请求单独放行（one-shot release）。
3. **证据平面**：记录意图、结果、事件、审计和因果链接。**证据只用来解释决策，从不授予权限。**

核心不变量：**模型能看到的动作面可以演化，但不会因此隐式扩大资源权限或允许的信息流。**

## 创新点

- 明确提出“**看得到不等于被授权**”，并为自我演化的 agent 给出防止权限升级的结构。
- 层级式的资源计量，加上 Task Authority 上限（子任务不能超过父任务），和 X-AgentOS 的派生钳制思路一致。
- 外部效果遵循 prepare → dispatch → settle 协议，把“已经发出、结果不明”的效果显式化，恢复时不盲目重放。

## 优势

- 功能完整：持久的 AgentProcess、Object Memory、Deno JIT 工具、带类型的 Git、MCP、人工审批队列、可持久的任务监督。
- 评测结果亮眼：33/33 个任务通过成功和安全判定；119 个操作中未授权效果 0 个、误拒 0 个；42 条真实模型轨迹。

## 不足

- **不是内核沙箱。** 它运行在普通的 Python 进程里，依赖宿主 OS；可信的 runtime 模块、MCP stdio 程序和授权过的 shell 都能绕开类型边界行使宿主权限。作者建议再套一层容器、WASM 或 microVM。
- prompt 注入仍然可能诱导出“策略允许但有害”的动作。
- 单作者，任务集是作者自己构造的，规模小。

## 与 X-AgentOS 的关系

- **概念模型最像 X-AgentOS，只是做在用户态。** 它的 Task Authority 上限 + 有类型的能力 + 资源额度 + 层级计量，和 X-AgentOS 的 Agent Task（权限、额度、派生钳制）几乎一一对应。
- **最好的定位论据**：Agent libOS 自己承认“不是内核沙箱，需要更强的隔离”。X-AgentOS 可以说：我们把这类 runtime 的准入模型下沉到内核执行点，让它在 agent 绕过类型边界时依然成立。
- 可以借鉴的点：它的证据平面（“证据不授予权限”）和 prepare/dispatch/settle 协议，可以用来设计 X-AgentOS 的事务提交语义。
