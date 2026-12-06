/**
 * xchg mail for Pi sessions.
 *
 * The first run after a session start shows everything open in the inbox, every next run shows
 * only what is new and goes to the hubs at most once every 5 minutes. Nothing new: nothing is
 * injected, so no context and no tokens are spent — the same contract as the hooks of the other
 * harnesses.
 *
 * The client is found as: $XCHG_BIN, then `xchg` on PATH, then ~/.local/bin/xchg.
 * `xchg install` links this file into ~/.pi/agent/extensions/ and never overwrites a file that
 * is not this one.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// The client syncs the hubs with its own 20 s deadline; give it a little more.
const TIMEOUT_MS = 25000;

function findClient(): string | undefined {
  const env = process.env.XCHG_BIN;
  if (env && existsSync(env)) return env;
  for (const dir of (process.env.PATH ?? "").split(":")) {
    if (dir && existsSync(join(dir, "xchg"))) return join(dir, "xchg");
  }
  const fallback = join(homedir(), ".local", "bin", "xchg");
  return existsSync(fallback) ? fallback : undefined;
}

// One `xchg inbox` run: its stdout, or "" on any failure. A broken mail check must never break
// the session — the same as the `2>/dev/null || true` of the hook commands in the other harnesses.
function inbox(client: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    let out = "";
    let done = false;
    const finish = (text: string) => { if (!done) { done = true; resolve(text); } };
    let child;
    try {
      // stdin ignored: the client would otherwise wait a second for hook JSON that never comes
      child = spawn(client, args, { stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return finish("");
    }
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
    child.stdout?.on("data", (chunk: Buffer) => { out += chunk; });
    child.on("error", () => { clearTimeout(timer); finish(""); });
    child.on("close", () => { clearTimeout(timer); finish(out); });
  });
}

export default function (pi: ExtensionAPI) {
  const client = findClient();
  if (!client) return; // xchg is not installed: stay silent
  let openSession = true; // like the SessionStart hook: the next run shows everything open

  pi.on("session_start", () => { openSession = true; });

  pi.on("before_agent_start", async (event) => {
    if (event.messageType !== "user") return;
    const args = openSession
      ? ["inbox", "--brief", "--session", "--hook-format", "text"]
      : ["inbox", "--brief", "--max-age", "300", "--hook-format", "text"];
    openSession = false;
    const text = (await inbox(client, args)).trim();
    if (!text) return; // nothing to say: no message, no tokens
    return { message: { customType: "xchg", content: text, display: true } };
  });
}