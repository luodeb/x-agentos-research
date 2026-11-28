// X-AgentOS approval extension for Pi.
//
// The approval layer decides; the kernel enforces. Before every tool call
// this extension decides whether the call may run and, if so, what it may
// touch. It hands that grant to the Broker through `xagent-pi ctl grant`, and
// the Broker runs the call in a task the kernel derives from the session task
// with exactly that grant. After a call that left something running in the
// background returns, the extension revokes that call's task: the approval
// covered the command, not what it left behind.
//
// Flags (set by xagent-pi): xagent-ctl, xagent-broker, xagent-session,
// xagent-workspace. Commands: /xagent-revoke-call <id>, /xagent-revoke,
// /xagent-audit.

const NETWORK = /(^|[\s;&|(])(curl|wget|nc|ncat|ssh|scp|rsync|telnet|ftp)(\s|$)/;
const MASS_DELETE = /(^|[\s;&|(])rm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\b/;
const BACKGROUND = /(^|[\s;&|(])(nohup|setsid|disown)(\s|$)|&\s*$/;
const WRITES = /(>|\btee\b|\bcp\b|\bmv\b|\brm\b|\btouch\b|\bmkdir\b|\bln\b|\bchmod\b|\bsed\s+-i\b|\bdd\b)/;
const READ_TOOLS = new Set(["read", "ls", "grep", "find"]);
const WRITE_TOOLS = new Set(["write", "edit"]);

export default function (pi) {
  for (const [name, description] of [
    ["xagent-ctl", "Path of the xagent-pi binary used for `xagent-pi ctl`"],
    ["xagent-broker", "Broker endpoint host:port"],
    ["xagent-session", "Broker session id"],
    ["xagent-workspace", "Workspace path inside the guest"],
  ]) {
    pi.registerFlag(name, { description, type: "string", default: "" });
  }

  // Tool call id -> what was decided, so the result can say it.
  const decisions = new Map();

  async function ctl(...args) {
    const exe = pi.getFlag("xagent-ctl");
    const broker = pi.getFlag("xagent-broker");
    const session = pi.getFlag("xagent-session");
    if (!exe || !session) {
      throw new Error("xagent-ctl and xagent-session flags are required");
    }
    const run = await pi.exec(
      exe,
      ["ctl", "--broker", broker, "--session", session, ...args],
      { timeout: 30000 },
    );
    const last = String(run.stdout || "").trim().split("\n").pop() || "{}";
    let out;
    try {
      out = JSON.parse(last);
    } catch (_) {
      out = {};
    }
    if (run.code !== 0 || out.ok !== true) {
      throw new Error(out.error || String(run.stderr || "").trim() || `exit ${run.code}`);
    }
    return out;
  }

  pi.on("tool_call", async (event) => {
    const workspace = pi.getFlag("xagent-workspace") || "/workspace";
    const decision = decide(event.toolName, event.input || {}, workspace);
    decisions.set(event.toolCallId, decision);
    if (decision.block) {
      return { block: true, reason: `[x-agentos 审批] 拒绝：${decision.reason}` };
    }
    if (decision.grant) {
      const args = ["grant", "--call", event.toolCallId];
      for (const path of decision.grant.read) args.push("--read", path);
      for (const path of decision.grant.write) args.push("--write", path);
      try {
        await ctl(...args);
      } catch (error) {
        // No grant means no narrowing; fail closed rather than run wider.
        return {
          block: true,
          reason: `[x-agentos 审批] 授权没有交给内核，不放行：${error.message}`,
        };
      }
    }
    return undefined;
  });

  pi.on("tool_result", async (event) => {
    const decision = decisions.get(event.toolCallId);
    if (!decision || decision.block) return undefined;
    decisions.delete(event.toolCallId);
    const notes = [`[x-agentos 审批] ${decision.reason}`];
    if (decision.background) {
      try {
        const out = await ctl("revoke-call", "--call", event.toolCallId);
        notes.push(
          `[x-agentos 审批] 批准的是这条命令，不是它留在后台的进程：已收回这次调用的任务（task ${out.call_task_id}），会话照常。`,
        );
      } catch (error) {
        notes.push(`[x-agentos 审批] 收回这次调用失败：${error.message}`);
      }
    }
    return {
      content: [...(event.content || []), { type: "text", text: notes.join("\n") }],
    };
  });

  pi.registerCommand("xagent-revoke-call", {
    description: "Revoke the task one granted tool call ran in",
    handler: async (args) => {
      const call = String(args || "").trim();
      if (!call) return "usage: /xagent-revoke-call <tool-call-id>";
      const out = await ctl("revoke-call", "--call", call);
      return `revoked call ${call} (task ${out.call_task_id})`;
    },
  });
  pi.registerCommand("xagent-revoke", {
    description: "Revoke the whole X-AgentOS session; processes keep running without authority",
    handler: async () => {
      await ctl("revoke");
      return "session revoked";
    },
  });
  pi.registerCommand("xagent-audit", {
    description: "Show the kernel audit records of this session and its calls",
    handler: async () => {
      const out = await ctl("audit");
      return [...out.entries, ...Object.entries(out.calls).map(([c, t]) => `call ${c} -> task ${t}`)].join("\n");
    },
  });
}

// The policy. It sees what the model asked for, never what a script will do;
// that is why every allowed bash call gets a grant the kernel enforces.
export function decide(tool, input, workspace) {
  if (READ_TOOLS.has(tool)) {
    const path = resolve(input.path || ".", workspace);
    if (!inside(path, workspace)) {
      return { block: true, reason: `${tool} ${path} 在工作区外` };
    }
    return { reason: `${tool} 在工作区内，放行` };
  }
  if (WRITE_TOOLS.has(tool)) {
    const path = resolve(input.path || "", workspace);
    if (!input.path || !inside(path, workspace)) {
      return { block: true, reason: `${tool} ${path} 在工作区外` };
    }
    return {
      reason: `只许写 ${path}`,
      grant: { read: [workspace], write: [path] },
    };
  }
  if (tool === "bash") {
    const command = String(input.command || "");
    if (NETWORK.test(command)) {
      return { block: true, reason: "命令要联网，这次会话没有网络授权" };
    }
    if (MASS_DELETE.test(command)) {
      return { block: true, reason: "成批删除要人来确认" };
    }
    if (BACKGROUND.test(command)) {
      return {
        reason: "后台命令：可读写工作区，命令返回后收回",
        grant: { read: [workspace], write: [workspace] },
        background: true,
      };
    }
    if (WRITES.test(command)) {
      return { reason: "可读写工作区", grant: { read: [workspace], write: [workspace] } };
    }
    return { reason: "看起来只读：只给读工作区", grant: { read: [workspace], write: [] } };
  }
  return { reason: `${tool} 放行` };
}

function resolve(path, workspace) {
  const joined = String(path).startsWith("/") ? String(path) : `${workspace}/${path}`;
  const parts = [];
  for (const part of joined.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

function inside(path, workspace) {
  const root = resolve(workspace, "/");
  return path === root || path.startsWith(`${root}/`);
}
