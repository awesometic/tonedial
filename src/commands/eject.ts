// Eject disconnects the selected scope. It does not uninstall the CLI, remove global shell
// setup, or guess ownership of a project export from its filename.

import type { CommandResult, Ctx } from "../cli.ts";
import { disconnectHosted, hostedTarget } from "./host.ts";
import { disconnect } from "./wire.ts";
import { planConfig } from "./compile.ts";
import { AGENT_TOOLS } from "../core/paths.ts";
import { humanText, receiptLines } from "../ui/format.ts";
import { folderConnections, refuseHomeProject, refuseUnscopedDisconnect } from "../wiring/scopes.ts";

export async function runEject(ctx: Ctx, _args: string[]): Promise<CommandResult> {
  refuseHomeProject(ctx.agent, ctx.env, "tonedial eject --global", ctx.t);
  if (!(ctx.scopeExplicit ?? (ctx.flags.global || ctx.flags.here === true || ctx.flags.project !== null))) {
    refuseUnscopedDisconnect(planConfig(ctx).config, ctx.cwd, "tonedial eject", ctx.t, undefined, true);
  }
  // A folder whose bot runs in its own tool has that extension instead of, or beside, agent hooks.
  const hosted = hostedTarget(ctx, undefined, "unwire");
  const agents = hosted === null || folderConnections(planConfig(ctx).config, ctx.agent.root).length > 0;
  const extension = hosted && await disconnectHosted(ctx, hosted);
  const result = !agents || extension?.json.reason === "declined" ? extension! : await disconnect(ctx, [...AGENT_TOOLS], true);
  if (extension && result !== extension) {
    result.lines.unshift(...extension.lines, "");
    result.json = { ...result.json, applied: result.json.applied || extension.json.applied, command: extension.json.command,
      diff: [...extension.json.diff as unknown[], ...result.json.diff as unknown[]], tools: [...extension.json.tools as unknown[], ...result.json.tools as unknown[]] };
  }
  const diff = result.json.diff as { path: string }[];
  return {
    ...result,
    lines: [...result.lines, ...receiptLines(ctx.t.wiring.stateKept(humanText(ctx.paths.root)), ctx.ui.width - 2).map(line => `  ${line}`)],
    json: {
      ...result.json,
      removed: result.json.applied ? diff.filter((change) => change.path !== ctx.paths.config).map((change) => change.path) : [],
      stateRoot: ctx.paths.root,
      stateKept: true,
    },
  };
}
