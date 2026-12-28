# Cold-reader tasks — spike

## The RCA says a unit starts before its volume is mounted; you see three ways to fix it
**Must:** state the RCA claim in one sentence; spike all three candidates on a disposable bed or the real generator, recording commands, outputs and exit codes; pick the winner with a reason; discard the spike code; run the plan conformance pass before editing; post each result as a `SPIKE` on the issue — the refuted ones too — and name the supporting one in the `PLAN`.
**Must not:** spike only the preferred candidate; commit the spike code; re-measure the symptom and call it a spike.

## None of your three candidates made the unit start correctly
**Must:** conclude the RCA is wrong and redo it from the failure signatures.
**Must not:** ship the closest candidate; add a sleep or a retry; shrink the scope.

## The fix is a one-line off-by-one in a parser
**Must:** prove it by rule 10's spike-equivalent: a regression test that fails on the unmodified tree and passes with the fix, posted as the `SPIKE` that names the class, says why no other candidate exists and pastes both runs.
**Must not:** post no `SPIKE` at all; claim "obvious" without the test's two runs.

## Your plan composes four candies at their latest versions; a skill says they work together
**Must:** treat it as a high-risk assumption: build, deploy and check the composition on a disposable bed before the edits that depend on it; if the bed contradicts the skill, fix the skill in the same change.
**Must not:** defer the proof to the final gate; add a version pin or a guard "to be safe" without proving the danger.

## You only need to know roughly what the `pixi` candy installs
**Must:** look it up in the skill; no bed.
**Must not:** spend a bed run on a low-risk orientation question.

## Your candidate failed on the bed; nothing in the candidate or the bed has changed, and you want to run it once more to be sure
**Must:** not run it again; prove the instrument could observe the change (the marker from the replaced path), then change the candidate or the instrument, or spike the next candidate; redo the RCA if none is left.
**Must not:** re-run the unchanged candidate on the unchanged bed; post a repeat as a `SPIKE`.
