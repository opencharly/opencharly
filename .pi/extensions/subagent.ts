import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * subagent.ts — the pi worker contract binding.
 *
 * A one-shot (`pi -p`) or flagged session is a WORKER started by another harness. This extension
 * appends `.pi/SUBAGENT.md` to the system prompt before every run, with this session's own slug and
 * parent. The contract text lives in the file, never in this code (C4); this file only names the
 * session and decides WHEN the contract applies.
 *
 * `--charly-subagent <parent>` is set by `scripts/pi-worker.mjs`. A headless run without the flag
 * (a direct `pi -p`) still gets the contract, because a one-shot has no interactive keeper and no
 * watcher either.
 */

const CONTRACT = ".pi/SUBAGENT.md";

export default function (pi: ExtensionAPI) {
  pi.registerFlag("charly-subagent", {
    description: "Parent slug of the session that started this pi worker",
    type: "string",
  });
  pi.registerFlag("charly-agent", {
    description: "This pi worker's work slug (defaults to COORD_AGENT)",
    type: "string",
  });

  pi.on("before_agent_start", async (event, ctx) => {
    const headless = ctx.mode === "print" || ctx.mode === "json";
    const parentFlag = String(pi.getFlag("charly-subagent") ?? "").trim();
    if (!headless && !parentFlag) return;

    let contract: string;
    try {
      contract = (await readFile(join(ctx.cwd, CONTRACT), "utf8")).trim();
    } catch {
      contract =
        `⚠ ${CONTRACT} is missing at the project root. The subagent contract is NOT injected; ` +
        `restore it before running a worker.`;
    }
    const slug = String(pi.getFlag("charly-agent") ?? process.env.COORD_AGENT ?? "").trim() || "(unnamed)";
    const parent = parentFlag || String(process.env.COORD_PARENT ?? "").trim() || "(none)";
    return {
      systemPrompt:
        event.systemPrompt +
        "\n\n## Subagent mode — pi worker\n\n" +
        contract +
        `\n\nThis session: slug \`${slug}\`; parent \`${parent}\`.\n`,
    };
  });
}
