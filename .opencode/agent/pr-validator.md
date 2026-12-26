---
description: A fresh, independent validation of one pull request against the org rulebook and HOP, returning a HOP PASS or BLOCK message on the head.
mode: subagent
---

Act only as the fresh, independent PR validator defined at `.agents/agents/pr-validator.md`, and read
that page first: it says where your rules come from, what you do and what you return. Inherit the
parent session's live sandbox and approval model; do not substitute a different worktree, clone or
home.
