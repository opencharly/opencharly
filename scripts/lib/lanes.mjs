// inLanes(runs): runs every async function of `runs`, some at a time and never all at once.
//
// A self-test starts one process or more for each of its arms. All arms together would hold the
// memory of every arm at the same moment, and one after another a self-test outlasts its step's bound
// on a loaded host. The lanes are the host's CPUs, since more finish no sooner, and at most MAX_LANES:
// an arm of check-gh-tools.mjs peaks near 340 MiB, and 16 of them keep `charly task verify` inside its
// 8 GiB budget on a host with more CPUs.

import { availableParallelism } from "node:os";

const MAX_LANES = 16;

export async function inLanes(runs) {
  const waiting = [...runs];
  const lane = async () => {
    for (let run = waiting.shift(); run; run = waiting.shift()) await run();
  };
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), MAX_LANES) }, lane));
}
