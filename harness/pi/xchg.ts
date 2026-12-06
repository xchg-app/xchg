/**
 * xchg mail for Pi sessions.
 *
 * The first run after a session start shows everything open in the inbox, every next run shows
 * only what is new and goes to the hubs at most once every 5 minutes. Nothing new: nothing is
 * injected, so no context and no tokens are spent — the same contract as the hooks of the other
 * harnesses.
 *
 * The client is found next to this file first: in the Pi package it is `bin/xchg` beside this file,
 * and in the client's clone (where `xchg install` links this file into ~/.pi/agent/extensions/,
 * never replacing a file that is not this one) it is `../../bin/xchg`. Then $XCHG_BIN, then `xchg`
 * on PATH, then ~/.local/bin/xchg.
 */
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// The client syncs the hubs with its own 20 s deadline; give it a little more.
const TIMEOUT_MS = 25000;

function findClient(): string | undefined {
  // Beside this file: the client of the very package or clone this file belongs to, wherever the
  // session happens to run from.
  try {
    const here = dirname(realpathSync(fileURLToPath(import.meta.url)));
    for (const sibling of [join(here, "bin", "xchg"), join(here, "..", "..", "bin", "xchg")]) {
      if (existsSync(sibling)) return sibling;
    }
  } catch {
    // neither a package nor a clone: fall through to the usual places
  }
  const env = process.env.XCHG_BIN;
  if (env && existsSync(env)) return env;
  for (const dir of (process.env.PATH ?? "").split(":")) {
    if (dir && existsSync(join(dir, "xchg"))) return join(dir, "xchg");
  }
  const fallback = join(homedir(), ".local", "bin", "xchg");
  return existsSync(fallback) ? fallback : undefined;
}

export default function (pi: ExtensionAPI) {
  const client = findClient();
  if (!client) return; // xchg is not installed: stay silent
  let openSession = true; // like the SessionStart hook: the next run shows everything open

  pi.on("session_start", () => { openSession = true; });

  pi.on("before_agent_start", async (event, ctx) => {
    if (event.messageType !== "user") return;
    const args = openSession
      ? ["inbox", "--brief", "--session", "--hook-format", "text"]
      : ["inbox", "--brief", "--max-age", "300", "--hook-format", "text"];
    openSession = false;
    // ctx.cwd, not the process directory: Pi can enter a session of another directory without a
    // chdir, and the client must resolve the project where the session lives, not where Pi runs.
    let text = "";
    try {
      const r = await pi.exec(client, args, { cwd: ctx.cwd, timeout: TIMEOUT_MS });
      if (!r.killed) text = r.stdout; // a killed run leaves half a line, not mail
    } catch {
      // a broken mail check must never break the session — the same as the `2>/dev/null || true`
      // of the hook commands in the other harnesses
    }
    text = text.trim();
    if (!text) return; // nothing to say: no message, no tokens
    return { message: { customType: "xchg", content: text, display: true } };
  });
}
