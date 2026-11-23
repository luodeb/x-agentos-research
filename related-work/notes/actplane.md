# ActPlane: Programmable OS-Level Policy Enforcement for Agent Harnesses

- **arXiv**：[2606.25189](https://arxiv.org/abs/2606.25189)（2026-06，v2），16 页
- **作者**：Yusheng Zheng, Tianyuan Wu, Quanzhi Fu 等（UC Santa Cruz、Virginia Tech、HKUST、eunomia-bpf、阿里巴巴）
- **代码**：<https://github.com/eunomia-bpf/ActPlane>（MIT）
- **分类**：A · Linux 内核层强制
- **PDF**：[`../papers/actplane/paper.pdf`](../papers/actplane/paper.pdf)

## 做了什么

把 `CLAUDE.md`、`AGENTS.md` 里用自然语言写的项目策略（例如“提交前先跑测试”“不要删 `/data`”）变成一套小型 IFC DSL，由 agent 自己编写，再编译成 eBPF 程序在内核里执行。DSL 支持跨事件规则，例如 `kill exec git commit unless after exec go test exits 0 since write **/*.go`。违规时会给 agent 返回语义化的反馈，而不只是一个 `EPERM`。

## 创新点

- **实证研究**：统计了 64 个热门仓库、84 个指令文件、2116 条语句，发现约 64% 是策略性语句，其中 45% 是“单事件或跨事件、OS 层可观测”的策略。
- **“策略上下文在 agent 身上，执行必须在 OS”**：由离任务最近的 agent 编写规则；信任边界按时间划分，agent 启动前加载的规则是上级规则，不能被削弱，之后 agent 自己只能再加规则（借鉴 Landlock、Capsicum 的自我收窄）。
- **信息流标签沿 fork/exec 和文件读写传播**，可以表达跨事件的顺序约束。
- **语义反馈**：拒绝时告诉 agent 违反了哪条规则、为什么，提高任务完成率。

## 优势

- 正确的违规轨迹结果是基线的 2.0–3.2 倍；基线包括 prompt 过滤、工具正则、FIDES 和不带反馈的内核 IFC。
- 在 361 个安全任务中，挡住了基线下 74% 的不安全行为。
- 端到端开销 1.9%（kernel build 场景 8.4%），开源，工程成熟度高。
- 能覆盖工具调用拦截看不到的间接路径：子进程、shell-out、编译出来的二进制。

## 不足

- 只针对“OS 层可观测”的策略，按设计覆盖数据集的 45%；聊天内容里的伤害、文件内容本身是否不安全、服务端的副作用都管不了。
- 标签单调累积会导致过度污染，带时间窗的闸门还没做。
- guardscope（2611.15223）的独立测量显示：内核层测试中它检查了 7 个动作、绕过了 8 个，说明 hook 覆盖有缺口。
- 重点是“合规”和“策略可编程”，而不是隔离和身份；没有任务身份对象，也没有资源额度和事务。
- 由 agent 编写规则本身就是攻击面，作者用“只能加不能减”来限制它。

## 与 X-AgentOS 的关系

- **定位不同**：ActPlane 关心“agent 是否遵守项目规范”，X-AgentOS 关心“agent 任务的权限和资源边界”。
- **可借鉴**：一是语义化的拒绝反馈，X-AgentOS 有审计环，但没有把拒绝原因结构化地返回给 agent；二是那份 64 个仓库的实证数据，可以拿来论证需求。
- **会被审稿人拿来对比**：ActPlane 证明 eBPF 方案的开销很低（1.9%），X-AgentOS 需要给出自己的开销数据。
