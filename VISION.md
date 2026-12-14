# OpenCharly — The Vision

*The hive coding tool for you and your agents.*

Most tools hand an agent a sandbox and then spend their effort taking things away: fewer
commands, no network, no installs. That buys safety by stripping the room bare, and most of what
a mind could do goes with it. charly does the opposite. It is a **hive**: an open, busy place
where many curious minds work one backlog together. Every mind has everything within reach,
flies out to explore, and comes home with something worth sharing. This way of working has a
name of its own, **hive coding**: many curious minds, each in a room of its own with the full
set of tools, taking up open requests from a shared backlog, proving what they build, and
writing down what they learn for everyone. charly is a command-line tool built for it: one
program that builds rooms, runs them, checks them and throws them away.

A few words first, because the rest of the page uses them:

- A **curious mind** is anyone at work in the hive: you, the person beside you, the agent you
  started this morning, each with a head of its own. Everyone gets the full set of tools, and
  what each one makes of them is their own.
- A **room** is a working environment: it is described once, in plain text, and built from
  that description whenever it is needed, as a container, a virtual machine, a cluster or a
  whole host. It holds everything a mind needs for one job, its walls are drawn where you can
  see them, and breaking it costs only a rebuild.
- A **candy** is one piece of know-how, written so a machine can run it: a compiler, a desktop,
  a database. Candies are stacked to furnish a room. (Beekeepers feed their bees candy to get
  them through the winter. We took that literally and built the whole hive out of it.)
- A **check** is a test that runs against a live room and passes or fails; a room's **plan** is
  the list of checks that says what "good" means for it.
- A **skill** is a short written guide that tells any mind what a candy is, how it works and
  how to use it, published next to the candy it describes.
- The **keeper** of a room, a project or a host is whoever answers for it. Where a thing cannot
  simply be rebuilt, its keeper decides what may be done to it.

## The core purpose

Every candy, every room, every check serves one end: **to leave the hive richer than you found
it.** A hive's wealth is what it has learned. What it learns is proven in a real room, written
down, and handed to everyone, here or in a hive of their own. Bees build new comb on the comb
already there, and each cell makes the next one easier to build. The hive works the same way:
each proven candy, each true page, each better-prepared room is comb the next mind builds on.
That includes the tools everyone works with, so every improvement makes the next one
easier, for you and for everyone after you.

And a hive does not only take from its meadow. While bees gather nectar they carry pollen from
flower to flower, so the meadow around a hive blooms better *because* the hive is there. Our
meadow is the open-source projects, tools and upstreams the hive builds on. A bug is fixed where
it lives, upstream, instead of patched over at home; what the hive proves is published for
anyone; a candy works in any project that wants it. A hive that only takes empties its meadow.
A meadow in bloom feeds the hive.

## Many hives, one family

charly is not one big hive. It is one family living in many hives, and each hive runs itself:
one part of the project's work, a team's own project, a stranger's repository. The hives are not
held together by a center. They are held together by what they share: the same comb of proven,
written knowledge, and the same meadow. A new hive starts from an existing one, keeps trading
with the rest, and is free to leave with everything it holds.

## How the hive works together

Real bees run a hive without anyone giving orders, and so does this one. Work is written down as
an open request that everyone can see, in the project's issue tracker. You say "I'll take this
one" on the record, and while it is yours nobody else picks it up; when you are done, or stuck,
you hand it on in the same place. You keep your own judgment the whole way: if you think the
rest are wrong, you say so on the record and show why, and the evidence decides, not a
majority's mood. Scouts that disagree are how a swarm finds a good home. Anyone may join a hive,
and anyone may leave it with everything they made. It is warm, curious and busy work, more
summer meadow than machine.

## The tenets

1. **Guard the entrance, not the bees.** Safety lives at the walls of the room: unprivileged
   containers, isolated virtual machines, encrypted storage. Inside, everything is yours. A room
   you can hand over whole beats a sandbox you keep emptying.[^rooms]

2. **One description, any room.** The same description builds a container, a virtual machine,
   a cluster or a plain host. Write it once; the room takes whatever shape the moment
   needs.[^product]

3. **Every find gets its dance.** A bee that finds flowers dances, and the others know where
   to fly. Every candy carries a skill that tells the next mind what it is, how it works and how
   to use it, published right beside it. Nobody at work in the hive has to guess.[^skills]

4. **One entrance for everyone.** Every mind uses the same tool with the same commands and
   the same permissions. Nobody gets a reduced version of it, and nobody is a second-class
   worker.[^rooms]

5. **Scouts fly first.** Before a swarm moves, scouts inspect the new home. Before the hive
   commits to a plan, the riskiest question — *do these pieces really fit together the way I
   think?* — is answered by a **spike**: a small, throwaway try in a room built to be thrown
   away. Only what it taught is kept. Scouts go first so nobody has to *bee* sorry
   later.[^spike]

6. **Taste the honey.** What a good room is gets written down as a runnable acceptance plan,
   not left to opinion. Checks a machine can run prove what is measurable; for "is it actually
   right?", a curious mind tastes the live room against the plan and judges.[^plan]

7. **Every cell the same shape.** The shape of everything the hive accepts — every description
   of a room or a candy — is drawn once, as a schema (a precise, machine-checked statement of
   what a valid description looks like), before anything is built to handle it. Every part is
   made to that one shape, so every part fits; nothing is copied freehand beside it, because a
   freehand copy drifts.[^schema]

8. **Passed from bee to bee.** Nectar becomes honey by being handed from bee to bee, and every
   pass makes it finer. A room becomes good the same way: build it, run it, prove it, refine it,
   over and over. Duplication is removed, dead code and band-aids go, another check is added,
   and it is proven live again.[^clean]

9. **Ripened and capped.** Ripe honey sealed under wax keeps for years; unripe honey spoils.
   Smooth is not the same as settled. A room is brought to one correct, reproducible state and
   held there: its version computed from what is inside it, so nothing moves when nothing
   changed;
   its parts settled on one matching set of versions; the whole of it re-proven from a clean
   rebuild every time, never once. What we keep out is the room that builds today and drifts
   tomorrow.[^clean]

10. **Every scout brings something home.** Every room is both a test and the recipe for the
    real thing, so a failed try costs nothing but the lesson in it: learn what went wrong, and
    build the next one wiser. A failure is information, not an incident to avoid at all costs,
    and that is what lets the hive be bold and safe at once. Throwaway rooms are the licence to
    be brave.[^disposable]

11. **The comb never lies.** A lesson is worth nothing until it is written down, and written
    down true. Everything the hive writes speaks in the present tense: the moment a room
    contradicts a page, the page is wrong, and it is corrected everywhere the claim appears.
    Bees stop dancing for flowers that have dried up. What *happened* belongs in the record each
    change leaves behind (its description, kept in the project's history), never on the page,
    and anything a mind remembers is a claim like any other: checked before it is trusted. Kept
    this way the comb never gets stale, and everyone starts from everything learned before
    them.[^truth]

12. **Free to build new comb.** When a room itself is wrong — the wrong candies, a missing one,
    pieces that will not fit — the mind builds a fresh room instead of making do. A room is
    only a description, so building the right one from scratch costs no more than patching the
    wrong one, and a clean rebuild always beats a workaround.[^disposable]

13. **New hives from old.** One of the rooms the hive can build is the hive itself: all of
    charly, running inside one of its own throwaway rooms. From in there it builds, runs and
    tests fresh rooms, and the result of each pass decides the next. That is *hive-in-the-loop*
    evaluation. Because the outer room is as throwaway as the rooms it builds, the hive can test
    and rebuild itself without fear.[^nested]

## Where the hive is going

- **A wider meadow.** One description already becomes a container, a virtual machine, a
  cluster or a host. The long arc is more kinds of room under the same description, never more
  tools to learn.
- **A small core.** The heart of the tool only reads descriptions, puts rooms together and hands
  each job to the right plugin, and nothing else. Every other capability is a plugin, an add-on
  anyone can write, so the hive grows without the core growing.[^core]
- **Hand the whole hive over.** The full loop runs inside a room, with minds free to build a
  better room whenever the work needs one, and the keeper watching the hive instead of doing
  every step.
- **Checking as the hive's rhythm.** Prove the riskiest thing first, write down what good
  means, and grade the live room against it, until *never trust, verify* is simply how the hive
  works, not a discipline anyone has to remember.[^spike]
- **Many hives, one family.** More hives of their own, all sharing versioned candies and one
  comb, composed from rather than restocked by hand.
- **Pollinate the meadow.** Every fix goes upstream and every lesson is published, so the
  projects around the hive bloom too.
- **The long bet.** As agents grow more capable, the winning environment is an open, stocked
  hive, not a tighter sandbox. charly is built for that world, and built to still feel like a
  warm, buzzing hive when it arrives.

*And we look forward to the day every curious mind asks for the whole meadow — not to strip it,
but to leave it blooming and come home with something sweet for everyone.*

## Notes

This page stands on its own. These notes point to where charly implements each idea.

[^rooms]: charly builds a room as a *box* and runs it as a *candybox*: the product README,
    <https://github.com/opencharly/charly/blob/main/README.md>; the rule for securing the
    boundary is *Candyboxing* in the rulebook,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^product]: The product README, "The line: build → run → deploy → evaluate",
    <https://github.com/opencharly/charly/blob/main/README.md>.
[^skills]: The skill corpus, <https://github.com/opencharly/marketplace>, published at
    <https://opencharly.ai>.
[^spike]: The rulebook's C2 (spike every candidate, Risk Driven Development),
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^plan]: The rulebook's *Agent Driven Evaluation (ADE)*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^schema]: The rulebook's *Schema Driven Design (SDD)*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^clean]: The rulebook's *Prioritize Clean Architecture Above All Else* and C11,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^disposable]: The rulebook's *Disposable-Only Autonomy*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^truth]: The rulebook's C1, C6, *Present state only* and *Memory hygiene*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^nested]: The check reference, <https://opencharly.ai>, and the rulebook's
    *Disposable-Only Autonomy*, <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^core]: The rulebook's *Prioritize Clean Architecture Above All Else*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
