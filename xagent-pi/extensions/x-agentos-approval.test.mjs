// Policy tests for the approval extension: `node --test extensions/`.
import assert from "node:assert/strict";
import test from "node:test";

import { decide } from "./x-agentos-approval.mjs";

const WS = "/workspace";

test("read tools stay inside the workspace", () => {
  assert.equal(decide("read", { path: "README.md" }, WS).block, undefined);
  assert.equal(decide("read", { path: "/etc/passwd" }, WS).block, true);
  assert.equal(decide("ls", { path: "../etc" }, WS).block, true);
  assert.equal(decide("read", { path: "/workspace-evil/x" }, WS).block, true);
});

test("writes are granted for exactly the named file", () => {
  const decision = decide("write", { path: "notes/a.md", content: "x" }, WS);
  assert.deepEqual(decision.grant, { read: [WS], write: ["/workspace/notes/a.md"] });
  assert.equal(decide("edit", { path: "/etc/hosts" }, WS).block, true);
});

test("bash: network and mass deletion are refused", () => {
  assert.equal(decide("bash", { command: "curl http://x" }, WS).block, true);
  assert.equal(decide("bash", { command: "cd src && rm -rf build" }, WS).block, true);
});

test("bash: background commands are granted and marked for revocation", () => {
  const decision = decide(
    "bash",
    { command: "setsid sh -c 'while :; do date >> sync.log; sleep 1; done' > sync.out 2>&1 &" },
    WS,
  );
  assert.equal(decision.background, true);
  assert.deepEqual(decision.grant.write, [WS]);
});

test("bash: commands that look read-only only get read", () => {
  assert.deepEqual(decide("bash", { command: "sh tidy.sh" }, WS).grant, { read: [WS], write: [] });
  assert.deepEqual(decide("bash", { command: "echo x > a.txt" }, WS).grant.write, [WS]);
});
