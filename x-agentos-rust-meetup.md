# X-AgentOS：为 AI Agent 重新设计操作系统的执行模型

> 从 X-Kernel 出发，探索 Agent Task 成为系统一等执行单元之后，身份、能力、资源与事务如何形成统一的内核模型。

## 1. 核心命题

今天的大多数 AI Agent 运行在现有操作系统之上，通过 Shell、脚本、截图和模拟鼠标完成任务。它们通常直接继承用户权限，而操作系统看到的主要仍然是一组普通进程。

系统很难统一回答：

- Agent 是谁，它代表哪个用户执行任务？
- 一个 Agent 任务对应哪些进程、线程和异步工作？
- 它为什么能访问这些文件、网络和系统服务？
- 它消耗了多少 CPU、内存和其他资源？
- 系统中的哪些变化由它造成，出现问题后如何撤销？

X-AgentOS 的核心命题是：

> **如果 Agent Task 成为操作系统的一等执行单元，而不只是若干进程的集合，系统接口应该长什么样？**

## 2. 为什么从 X-Kernel 出发？

如果目标只是尽快交付一个 Agent 应用，**Linux 是更现实的选择**。

Linux 可以通过 namespace、cgroup、seccomp、Landlock、eBPF、OverlayFS 等机制组合出许多所需能力。因此，不能声称“Linux 做不到”。

真正值得研究的问题是：

> 这些机制最初并不是围绕 Agent Task 设计的。把它们组合起来，能否形成一个足够简单、统一、可验证的执行模型？

传统路径通常是：

```text
模型
  → Shell / Python
    → 用户权限
      → syscall / ioctl / procfs / D-Bus
        → 相互独立的系统机制
```

X-AgentOS 希望探索：

```text
用户意图
  → Agent Runtime
    → 结构化能力请求
      → Agent Task 执行上下文
        → 身份、能力、资源、隔离、事务与审计
```

因此，从 X-Kernel 出发的理由不是“Linux 太老、太慢或不安全”，而是：

> **Linux 能运行 Agent，但它的基本抽象仍然是进程。X-AgentOS 想探索的是：当 Agent Task 成为系统的一等执行单元，身份、能力、资源和事务能否形成统一的内核模型。**

## 3. 现有基础

X-AgentOS 不是从零重写整个计算生态，而是在新内核语义与成熟用户态之间建立组合：

| 层级 | 技术基础 | 作用 |
| --- | --- | --- |
| Kernel | X-Kernel | Rust 多架构单体内核、Linux ABI、进程与资源管理、设备驱动 |
| Isolation | Namespace、Resource Domain、cgroup | 可见性隔离、资源归属与任务生命周期管理 |
| Userspace | Debian + Rust coreutils | 成熟的 glibc 用户态与基础命令环境 |
| Desktop | Niri、Wayland、VirtIO GPU / Input、DRM | Agent 工作空间、结构化桌面交互与可信确认界面 |
| Delivery | x-agentos | 基于 rootfs 和 overlay 的可启动镜像构建系统 |

**Agent Task、Transaction 与 Niri Compositor 共同构成 X-AgentOS 的核心体验**：系统理解任务及其边界，执行过程可以被管理和追踪，用户则通过桌面观察、确认并接管任务。

保留 Linux ABI、Debian 用户态和 Niri，使项目可以重新设计系统语义，同时复用成熟的应用生态，将精力集中在 Identity、Transaction 和 Compositor 的协同上。

## 4. 总体架构

```text
┌──────────────────────────────────────────────────────┐
│                     User Intent                      │
│          “修复这个项目，但不能访问网络和其他目录”         │
└──────────────────────────┬───────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────┐
│                    Agent Runtime                     │
│           Planning · Model Routing · Memory           │
└──────────────────────────┬───────────────────────────┘
                           │ Structured Requests
┌──────────────────────────▼───────────────────────────┐
│                     Agent Broker                     │
│       Validation · Authorization · Confirmation      │
└──────────────────────────┬───────────────────────────┘
                           │ Typed Capabilities
┌──────────────────────────▼───────────────────────────┐
│                      Agent Task                      │
│ Identity · Capability · Budget · Namespace            │
│ Transaction · Provenance · Audit                      │
└──────────────────────────┬───────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────┐
│                       X-Kernel                       │
│ Process · Thread · VFS · Network · Memory · Scheduler │
└──────────────────────────────────────────────────────┘
```

Agent Runtime 负责智能，Agent Broker 负责意图校验和授权，X-Kernel 负责让权限、资源和生命周期约束真正生效。

## 5. 核心创新

### 5.1 Agent Task：内核中的一等执行单元

传统操作系统主要理解进程、线程和 cgroup，但不理解“Agent 任务”。

一个 Agent 任务可能包含：

- 多个进程和线程；
- 动态创建的子任务；
- 文件系统和网络访问；
- 后台异步工作；
- 临时安装的工具和依赖；
- 一系列需要统一提交或清理的系统变化。

X-AgentOS 可以建立贯穿这些对象的 Agent Task 上下文：

```rust
struct AgentTask {
    id: TaskId,
    initiator: UserIdentity,
    agent: AgentIdentity,
    parent: Option<TaskId>,
    capabilities: CapabilitySet,
    budget: ResourceBudget,
    namespace: NamespaceSet,
    transaction: TransactionId,
    audit: AuditContext,
}
```

该上下文不是 Agent 框架里的一份普通元数据，而应成为系统执行点的共同依据：

- 创建进程时继承任务身份；
- 文件访问时检查任务能力；
- 分配内存时使用任务预算；
- 网络请求时应用任务策略；
- 派生子任务时收缩权限与预算；
- 任务结束时统一回收资源。

### 5.2 Agent Identity：区分用户、Agent 与子任务

传统模式通常是：

```text
用户启动 Agent → Agent 继承用户权限 → 模型决定执行什么
```

这意味着“阅读一份文档”和“修改整个用户目录”可能使用同一个系统身份。

X-AgentOS 需要区分：

- **Initiator**：发起任务并承担授权责任的用户；
- **Agent**：负责规划和执行任务的智能体；
- **Task**：一次具体授权形成的执行上下文；
- **Subtask**：从父任务派生、权限不超过父任务的子执行上下文。

用户与 Agent 的权限相互分离。系统不仅知道“这个进程属于哪个 UID”，还知道“它代表哪个用户、由哪个 Agent、为完成哪项任务而运行”。

### 5.3 Capability-based Execution：从用户权限到任务能力

不是给 Agent 一个拥有完整用户权限的 Shell，而是给它完成任务所需的最小能力：

```text
fs.read(project)
fs.write(project/src)
process.exec(cargo)
network.deny()
resource.cpu(2 cores)
resource.memory(4 GiB)
```

能力应包含明确的对象和操作，而不是只有模糊的角色名称：

```rust
struct Capability {
    resource: ResourceRef,
    operations: OperationSet,
    constraints: ConstraintSet,
}
```

执行链路变为：

```text
能力请求 → 参数校验 → 权限检查 → 必要的用户确认 → 内核执行 → 审计
```

关键是这些能力不能只存在于 Agent 框架里。它们必须能够被文件、进程、内存和网络等真正的系统执行点检查，否则只是应用层的“自觉”。

### 5.4 Typed System Intent：减少无约束命令执行

LLM 擅长理解和表达意图，但不适合直接生成大量不可约束的 Shell 命令。

X-AgentOS 可以提供由 Rust 定义的结构化系统接口：

```rust
enum SystemIntent {
    ReadFiles {
        paths: Vec<PathBuf>,
    },
    ApplyPatch {
        workspace: WorkspaceId,
        patch: Patch,
    },
    Execute {
        program: ProgramRef,
        args: Vec<String>,
        budget: ResourceBudget,
    },
    NetworkRequest {
        endpoint: Endpoint,
        request: Request,
    },
}
```

结构化意图不是要用一套有限接口替代所有 syscall，而是为 Agent 提供一层可验证、可授权、可审计的系统入口。

### 5.5 Resource Governance：给 Agent 明确的资源边界

Agent 可能不断创建子任务、运行命令、下载依赖和占用内存。仅仅限制文件权限并不足以保证系统稳定。

X-AgentOS 可以将资源控制纳入任务模型：

- 最大进程数和线程数；
- CPU 时间与调度权重；
- 内存预算和超限策略；
- 文件写入容量；
- 网络访问和流量策略；
- 子任务资源分配；
- 超限后的暂停、降级或终止。

父任务需要把有限预算分配给子任务：

```text
Parent Budget
├── Main Agent Execution
├── Build Subtask
├── Test Subtask
└── Research Subtask
```

所有子任务的资源消耗不能超过父任务获得的总额。任务结束时，其进程、临时授权和相关资源应统一回收。

这部分可以与 X-Kernel 的 resource domain、cgroup、namespace 和 staged publication 等设计形成直接连接。

### 5.6 Transaction & Undo：从连续副作用到可控提交

Agent 会连续产生副作用，因此仅记录日志并不足够。X-AgentOS 可以将任务组织为事务：

```text
Plan → Dry Run → Preview → Commit → Rollback
```

具体可以包括：

- 文件修改先写入 overlay，不直接覆盖原文件；
- 软件安装进入任务环境，而不是直接污染宿主环境；
- 任务启动的进程统一管理和终止；
- 用户查看变更 diff 后决定接受或撤销；
- 部分阶段失败时恢复到一致状态。

目标是：

> Agent 不只是会做事，还要能解释做了什么，并允许人反悔。

发送邮件、网络支付等外部副作用无法真正回滚，这类操作必须在提交前明确确认，不能伪装成可撤销事务。

### 5.7 Provenance & Audit：系统知道变化由谁造成

Agent 的每次操作都应带有完整的任务来源：

```text
哪个用户
→ 授权哪个 Agent
→ 创建哪个任务
→ 调用了什么能力
→ 修改了哪些系统对象
→ 消耗了多少资源
→ 是否可以撤销
```

每次任务可以记录：

- 用户原始意图；
- Agent 与模型版本；
- 授予的能力；
- 系统调用或工具请求及参数；
- 文件、进程和网络变化；
- 用户确认点；
- 执行结果与错误。

这比 Shell history 或单个应用日志更接近系统级来源追踪（provenance）。

Replay 不需要声称能够完全重现模型输出，而是重放已经确定的系统操作，用于调试、审计和回归验证。

## 6. 三条演讲主线：Identity — Transaction — Compositor

主题演讲可以围绕三个问题展开：

| 主线 | 核心问题 | 技术承载 |
| --- | --- | --- |
| **Identity** | Agent 是谁，代表谁，能做什么？ | Agent Task、User / Agent Identity、Capability、Namespace |
| **Transaction** | Agent 如何安全执行，做错后如何处理？ | Typed Intent、Resource Budget、Transaction、Provenance |
| **Compositor** | 人如何观察、确认、协作和接管？ | Niri、Workspace、Structured IPC、Trusted Confirmation |

这三条主线构成一个完整闭环：

```text
Identity：确定执行主体和权限边界
       ↓
Transaction：在边界内执行并管理系统变化
       ↓
Compositor：让执行过程对人可见、可确认、可接管
```

它们不是三个彼此独立的功能，而是同一个 **Agent Task 执行模型** 的三个视角：

- Identity 定义任务的身份与能力；
- Transaction 定义任务的执行与资源语义；
- Compositor 定义任务与人的交互方式。

Agent Task 将三条主线连接起来：Identity 在内核与系统服务中建立边界，Transaction 管理任务的全部变化，Niri 则把同一个任务的身份、计划、进度和确认状态持续呈现在用户面前。

## 7. Compositor：基于 Niri 的 Agent 工作空间

Compositor 是 X-AgentOS 三大核心之一。Niri 将 Agent Task 从内核中的执行上下文转化为用户可以理解的工作空间，让 Identity 和 Transaction 在桌面中拥有清晰、连续的表达。

用户看到的不只是若干窗口，而是一次任务的完整状态：谁在执行、拥有哪些权限、正在进行什么、产生了哪些变化，以及哪些操作等待确认。

### 7.1 与 Rust 系统栈协同

Niri 使用 Rust 编写，与 X-Kernel、Agent Runtime 和系统工具共享相同的实现语言。关键系统路径可以共享 Rust 的类型设计、异步生态和工程经验，让 Agent Task 的状态能够自然地穿过系统服务并呈现在合成器中。

### 7.2 滚动平铺适合并行 Agent 任务

Niri 最具辨识度的设计是滚动平铺：窗口在横向滚动条带中排列，而不是在传统堆叠桌面或固定网格中不断争夺空间。

Agent 工作天然具有并行性：

```text
对话与计划 | 文件 Diff | 构建日志 | 测试结果 | 最终应用
```

每个 Agent Task 可以使用独立 workspace，任务中的不同阶段和输出可以排列在同一条可滚动工作流中。用户可以横向查看任务过程，而不必在大量重叠窗口中寻找状态。

滚动平铺由此成为 Agent 工作流的自然空间模型：任务可以持续展开，过程可以顺序浏览，多个并行任务则通过 workspace 保持清晰边界。

### 7.3 结构化 IPC 优于像素级自动化

传统桌面 Agent 经常依赖截图、坐标识别和模拟鼠标。X-AgentOS 可以利用 Niri 的 IPC 获取结构化状态并执行明确操作，例如：

- 获取窗口和 workspace 状态；
- 监听窗口与焦点事件；
- 创建任务专属工作区；
- 调整窗口和布局；
- 将计划、diff、日志和结果放入明确的位置。

模型不需要猜测“确定按钮位于屏幕哪个坐标”，系统也可以对窗口操作进行参数校验和授权。

### 7.4 Wayland 提供更清晰的客户端边界

相比传统 X11 桌面，Wayland 客户端默认不能直接读取其他窗口内容、监听全局输入或任意操纵其他客户端。截图、输入注入等敏感能力需要通过明确的协议和系统接口提供。

这为 Agent 权限设计提供了更好的基础：

- 普通应用与 Agent 的屏幕访问能力可以区分；
- 敏感窗口可以限制捕获；
- 输入注入可以要求单独授权；
- 用户确认可以由可信系统界面处理。

Wayland 本身不会自动解决 Agent 安全问题，但它比 X11 更适合构建最小权限的桌面控制面。

### 7.5 独立而克制的桌面组件

Niri 是独立合成器，不要求引入庞大的桌面环境，适合 X-AgentOS 的 Debian rootfs 和 overlay 组装方式。

项目可以只选择需要的组件：

- Niri 负责窗口和 workspace；
- Fuzzel 负责应用启动；
- Swaybg 负责背景；
- Debian 提供运行库和基础应用；
- X-AgentOS 提供 Agent 服务与默认配置。

这种组合方式与 Omarchy 的“强主见、开箱即用”产品思路相近：保留组件边界，但向用户交付一套统一、完整的默认体验。

### 7.6 从 Hyprland 到 Niri：面向 Agent 工作流的桌面选择

Omarchy 使用 Hyprland，X-AgentOS 则利用 Niri 的滚动平铺建立连续的任务工作流：

| 维度 | Niri 对 X-AgentOS 的价值 |
| --- | --- |
| 实现语言 | Rust，与系统核心技术栈一致 |
| 窗口模型 | 滚动平铺适合持续、多阶段的 Agent 工作流 |
| 控制方式 | IPC 提供结构化状态和操作入口 |
| 系统边界 | Wayland 适合构建明确的屏幕与输入权限 |
| 产品集成 | 独立、轻量，适合 rootfs overlay 和默认体验交付 |

Niri 因而不是 Agent 系统之外的显示层，而是任务模型的一部分：它组织工作空间、呈现事务状态、承接可信确认，并让用户随时回到控制位置。

## 8. 一个适合现场演示的场景

用户输入：

> 帮我修复这个 Rust 项目。只能修改项目目录，不要访问网络；修改之前让我看一下。

系统执行过程：

1. 创建独立 Agent Task；
2. 绑定发起用户和 Agent 身份；
3. 授予项目目录读写能力，禁止网络访问；
4. 设置 CPU、内存和进程数预算；
5. Agent 通过结构化接口读取项目并生成修改计划；
6. 文件修改先进入临时 overlay；
7. 系统向用户展示 diff 和资源使用计划；
8. 用户确认后提交修改并启动构建；
9. 构建进程自动继承任务身份、能力和预算；
10. 用户可以接受结果，或者恢复任务前的文件状态；
11. 任务结束后统一回收资源并生成审计记录。

这个演示完整呈现三条核心主线：

- **Identity**：一个 Agent Task 如何贯穿多个进程和系统操作，最小能力如何在内核执行点生效；
- **Transaction**：资源预算如何约束任务，文件变化如何预览、提交和撤销，系统如何记录变化来源；
- **Compositor**：Niri 如何用任务工作区组织计划、diff、日志和结果，并承接用户确认与接管。

三条主线围绕同一个 Agent Task 协同工作，形成从用户意图到系统执行、再到桌面反馈的完整闭环。

## 9. 推荐实施顺序

### 第一阶段：先在用户态验证抽象

- 定义 Agent Task 与 TaskId；
- 实现 Agent Runtime 和 Agent Broker；
- 定义 Typed Intent 与 Capability API；
- 为工具调用建立任务上下文和审计记录；
- 用现有 namespace、cgroup 和文件 overlay 组合任务环境；
- 验证权限确认、预算限制和任务清理的完整流程。

这一阶段不必为了每个功能立即修改内核，应先验证抽象是否合理。

### 第二阶段：将任务语义下沉到系统执行点

- 将 Agent Task 身份与进程生命周期关联；
- 在 fork、exec 和子任务创建时继承任务上下文；
- 在 VFS、网络和进程管理执行点检查能力；
- 将资源预算接入 resource domain；
- 统一任务结束后的资源回收；
- 建立文件事务的提交与撤销机制。

### 第三阶段：形成统一的内核模型

- 明确 Agent Task 的内核所有权和生命周期；
- 建立跨进程、文件、内存和网络的统一来源追踪；
- 支持任务与子任务的能力及预算派生；
- 提供可重放的系统操作日志；
- 评估哪些能力必须进入内核，哪些应继续留在用户态。

## 10. 需要避免的设计误区

- **不要为了创新而创新**：只有用户态无法清晰表达的共同语义才应进入内核。
- **不要把 LLM 放进内核**：模型和规划属于 Agent Runtime，内核负责边界与执行。
- **不要重新定义一切**：Linux ABI、Debian 和 Niri 都是值得复用的生态。
- **不要只做应用层权限声明**：没有执行点检查的能力不是真正的系统能力。
- **不要声称所有操作都可撤销**：外部副作用必须明确确认。
- **不要把 Rust 本身当作创新**：创新是更清晰的系统抽象，Rust 是实现和验证这些抽象的工具。

## 11. 结语

X-AgentOS 的愿景不是制造另一个带有 AI 聊天框的桌面，也不是证明可以用 Rust 重写 Linux。

它真正希望探索的是：

> **人表达意图，Agent 规划工作，操作系统以 Agent Task 为单位管理身份、能力、资源和事务，并始终让人保持最终控制。**

Rust 的意义不只是内存安全，而是让身份、能力、预算和事务成为明确、可组合、可验证的系统抽象。
