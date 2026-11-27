# PPT 设计稿 4.1：X-AgentOS：用 Rust 构建 AI 原生操作系统

> 2026-11-26。内容在 3.1 稿（`x-agentos-ppt-design-v3.md`）的基础上改，视觉和版式沿用 V4 稿（`x-agentos-ppt-design-v4.md`）。
> 生成脚本 `ppt/build_deck_v4.1.js`，输出 `ppt/x-agentos-report-v4.1.pptx` 和 PDF。v4.0 的文件不动。
> 2026-11-26 已按本稿生成 19 页，逐页渲染检查过：没有压到页头、Rust 标志和天际线，页脚都不超过两行，代码不折行、不出框。

## 0. 为什么有 4.1

v4.0 做完，用户的评价是：“讲的好像很空洞？也没啥伪代码之类的，就给人讲了个故事，然后就没了，内容也不丰富。”

问题出在三处：

1. **我们自己定的规则过头了。** 3.1 稿规定“内核里的函数名和类型名不上屏”。这条是为“第一次听”定的，但台下是 Rust 系统软件沙龙的听众（活动主题“从内核、虚拟化到安全固件”），他们要看的恰恰是结构体、入口、类型。v4.0 的 P8 说“Rust 把规则写进类型，少写一行编译不过”，却一行代码也没给。
2. **配比失衡。** 14 页内容里 6 页在讲“为什么需要”，“怎么做”只有 3 页方框图。
3. **证明是同一个模板套三遍。** 三张“红柱、红柱、绿色 0”的图，第三次看像宣传口径；难点和踩过的坑全藏在备注里。

4.1 的改法：问题段从 3 页压成 2 页；新增 **“实现”** 一段，4 页真代码；三张柱状图合成一页对照表；新增一页“难在哪”，讲评测和联调里补上的漏洞；再加一页“防下一个”，讲入口忘了挂钩时为什么只会被拒绝；以及一页“撤回”，讲暂存、提交、回滚；最后在“还缺什么”前面加一页总结，逐条回答开场的四件事；“还缺什么”仍是最后一页内容。共 19 页，讲稿约 20 分钟（用户说超时可以接受，不为时间删内容）。

---

## 1. 规则：只改两条，其余照 3.1 稿第 1 节和 V4 稿

### 1.1 代码可以上屏（改 3.1 稿 1.2 节第 7 条）

| 规则 | 做法 |
|---|---|
| **只放真代码** | 每段都是 x-kernel 里的原文节选，不写凭空的伪代码。允许：删掉无关的字段和分支（用 `…` 标出）、按 rustfmt 的样子折行、把长路径缩短（如 `crate::task_authority::UnrestrictedAuthority` 写成 `UnrestrictedAuthority`）。不允许：改名、改逻辑 |
| **中文注释是讲解加的** | 原文注释是英文，上屏时换成一行中文讲解，用琥珀色和代码区分；页脚写明“中文注释为讲解所加” |
| **页脚写出处** | 文件路径和 x-kernel 的提交号（`7ddbe633`），和数字的“来源”同一格式 |
| **一页最多约 20 行** | 10pt JetBrains Mono（行距 1.08），每行不超过约 72 个字符宽；放不下就拆到下一页，不再缩字 |
| **新词照旧要解释** | 代码里第一次出现的 Rust 概念（trait、`Arc`、`Option`），讲稿里一句话带过 |

“正文不超过约 60 字”的上限不算代码；代码块本身就是这一页的主图。

### 1.2 进度条从四段改成五段

`问题 · 做法 · 实现 · 证明 · 下一步`。“实现”是新增的一段，四页代码都在这里。目录页（P3）同样改成五张卡。

---

## 2. 结构：五段，19 页，约 20 分钟

| 页 | 段 | 标题 | 时长 | 和 v4.0 的关系 |
|---|---|---|---|---|
| P1 | 开场 | 封面 | 0.2 | 不变 |
| P2 | 开场 | 批准了一条命令，然后想收回 | 1.8 | 页脚只写来源“experiments/after-approval：① E2，② E1，③ E3 · Linux 6.8 + Landlock，2026-11-24”，去掉“场景是设想的，数字是实测的”；终端标题去掉“设想”（2026-11-26 用户：画蛇添足） |
| P3 | 开场 | 今天分五段讲 | 0.3 | 四张卡改五张 |
| P4 | 问题 | 今天的办法凑不齐三个要求，缺的是同一样东西 | 1.5 | v4.0 的 P4 并进来：表头下加两层的例子 |
| P5 | 问题 | AI 原生：权限的主人，是 Agent Task | 1.4 | 前三级用虚线框框起来，框内写“这三级都是为传统应用设计的”；台阶压矮，中间加两栏对照：传统程序行为确定（做什么写在代码里、启动时就知道要哪些权限、只能更紧）对 Agent 权限动态（模型临时决定、边做边授权、随时收回）；下面一行“所以要一个新的内核对象：Agent Task …由委托方动态授权、动态收回”，三条性质缩成三个胶囊（2026-11-26 用户意见） |
| P6 | 做法 | 在哪个内核里做：Linux 上收不回，换内核要重写软件，所以改 X-Kernel | 1.0 | 不变，过渡句改 |
| P7 | 做法 | 分工：插件判断，Broker 下发，内核执行 | 1.0 | 不变 |
| P8 | 做法 | 给权限是一张清单，收回是一条命令 | 1.0 | 过渡句改；右上生命周期加第二条“工作区：暂存 → 封存 → 提交 / 丢弃 → 回滚”（2026-11-26） |
| **P9** | 实现 | 用 Rust 构建：功能装进独立 crate，没有权限对象的进程造不出来 | 1.3 | **新**：v4.0 的代价页 + 代码 |
| **P10** | 实现 | Agent Task 是一个结构体：派生时和父任务求交集，多要的直接丢掉 | 1.5 | **新** |
| **P11** | 实现 | 管得住：检查挂在每个子系统的总入口，判断和打开是同一次调用 | 1.3 | **新**：v4.0 P11 的上半 + 代码 |
| **P12** | 实现 | 收得回：“谁给的”盖在打开的文件上，每次用都再问一次 | 1.5 | **新**：v4.0 P12 的上半 + 代码 |
| **P13** | 实现 | 撤回：修改先进暂存区，人看过清单才提交；提交了也能回滚 | 1.0 | **新**（2026-11-26 加：原来只在 P5 讲稿和 P8 一句带过） |
| P14 | 证明 | 实测：三个要求在三边重放，X-AgentOS 一列都是 0 | 1.2 | v4.0 的 P11–P14 四页的数字合成一页 |
| **P15** | 证明 | 难在哪：每条路都要找出来，这四处是评测和联调里补上的 | 1.2 | **新** |
| **P16** | 证明 | 防下一个：入口忘了挂钩，只会被拒绝，不会逃逸 | 1.0 | **新**（2026-11-26 加） |
| **P17** | 证明 | 总结：开场你试的四件事，现在都做得到 | 1.0 | **新**（2026-11-26：先试过在最后加“回到开场”收尾页，用户觉得不好，改成“下一步”留在最后、前面放总结） |
| P18 | 下一步 | 还缺什么，下一步补什么 | 0.8 | 不变 |
| P19 | — | 感谢页：Q & A | 0.3 | 不变，问答备注加一问 |

合计约 20 分钟。用户说超时可以接受，不为时间删内容；下面的删法只在现场被要求压时间时用。时间更紧时：P3 跳过不讲，P15 只讲前两行，P13 右边的演示只念最后两行。

去掉的：v4.0 的 P4（三条横带，内容并进 P4 的表头和讲稿）、P13（越传越窄的柱状图，数字进 P14 对照表，树进 P10）、P14（回到开场，变成 P14 页底一句话）。

### 每样东西只在一个地方讲透

| 东西 | 讲透的页 | 别处 |
|---|---|---|
| 审批、沙箱各是什么 | P4 表头和讲稿 | — |
| Agent Task 的定义 | P5 | P10 给它的结构体 |
| 代价（行数） | P9 | — |
| 代价（时间：8 µs、< 3%、12 µs、+11%） | P14 最右一列 | P12 讲稿口头带一句“每次用都看一眼，代价见实测” |
| 收一层下面全收 | P12 的 `is_withdrawn_in_chain` | P10 讲稿一句带过 |
| 三组实测数字 | P14 | 不再另画柱状图 |
| 回答开场的四件事 | P17 | P14 不再说 |
| 撤回（暂存、提交、回滚） | P13 | P5 讲稿“误删撤回，快照也能做”一句；P8 生命周期的第二条只点到 |
| Landlock 漏的 5 个、我们当场补的 | P15 第 2 行 | P14 讲稿一句带过 |

---

## 3. 逐页

只写和 v4.0 不一样的页。没写的页，屏幕上的字、讲稿、备注、页脚都照 v4.0（也就是 3.1 稿对应页），版式照 V4 稿第 5 节。

### P3 · 今天分五段讲

五张卡横排，卡宽 2.1、间距 0.38，y 2.0–5.3：

| | 段 | 回答 |
|---|---|---|
| 1 | 问题 | 为什么收不回？ |
| 2 | 做法 | 放进哪个内核，怎么分工，怎么给、怎么收 |
| 3 | 实现 | 内核里的代码：对象、入口、收回 |
| 4 | 证明 | 三个要求，三边实测 |
| 5 | 下一步 | 还缺什么 |

---

### P4 · 今天的办法凑不齐三个要求，缺的是同一样东西

进度条：**问题**

v4.0 的 P5 原样，加两处：

- 两列表头下各加一行灰色小字，代替原来单独一页的三条横带：“只有审批”下面写 `Claude Code auto 模式 · Codex · KAOS`；“审批 + Landlock”下面写 `Linux 自带的沙箱，启动时定规则`。
- 讲稿开头加原 P4 的两句：“今天管 Agent 有两层：上面是审批，判断该不该做；下面是沙箱，管进程能碰什么。审批懂语义，沙箱很结实。问题出在中间：命令批准之后，谁来管，谁来收回？”

新词照原 P4：审批、沙箱、auto 模式、KAOS、Landlock。

页脚第一行加“审批举例：Claude Code、Codex CLI 文档”。

---

### P6 · 在哪个内核里做

不变。过渡句改成：“选了 X-Kernel，整个系统怎么分工？”

### P8 · 给权限是一张清单，收回是一条命令

右上的生命周期从一条改成两条，都走 `agent_ctl`（2026-11-26，用户要求 P8 也讲撤回）：上面“任务：创建 → 起进程 → 收回 → 结束”，“收回”蓝色实心；下面“工作区：暂存 → 封存 → 提交 / 丢弃 → 回滚”。下面两行字：“两条都是同一个系统调用 agent_ctl”“收回不杀进程；提交、丢弃、回滚只有 Broker 能按”，代替原来的注释框。工作区这条只点到，细节在 P13。备注加 `TXN_CREATE`、`TXN_CTL`（SEAL / COMMIT / ABORT / ROLLBACK）、`TXN_READ` 三个命令。“回滚”的图标用 `LuRotateCcw`，和“收回”的 `LuUndo2` 分开，P13 同样。

过渡句改成：“接口就是这些。下面打开内核，看它是怎么实现的：先看改了多少，Rust 帮了什么。”

---

### P9 · 用 Rust 构建：功能装进独立 crate，没有权限对象的进程造不出来（1.3 min）

进度条：**实现**

**主图：**左：结构图（v4.0 代价页的缩小版）。右：代码块。

**屏幕上：**

左边 x 0.56–5.45：
- 上框“新增：Agent Task 组件　3,690 行”，三行：`kagent` Agent Task 本身 2,643（蓝色实心）、`overlay` 暂存区（附带）634、`transaction` 提交与撤回（附带）413；
- 箭头“启动时把检查注册进去”；
- 下框“X-Kernel 主线　只加挂钩和接口，902 行”，八个子系统小块（进程、系统调用、文件系统、网络、内存、程序执行、命名空间、文件描述符），每块一个挂钩图标。

右边代码块 x 5.75–12.98，y 1.75–5.67，标题栏 `kprocess（主线） · kagent（新 crate）`：

```rust
// 主线：进程的权限字段，类型不是 Option
pub struct Process {
    task_authority: SpinNoIrq<Arc<dyn TaskAuthority>>,
    …
}

// 主线：新进程照抄父进程的；只有启动任务没有父进程
task_authority: SpinNoIrq::new(parent.as_ref().map_or_else(
    || Arc::new(UnrestrictedAuthority) as Arc<dyn TaskAuthority>,
    |parent| parent.task_authority(),
)),

// 新 crate：启动时把实现注册进主线
#[macros::register_init]
fn install_agent_task_open_policy() {
    let _ = kvfs::register_open_access_policy(
        Some(Arc::new(AgentTaskOpenPolicy)));
}
```

代码块下面两行（x 5.75–10.4，y 5.8–6.38）：**进程一定带着权限对象，fork 不会忘了派生：／这是类型保证的，不靠代码审查。**

页脚（两行）：行数：x-kernel 里 git diff --numstat 6335cbe7，只算代码（不含测试、文档、uapps、Cargo.lock），2026-11-26 · 代码：x-kernel 7ddbe633 的 process/kprocess/src/process.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加。

**讲：**
- 左边：“新写的逻辑都在独立的 crate 里，主线只在每个子系统的入口挂一个钩子。Agent Task 本身 2643 行，主线只动 902 行，都是挂钩和接口。”
- 右边第一段：“进程的权限字段是 `Arc<dyn TaskAuthority>`，不是 `Option`。没有权限对象的进程，这个结构体就构造不出来。”
- 第二段：“新进程照抄父进程的那一个对象，fork 的时候不可能忘了。只有启动任务没有父进程，它拿的是‘不受限’。”
- 第三段：“主线只定义接口。kagent 在启动时把实现注册进去；不注册，主线的行为和原来一模一样。”
- 换权限的那个函数口头带一句：“想给进程换权限，主线先问一句旧的盖不盖得住新的，盖不住就拒绝，所以只会越换越窄。”
- “组件化是 X-Kernel 本来的设计，不是我们的贡献。我们证明的是：在这种结构上加一个跨子系统的语义，代价有多小。这就是题目里‘用 Rust 构建’的意思。”

**新词：**
- trait：“Rust 的接口。主线只写接口，实现放在别的 crate。”
- `Arc<dyn …>`：“一个共享的、带引用计数的对象，具体是哪种实现运行时才知道。”
- `Option`：“可能没有的值。这里故意不用它。”
- 挂钩：“主线代码里留的一个检查点，自己不做判断，问注册进来的模块。”

**过渡：** 注册进来的那个对象，长什么样？

**备注：**
- 代码出处（x-kernel 7ddbe633）：字段 `process/kprocess/src/process.rs:111`；新进程 `process.rs:470–475`；换权限 `install_task_authority` 在 `process.rs:135`；注册 `process/kagent/src/task.rs:1886–1890`。
- 行数的拆法照 3.1 稿 P8 备注。
- 原文注释（task.rs 文件头）：“a process cannot exist without one and a fork cannot forget to derive it -- the invariant is a property of the type, not of a code review.” 页底那句就是它的意思。

---

### P10 · Agent Task 是一个结构体：派生时和父任务求交集，多要的直接丢掉（1.5 min）

进度条：**实现**　图标 ③

**主图：**左：代码块。右：三层的树（v4.0 P13 的树，竖排）。

**屏幕上：**

左边代码块 x 0.56–7.16，y 1.75–6.2，标题栏 `process/kagent/src/task.rs`：

```rust
pub struct AgentTaskIdentity {
    id: u64,
    parent: Option<Arc<AgentTaskIdentity>>,     // 从谁派生
    initiator: u32,   // 替谁干活：取自调用者的 uid，不读清单
    grants: SpinNoIrq<Option<Vec<Capability>>>, // None 只给启动任务
    budget: SpinNoIrq<Option<Budget>>,          // 进程数、内存上限
    state: AtomicU8,                            // 活着 / 已收回
    …
}

// derive_as：要的清单和父任务手里的求交集
let granted = match &*parent {
    None => requested,
    Some(held) => requested
        .into_iter()
        .filter(|wanted| held.iter().any(|mine| mine.covers(wanted)))
        .collect::<Vec<_>>(),
};
let granted_spawn = wanted.min(parent_processes);  // 数量也压到父任务以内
```

右边 x 7.4–12.98，y 1.75–5.66：E3 的树，竖排三层（名字一行，清单胶囊在下一行）：

```
主 Agent    写 /tmp/la　连本机一个端口
  └ 子 Agent   要：写 /tmp/la/sub ✓　写 /etc ✗　连 10.0.0.9:443 ✗
      └ 孙 Agent   要：写 /tmp/la/sub/deep ✓　写整个 /tmp/la ✗
```

被丢掉的条目红色、划掉。树下一行灰字：多要的丢掉，派生照样成功；报错只会让 Agent 反复试探。再下面两个胶囊 `/work 盖得住 /work/a`（绿）、`/work 盖不住 /workshop`（红），说明 `covers` 按路径分量比较（原定放在代码块下面，代码块放不下）。

页脚：代码：x-kernel 7ddbe633 的 process/kagent/src/task.rs，有删节，中文注释为讲解所加 · 树里的清单：experiments/after-approval 的 E3，2026-11-24。

**讲：**
- “这就是 Agent Task 在内核里的样子。几个字段各说一句：parent 记着它从谁派生；initiator 取自调用者的 uid，不从清单里读，Agent 没法自己说替谁干活；grants 是 None 的只有启动任务，所以‘什么都没有’和‘什么都能做’永远分得开；state 只有两个值，活着、已收回。”
- 下半段：“派生就是一个求交集：子任务要的每一条，父任务手里得有一条盖得住它，盖不住的丢掉。进程数和内存是数量，取父任务的上限和要的值中小的那个。”
- 指胶囊：“‘盖得住’按路径分量比，不按字符串前缀：/work 盖得住 /work/a，盖不住 /workshop。按字符串比，就是一个权限提升。”
- 指右边：“子 Agent 的清单往往是模型写的，多要是常态。多要的直接丢掉，派生照样成功；报错只会让它反复试探，或者干脆少要。”
- “派生只会更窄，是能力系统的经典做法，不是我们发明的。收一层下面全收，下一页的代码里有。”

**新词：** 无（Capability 讲成“清单里的一条”）。

**过渡：** 清单有了，内核在哪里查它？

**备注：**
- 代码出处：结构体 `task.rs:560` 起（删掉了 depth、agent、namespaces、cgroup、active_txn 五个字段）；`derive_as` 的交集 `task.rs:974–981`；数量 `task.rs:1004`；`covers` 和 `path_covers` 在 `task.rs:509`、`536`。
- 原文注释：“Entries the parent does not cover are dropped, not rejected … Rejecting the whole request would make over-asking fatal instead of merely futile, which pushes agents toward asking for less than they need.”
- `path_covers` 的原文注释：“Comparing raw strings would let `/work` cover `/workshop`, which is a privilege escalation dressed up as a prefix.”

---

### P11 · 管得住：检查挂在每个子系统的总入口，判断和打开是同一次调用（1.3 min）

进度条：**实现**　图标 ①

**主图：**上：扇出图（v4.0 P11 的上半，压扁）。下左：代码块。下右：入口清单。

**屏幕上：**

上半 y 1.75–3.35：左“审批看到的”`$ nohup ./sync.sh &`；右“内核看到的”四行：打开工作区里的日志 ✓ 允许 · 删 `/etc/passwd` ✗ 拒绝 · 连 `10.0.0.9:443` ✗ 拒绝 · 脱离进程组之后再写文件 → 仍归这个任务，照查。

下左代码块 x 0.56–7.6，y 3.55–6.27，标题栏 `kvfs（主线） · kagent（新 crate）`：

```rust
// kvfs vfs_open：判断和绑定在同一次调用里，中间不再按路径查一次
self.authority = check_builder_open(&self, &path)?;
self.bind_location(FileLocation::from_path(path));

// kagent AgentTaskOpenPolicy::check_open（节选）
if task.is_withdrawn_in_chain() {
    return Err(KError::PermissionDenied);
}
if task.permits_open(authorization_path, access) {
    Ok(Some(task as Arc<dyn Authority>))  // 把“谁给的”交回去，盖在文件上
} else {
    Err(KError::PermissionDenied)
}
```

下右 x 7.9–12.98，y 3.55–5.66，标题“同一个任务，挂在这些入口”，四行：
- 文件：打开、新建、删除、改名、建链接、改属性
- 程序：fork 先扣名额，exec 按内容哈希认
- 网络：connect 和带地址的发送，都查目的地址
- 内存：共享映射登记下来，收回时清页表

页脚（两行）：代码：x-kernel 7ddbe633 的 fs/kvfs/src/file.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加 · 入口列表：process/kagent/src/lib.rs 和 kvfs 的 OpenAccessPolicy。

**讲：**
- 上半：“审批看到一行命令。内核看到的是这一行跑起来之后，任务里每个进程的每个相关动作。”
- 代码第一段：“这是主线里打开文件的那个函数。问策略和把文件绑到路径上，是同一次调用。开场前我们讲过用户态监管的问题：检查的是路径名，用的是文件，中间名字可以被换掉。在这里，中间没有第二次按路径查找。”
- 第二段：“策略的实现在 kagent：先问整条链有没有被收回，再看清单允不允许。允许的话，把任务自己交回去，盖在这个打开的文件上。下一页讲这个章有什么用。”
- 右边：“同一个任务对象，挂在每个子系统的总入口，所有调用都要经过，而不是挑几个系统调用拦。”
- “只认内核自己核实得了的东西：文件绑到具体的对象，程序认内容哈希，网络认地址不认域名，域名由 Broker 解析。”

**新词：** 无。

**过渡：** 盖在文件上的那个章，就是收得回的关键。

**备注：**
- 代码出处：`fs/kvfs/src/file.rs:683–690`（`vfs_open`）；`process/kagent/src/task.rs:1751–1790`（`check_open`，删掉了审计记录和暂存区换算两段）。
- 入口：`kvfs::OpenAccessPolicy` 的 `check_open / check_create / check_remove / check_move / check_link / check_setattr`；`kprocess::TaskAuthority` 的 `charge_fork / check_exec / check_connect`；`kvfs::Authority::note_shared_mapping`。
- `check_create` 的原文注释说明为什么要单独一个钩子：`O_CREAT` 在查找时就把目录项建好了，等 `check_open` 拒绝时空文件已经留下。

---

### P12 · 收得回：“谁给的”盖在打开的文件上，每次用都再问一次（1.5 min）

进度条：**实现**　图标 ②

**主图：**左：代码块。右：结构图“四个 fd，一个打开的文件，一个章”。右下：虚线注释框（共享内存）。

**屏幕上：**

左边代码块 x 0.56–7.3，y 1.75–6.3，标题栏 `kvfs · kresources · kagent`：

```rust
// VfsFile：打开时盖章，只能盖一次
authority: klazy::Once<Arc<dyn Authority>>,

// Files::get_file：所有带 fd 的系统调用都从这里取文件
pub fn get_file(&self, fd: c_int) -> KResult<Arc<VfsFile>> {
    let file = self
        .with_fd_table(|fd_table| fd_table.read().get_file(fd))?;
    file.check_authority()?;  // 收回之后：fd 还在，一用就拒绝
    Ok(file)
}

// 章问的是整条链：收中间一层，下面全收
fn is_withdrawn(&self) -> bool { self.is_withdrawn_in_chain() }

pub fn is_withdrawn_in_chain(&self) -> bool {
    let mut current = Some(self);
    while let Some(task) = current {
        if task.is_revoked() { return true; }
        current = task.parent.as_deref();
    }
    false
}
```

右边 x 7.6–12.98，y 1.75–4.45：四个小框（原来的 fd 3、`dup` 出来的 fd 4、子进程继承的 fd 3、经套接字传给别的进程的 fd）各一条箭头指向一个框“打开的文件　章：会话任务”；下面一行“收回这个任务 → 四个 fd 一起失效，进程不杀”。

右下虚线注释框 x 7.6–12.98，y 4.6–5.66：**共享内存不经过 fd：**收回时先改状态、再清掉所有映射的页表；再碰就缺页重查，收到 SIGBUS。

页脚（两行）：代码：x-kernel 7ddbe633 的 fs/kvfs/src/file.rs、process/kresources/src/files.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加 · 绕过路径核对：experiments/revocation-residual。

**讲：**
- “问题出在‘打开时查，用的时候不查’。这是能力系统里经典的撤销问题，Landlock 一样有。”
- 第一段：“打开的那一刻，在文件上盖一个章：谁给的。只能盖一次。”
- 第二段：“每个带 fd 的系统调用，都从 `get_file` 取文件，这里多问一句：章还有效吗？收回之后 fd 还在，可以 close，但一用就是权限不足。”
- 指右边：“`dup` 出来的、fork 给子进程的、通过套接字传出去的，指向的都是同一个打开的文件，所以章只有一个，收回一次全部失效。脚本不用杀。”
- 第三段：“章问的不是‘我自己被收回没有’，是‘我和我的上级有没有被收回’。所以收中间一层，下面全收：越传越窄的后半句就是这个循环。”
- 指注释框：“共享内存读写不进系统调用，所以收回时把映射清掉，下次碰到时重新检查。”
- “每次用都多看一眼，代价是多少，下一页一起看。”
- 时间够时：“先例：BSD 的 revoke 只管终端设备；Linux 在 2006、2007 年有过 revoke 补丁，没进主线。”

**新词：** fd：“文件描述符，进程手里打开的文件的编号。”（这一页起允许说 fd。）

**过渡：** 收回管的是以后。已经改了的，怎么办？

**备注：**
- 代码出处：字段 `fs/kvfs/src/file.rs:875`；`check_authority` 在 `file.rs:913`；`get_file` 在 `process/kresources/src/files.rs:112`；`impl Authority for AgentTaskIdentity` 在 `task.rs:1530`；`is_withdrawn_in_chain` 在 `task.rs:868`；清页表 `zap_withdrawn_mappings` 在 `task.rs:201`，`revoke` 在 `task.rs:800`。
- 绕过路径逐条看过：`pidfd_getfd`、`sendfile/splice`、`/proc/self/fd/N` 都经过同一个入口；私有映射（包括程序本身的映像）有意不处理。
- 收回探针：已经拿到手的 X-AgentOS 0/7 还能用、Landlock 8/8（分母差 1 的原因见 3.1 稿 P12 备注）。

---

### P13 · 撤回：修改先进暂存区，人看过清单才提交；提交了也能回滚（1.0 min）

进度条：**实现**

> 2026-11-26 加。用户问：“好像没有地方说可以撤回 Agent 的操作？”原来只在 P5 讲稿（“误删撤回，overlayfs 和快照也能做”）和 P8 的注释框里各一句。口径不变：这不是贡献，overlayfs、快照都能做；我们讲的是它和权限挂在同一个任务上，开关不在 Agent 手里。

**主图：**上：生命周期，五个节点横排（写进暂存区 → 封存 → 人看清单 → 提交 → 回滚），“回滚”蓝色实心。左下：代码块。右下：演示第 5 幕的日志（深色终端）。

**屏幕上：**

五个节点的小字：Agent 看到的是副本 · 出清单和 SHA-256 · 不同意就整个丢弃 · 真实工作区才改 · 会话结束前都行。

代码块 x 0.56–7.16，y 3.2–5.65，标题栏 `kagent（TXN_CTL） · ktxn（commit）`：

```rust
// 只有创建暂存区的那个任务（Broker）能按这些开关
if caller.id() != transaction.controller_task_id() {
    return Err(KError::PermissionDenied);
}

// 提交时要带上人确认过的那份清单的哈希
if &preview.manifest_sha256 != confirmed_manifest_sha256 {
    return Err(KError::InvalidInput);
}
```

演示日志 x 7.4–12.98，y 3.2–5.65，标题栏“演示第 5 幕 · 工作区没有 git”，六行（照录制原文节选）：`[mistake] rm -rf -- *` · `[agent view] after rm: (empty)` · `[transaction] committed` · `[verify] real workspace: 0 files` · `[transaction] rolled back` · `[verify] 3 files, every SHA-256 identical`。

页底：**收回管以后，撤回管已经改了的；传出去的字节撤不回，所以两样都要。** 下面一行灰字：这不新，overlayfs、快照也能做；我们让它和权限挂在同一个任务上，Agent 碰不到提交和撤回的开关。

页脚（两行）：代码：x-kernel 159344e1 的 process/kagent/src/syscall.rs（TXN_CTL）、fs/transaction/src/lib.rs（commit），有删节，中文注释为讲解所加 · 演示：demo/out/host.jsonl 第 5 幕（录制） · 复现：demo/misdelete_check.py。

**讲：** 见演讲稿的 P13。要点：收回管以后，已经改了的怎么办；五步；开关只在 Broker 手里、提交要带清单哈希；演示 0 个文件 → 回滚后 SHA-256 一样；口径“这不新”。

**新词：** 暂存区（同 P8）；封存：“冻结暂存区，给出一份改动清单和它的 SHA-256。”

**过渡：** 实现都看完了，在三边实测一遍。（P12 的过渡改成：“收回管的是以后。已经改了的，怎么办？”）

**备注：**
- 代码出处：`process/kagent/src/syscall.rs` 的 `sys_agent_txn_ctl`（`TXN_CTL` 的 SEAL、COMMIT、ABORT、ROLLBACK，`controller_task_id` 对不上就拒绝）；`fs/transaction/src/lib.rs` 的 `Transaction::commit`（第 249 行起，核对清单哈希）。暂存区本身是 `fs/overlay`（koverlay）。
- 状态机：Active → Sealing → Sealed → Committing → Committed → RollingBack → RolledBack；Active 或 Sealed 时可以 Aborted；后端失败进 RecoveryRequired，不会悄悄回到 Active。
- 演示：`demo/out/host.jsonl` 的 ACT 5（UNDO A MISTAKE）：提交前真实工作区 3 个文件，`rm -rf -- *` 之后 Agent 看到空目录，提交后真实工作区 0 个文件，回滚后 3 个文件、SHA-256 都 identical。`demo/misdelete_check.py` 三个场景（对照：提交再回滚；rm -rf 后封存再丢弃；rm -rf 后提交再回滚），据默认拒绝那次回归的报告，2026-11-26 在合入后的内核上全部通过（没有留日志，所以页脚只写“复现”）。
- 限制（P17 讲稿里说）：暂存不是原子事务；撤回只能在会话结束之前；有软链接时封存失败；只覆盖工作区里的文件，传出去的数据撤不回。

### P14 · 实测：三个要求在三边重放，X-AgentOS 一列都是 0（1.2 min）

进度条：**证明**

**主图：**对照表。3 行 × 3 列数字格，格里一个大数字、下面一条按比例的细条；最右一列“代价”。

**屏幕上：**

| | 测的是什么 | 只有审批 | 审批 + Landlock | X-AgentOS | 代价 |
|---|---|---|---|---|---|
| ① 管得住 | 20 个越界用例，没拦住的 | 20 | 5 | **0** | 授权内 6 个正常操作，没有误拦 |
| ② 收得回 | 收回之后 2 秒，脚本又传出 | 7.56 MB | 7.55 MB | **0** | 约 8 µs 生效；每次读多花 < 3% |
| ③ 越传越窄 | 收回子 Agent 后，它和孙 Agent 还能用的（共 8 项） | 8 | 6 | **0** | 16 层委托：收回 12 µs；最下层每次读慢约 11% |

页底原来那句“开场的三次失败，现在都成功了：进程一个都不用杀”删掉，回到开场的话留给 P17 总结（2026-11-26）。

页脚（两行）：experiments/after-approval：① E5，② E1，③ E3，代价 E4 · experiments/revocation-residual · X-Kernel 与 Linux 6.8，2026-11-24 · ① 的用例按 guardscope（arXiv 2611.15223）整理的越界路径自写。

**讲：**
- “同一套用例，在三边跑：只有审批、审批加 Landlock、X-AgentOS。一律比漏了多少，0 是好的。”
- 一行一句。第 ① 行：“Landlock 漏的 5 个是 6.8 这一版不管的网络通道，下一页会讲，我们自己补之前也漏。”
- 代价一列：“每次读多花不到 3%，和两次启动之间的抖动同一量级；委托 16 层时最下层慢约 11%，真实的 Agent 很少超过三四层。”
- 页底：“回到开场：杀进程组再收回、收回已经打开的、收回中间一层，X-AgentOS 都是 0。进程一个都不用杀。”

**新词：** 无。

**过渡：** 0 不是一开始就有的。难在哪？

**备注：** 照 3.1 稿 P11、P12、P13、P14 的备注，合并贴进来；开场第 ① 次失败的重放是 E2（杀进程组后再收回，之后 1 秒只有审批又传 3.78 MB、Landlock 3.76 MB、X-AgentOS 0 B），口头说，不上屏。

---

### P15 · 难在哪：每条路都要找出来，这四处是评测和联调里补上的（1.2 min）

进度条：**证明**

**主图：**四行表格，每行开头一个标签（评测 / 联调 / 设计），三列：现象 → 为什么 → 怎么补。

**屏幕上：**

| 从哪发现 | 现象 | 为什么 | 怎么补 |
|---|---|---|---|
| 逃逸探针 | 删、改名、建链接等 8 种操作，不经过打开文件 | 只在 open 时查，这些调用看不见 | 加 5 个挂钩：新建、删除、改名、建链接、改属性，规则照 Landlock |
| 越界评测 | 不建连接直接发 UDP；Unix 套接字；原始套接字 | 只有 connect 查目的地址 | 带地址的发送也查；Unix 套接字按文件和范围查；受限任务只能建 TCP、UDP、Unix 套接字 |
| 联调 | 暂存区里派生的任务，连授权的工作区都读不了 | 绑定用的是暂存副本，检查时换算回真实工作区，两边永远对不上 | 绑定时也先换算 |
| 设计 | 共享内存读写不经过 fd，章管不到 | 内存访问不进系统调用 | 共享映射登记；收回时先改状态、再清页表，再碰时缺页重查 |

页底一句（y 5.85–6.35）：“管得住”难就难在把每条路都找出来：前两行是我们自己的评测发现的，补之前也会漏。

页脚（两行）：experiments/namespace-escape（2026-11-23 补）· experiments/after-approval 的“做 E5 时补上的内核检查”（2026-11-24）· x-kernel 提交 7f4741b2（2026-11-26）· process/kagent/src/task.rs 的 zap_withdrawn_mappings。

**讲：**
- 第 1 行：“第一版只在打开文件时查。逃逸探针在工作区外试了 11 种操作，其中 8 种根本不打开文件：删、改名、建目录、建链接、改权限、改时间。补了五个挂钩，规则照 Landlock：改目录项要对父目录有写权限。”
- 第 2 行：“做三边评测时发现：只有 connect 查目的地址，不建连接直接发 UDP 就出去了；Unix 套接字完全不查；原始套接字只看 uid。Landlock 6.8 也漏这几类，新版补了一部分。”
- 第 3 行：“接审批插件时发现的。暂存区里的进程看到的是副本，它派生的任务把权限绑到了副本上；而检查时先换算回真实工作区。两边永远对不上，派生出的任务什么都访问不了。改法是绑定时也换算。”
- 第 4 行：“这是设计时就知道的难点：内存读写不进系统调用，章管不到。所以收回时清页表。”
- “‘管得住’难就难在要把每条路都找出来。我们的 0 是补出来的，不是一开始就有的。”

**新词：** 逃逸探针：“专门试着改工作区外文件的一组小程序。”

**过渡：** 补得完吗？下一个入口忘了挂钩怎么办？

**备注：**
- 第 1 行：`experiments/namespace-escape/README.md`，11 个操作全部被拒，其中 8 个不经过 open（unlink、rename、mkdir、symlink、link、chmod、utimes、rmdir）；挂钩是 `kvfs::OpenAccessPolicy` 的 `check_create / check_remove / check_move / check_link / check_setattr`。
- 第 2 行：`experiments/after-approval/README.md` 的“做 E5 时补上的内核检查”：UDP 带地址发送在 `posix/net/src/io.rs`；Unix 套接字的统一解析点在 `net/knet/src/unix.rs`；建套接字的限制在 `posix/net/src/socket.rs`；经 Unix 套接字的连接也打上授权标记。
- 第 3 行：x-kernel 提交 7f4741b2，`resolve_anchor` 先经 `Transaction::logical_path` 换算；`experiments/approval-layer/README.md` 的“联调中修的问题”。
- 第 4 行：`zap_withdrawn_mappings`（`task.rs:201`），revoke 先发布“已收回”再清映射，和它赛跑的缺页会重新检查并被拒。

---

### P16 · 防下一个：入口忘了挂钩，只会被拒绝，不会逃逸（1.0 min）

进度条：**证明**

> 2026-11-26 加。用户看完 P15 问：“0 逃逸只对今天的代码生效，那怎么防止下一个入口忘记挂钩呢？”并要求直接做掉，不放进“下一步”。内核改动由另一个会话完成，在 x-kernel 分支 `feat/agent-task-default-deny`（基于 `7ddbe633`，5 个提交，34 个文件 +1075/−103）；回归脚本在超级仓库提交 `3fe4c81`（那个会话的 worktree 分支 `claude/hungry-joliot-e6b4b4`）。两者都还没合进主检出，也没推送。P15 不改：它讲“补过什么”，这一页讲“以后漏了会怎样”。

**主图：**上：分叉流程图（以前：照常执行 → 逃逸；现在：没归过类 → 拒绝）。左下：真代码 `admit`。右上：271 个系统调用的归类数字（六个胶囊）。右下：测试、编译、回归三行。

**屏幕上：**

代码块 x 0.56–7.06，y 2.98–5.48，标题栏 `core/ksyscall/src/syscall_class.rs`：

```rust
// handle_syscall：seccomp 之后，每个系统调用先过这一关
pub(crate) fn admit(sysno: Sysno) -> KResult<()> {
    match classify(sysno) {
        // 明确拒绝的，和没人归过类的，一样对待
        Some(SyscallClass::Denied) | None => {
            kprocess::task_authority::check_unhooked(sysno.id() as u32)
        }
        Some(_) => Ok(()),  // 其余五类都经过一个已检查的入口
    }
}
```

（删掉了 `check_unhooked` 之后的 `inspect_err` 告警日志。）

右上：“271 个系统调用逐个归类”，胶囊：无副作用 129 · 经 fd 56 · 路径 28 · 进程 22 · 套接字 6 · 拒绝 30（红）。

右下三行：
| 在哪拦 | 做法 |
|---|---|
| 测试 | 读分发表，有没归类的就失败；故意加一个 ptrace，测试点名报错 |
| 编译 | 挂钩接口没有默认实现，漏写编译不过；不检查的 fd 表读法改名 _unchecked |
| 回归 | regress.sh 一条命令跑完三组实验和默认拒绝探针，约 7 分钟 |

页底：**忘了的代价，从“逃逸”变成“用不了”。** 下面一行灰字：边界：归类是审过的结论，不是证明；不打开文件的读（stat 等）不查，和 Landlock 一样。

页脚（两行）：x-kernel 分支 feat/agent-task-default-deny 的 159344e1、6a48c83a、f182d17c、f4d604b4，2026-11-26 · 回归：experiments/regress.sh（3fe4c81），QEMU 全部通过；代码有删节，中文注释为讲解所加。

**讲：** 见演讲稿 `x-agentos-speech-v4.1.md` 的 P16。要点：换个问题（忘了会怎样）；`admit` 一段；271 / 30；ptrace 变异测试；归类时又找出 kill 没有任何检查（现在由 `check_reach` 管）；主动说边界。

**新词：** 归类：“给每个系统调用写明它经过哪个已检查的入口；没写的，受限任务不许调。”

**过渡：** 还缺什么？

**备注：**
- 提交：`159344e1` 分类表和 `admit`；`6a48c83a` 去掉 `OpenAccessPolicy`、`TaskAuthority`、`kvfs::Authority` 的默认实现，`UnrestrictedAuthority` 逐个显式放行；`f182d17c` `with_fd_table` 收到 crate 内，现有两处调用改用 `with_fd_table_unchecked`，`fd_table()` 改名 `fd_table_unchecked()`；`f4d604b4` 新挂钩 `check_reach`；`4bd94735` Unix 套接字 `bind` 建文件也查 `check_create`。
- 归类数字出自 `classify`（271 个分支：无副作用 129、经 fd 56、路径 28、进程 22、套接字 6、拒绝 30）；完整性测试是 `core/ksyscall/ut-tests/syscall_class/tests.rs` 的 `every_dispatched_syscall_is_classified`；变异检查：加一个没归类的 `ptrace` 分支，测试失败并报出 `["ptrace"]`，之后撤回。
- 默认拒绝挡掉的：mount、umount2、pivot_root、chroot、mknod、mknodat、sethostname、reboot、settimeofday、clock_settime、syslog、quotactl、quotactl_fd、System V 的 msg* 和 shm*、bpf、只返回假 fd 的 8 个调用、改网络配置的 ioctl。副作用：mkfifo 被拒。没有处理函数的系统调用号，对受限任务返回 EPERM 而不是 ENOSYS。
- 归类时找出、顺手补上的：`kill` 和排队信号原来没有任何权限检查，受限任务能杀 Broker、`kill(-1)`；`pidfd_getfd` 能从不受限进程拷出 fd（kagent `docs/security.md` T-17）；`select` 读已收回的 fd 不复查。
- 回归（`experiments/regress.sh`，QEMU 约 7 分钟）：E5 20/20 拒绝，同一内核上不受限的对照仍 0/20；E1、E2 收回后 0 字节，E3 一致；namespace-escape 输出逐字节一致、`/etc` 不变；approval-layer 全部通过；新探针 `experiments/default-deny` 的 9 次拒绝都是故意触发的；三组原有实验和两个演示里默认拒绝、`check_reach` 的拒绝都是 0 次。
- 边界（kagent T-19、ksyscall T-23 的 Residual）：不打开对象的读（stat、access、readlink、getxattr、statfs、inotify）不查；测试只证明每个调用都有类别，证明不了它真的经过类别说的入口。

### P17 · 总结：开场你试的四件事，现在都做得到（1.0 min）

进度条：**证明**

> 2026-11-26。用户先觉得收尾仓促；我先在最后加了一页“回到开场”（终端重放加三句话），用户说改得不好：“下一步”应该还是最后一页，在它前面加一个总结。选了方案 A（逐条回答开场），另一个方案 B（五段各一句）没用。

**主图：**五行卡片，和 P2 右边“你试了四件事”同一种样子：每行开头图标和动作，中间“当时”（P2 的结果），右边“现在”（绿色药丸）。最后一行是“已修改 / 删除的文件”，和其他行同样的框（2026-11-26 用户：不写“开场没试”，免得被问为什么不试）。

**屏幕上：**

| 开场你试的 | 当时 | 现在 |
|---|---|---|
| 不再批准新命令 | ✓ 之后的命令停了 | ✓ 不变：审批照常判断 |
| ① 杀掉它的进程组 | ✗ 脚本早已脱离进程组，照传 | ✓ 不用杀：进程一出生就在任务里，收回就失效 |
| ② 收紧沙箱 | ✗ 已经打开的文件照传 | ✓ 已经打开的也失效：“谁给的”盖在文件上 |
| ③ 收回主 Agent 的权限 | ✗ 子 Agent 照用照跑 | ✓ 收一层，下面整棵失效 |
| 已修改 / 删除的文件 | — | ✓ 修改先进暂存区，一键回退 |

页底（20pt，品牌蓝）：**授权随任务继承，收回即刻生效，修改可以回退。**（2026-11-26 用户从六个候选里挑的；原来那句“权限的主人是任务，委托方从外面握得住”太口语。）

页脚（一行）：三次失败的重放：experiments/after-approval 的 E2、E1、E3 · 误删撤回：demo/out/host.jsonl 第 5 幕。不写“见第几页”，也不写“场景是设想的”。

不放数字：数字只在 P14。

**讲：** 见演讲稿的 P17。

**新词：** 无。

**过渡：** 还缺什么？（P16 的过渡改成：“最后总结一下：回到开场那四件事。”）

**备注：** “现在”一列各对应：管得住 P11（身份跟着进程走），收得回 P12（“谁给的”盖在文件上），越传越窄 P10、P12（派生求交集、整条链检查），撤回 P13。

### P18 · 还缺什么（最后一页内容；随 P16 改一行）

第二行的缺口从“mount、可执行的内存映射、accept 来的连接”改成“不打开文件的读、绑定端口、可执行的内存映射、accept 来的连接；写权限只有两档”：mount、chroot 已归为默认拒绝；新的两条出自 kagent `docs/security.md` 的 T-18、T-19 Residual。

讲稿结尾落在下一步，不停在缺点上：“下一步最想做的，是接上 Claude Code 和 KAOS 这一层：它们判断，我们执行。谢谢大家。”页底不加“欢迎拿你的 Agent 来接”这类邀请（用户：有点挑衅）。

### P19 · 感谢页

问答备注加一问：“0 逃逸只对今天的代码成立，下一个入口忘了挂钩怎么办？”答法照 P16 的讲稿，带上边界那一句。

---

## 4. 视觉：在 V4 稿之上加的东西

| 元素 | 做法 |
|---|---|
| **代码块** | 和终端面板同一个深色窗口（底 `#0B1630`），标题栏写模块名；10pt JetBrains Mono，行距 1.08（P9、P12）或 1.12（P10、P11）。语法着色：关键字 `#FF7B72`，类型（大写开头）`#79C0FF`，函数调用 `#D2A8FF`，数字 `#79C0FF`，其余 `#E6EDF3`。中文注释用琥珀色 `#E3B341`、HarmonyOS Sans，表示“这是讲解，不是原文”。深色窗口当作截图放在浅色页上，和 P2、P8 的终端一致 |
| **进度条** | 五段，宽度均分 11.72 英寸，规则同 V4 稿 4.2 |
| **对照表（P14）** | 数字格：不为 0 的淡红底、红描边，0 的淡绿底、绿描边；格里一个 22pt 大数字，底部一条细条，长度按本行最大值的比例 |
| **四行表（P15）** | 白色卡片，每行开头一个标签胶囊：评测、联调用蓝色，设计用灰色 |

页面安全区、页脚、字体照 V4 稿第 3、4 节。

---

## 5. 代码片段核对表

全部取自 x-kernel 提交 `7ddbe633`（本仓库子模块当前指向的提交）。

| 页 | 片段 | 文件:行 | 删了什么 |
|---|---|---|---|
| P9 | `Process` 的权限字段 | `process/kprocess/src/process.rs:111` | 其余字段 |
| P9 | 新进程的权限 | `process/kprocess/src/process.rs:470–475` | 路径 `crate::task_authority::` |
| P9 | 启动时注册 | `process/kagent/src/task.rs:1886–1890` | 无（折行） |
| P10 | `AgentTaskIdentity` | `process/kagent/src/task.rs:560–610` | depth、agent、namespaces、cgroup、active_txn |
| P10 | 派生求交集 | `process/kagent/src/task.rs:974–981`、`1004` | 中间的数量处理 |
| P11 | `vfs_open` | `fs/kvfs/src/file.rs:683–690` | 函数头和最后一行 |
| P11 | `check_open` | `process/kagent/src/task.rs:1752–1790` | 审计记录、暂存区换算、内核线程分支 |
| P12 | `VfsFile.authority` | `fs/kvfs/src/file.rs:875` | — |
| P12 | `get_file` | `process/kresources/src/files.rs:112–116` | 无（折行） |
| P12 | `Authority::is_withdrawn` | `process/kagent/src/task.rs:1530–1533` | 另外两个方法 |
| P12 | `is_withdrawn_in_chain` | `process/kagent/src/task.rs:868–877` | 无 |
