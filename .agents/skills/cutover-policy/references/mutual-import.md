# A cutover across a mutual repo import

**When:** two repos' configs import each other's tags (a consumer pins the distro that pins the
consumer), so each side's gate is red only through the other's tag — neither can validate green
first. Measure it before concluding it: the `box validate` errors name only candies reached
through the other side's tag, and the other side's errors name only candies reached through
yours.

**Do:** treat the cycle as a SEQUENCING defect and break it, never as a proof exemption.
1. **Find the real fix content first.** A "reconciled" tree may still be red because the sweep
   tool's edits were not all committed — `git status` must be clean before any conclusion; the
   fix that makes the pair resolvable usually already exists, uncommitted, in one side's box
   files while the tool's output labelled only `charly.yml`.
2. **Spike each side against the other's branch** (a branch ref in a throwaway checkout, never
   committed) and see which carriers fall. That names the ordered pair and proves the fix.
3. **Walk the chain to its producer.** Each remaining old transitive tag is nameable
   (`grep -rl '<repo>:<old-tag>'` over the cached repos); each namer is a repo that must advance
   ITS pin — a producer leg of its own, filed or run in order.
4. **A red gate is never landed by attribution.** A keeper sign-off satisfies a rule that
   requires one; it cannot waive C11's zero-warnings requirement, and a class the rulebook does
   not define is not a class. Fix the tree, or restructure the import so one side is green
   first.
5. **Find why the cycle exists at all.** It usually exists for a TEST: repo A imports repo B
   only so one bed can render B's box — and B imports A because that is what its base is. Then
   the cycle is a property of the test, not of the product: the proof of B's box belongs to B,
   and the proof that references resolve to the core repository's own tests. Delete the reverse
   edge and its bed; the cycle is gone and each repository keeps the proof it owns. A cycle that
   no test causes is judged by what forms it: a document that uses itself in a
   circle does not load (D-DOCUMENT-16), nodes that do are invalid (D-PLAN-1), and releases may use
   each other in one (D-WORD-12).

**Done when:** one side's `box validate` is green with no branch refs in the shipped tree, and
the ordered legs that follow cite its tag.
