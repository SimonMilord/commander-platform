# Replacement effects: research spike (E8-5)

Status: research only, written 2026-12-14. Nothing in this report has been built except the
on-table badge described in option A. Estimates are marked **[estimate]**.

## The problem

Replacement effects change an event as it happens instead of triggering afterwards ("If a token
would be created under your control, twice that many are created instead"). The table is manual
today: players move cards and counters themselves, and trigger reminders cover triggered abilities
only. Getting replacement effects right needs two things:

1. **Knowing the event before it happens.** Our server already sees every action before applying
   it (`applyAction` in `packages/shared/src/game.ts`), so this part is possible.
2. **Ordering.** When several effects apply to one event, the affected object's controller (or
   the affected player) chooses which applies first, with self-replacement effects and a few
   other kinds forced first (Comprehensive Rules 616.1 and 616.1a to 616.1e;
   [summary](https://mtg.wiki/page/Interaction_of_replacement_and/or_prevention_effects)).
   With several players' permanents involved, that means asking a player mid-action.

## Options

### A. Detection only (done in this milestone)

Permanents whose Oracle text looks like a replacement effect ("instead", "enters tapped",
"enters with", "As ~ enters") now show a small ↻ badge on the table; hovering shows the line.
Players still apply the effect by hand.

- Cost: $0. Effort: done.
- Limit: a reminder, not automation. The pattern also matches some non-replacement text.

### B. A curated library of common effects (recommended next step)

Model the effects that show up most at casual Commander tables as small rules over our own
actions, for example:

| Our action | Effect shape | Example cards |
|---|---|---|
| Create tokens | multiply or add to the count | Doubling Season, Parallel Lives, Anointed Procession |
| Add counters | multiply or add | Doubling Season, Hardened Scales |
| Move to graveyard | exile instead | Rest in Peace, Leyline of the Void |
| Enter the battlefield | enters tapped / with counters | many lands and creatures |
| Gain or lose life | multiply or prevent | life-doubling cards |

How it would work:
- A table in `packages/shared` maps an Oracle id to one or more effect rules (what action it
  watches, whose objects, the change).
- `applyAction` checks the permanents on the battlefield before applying an action. With one
  matching effect it applies it and logs "Doubling Season: 2 tokens became 4". With two or more it
  asks the controller of the affected object to choose the order (CR 616.1), using the same
  pending-prompt mechanism as undo consent.
- Each rule can be turned off per game, so a wrong rule never blocks play.
- Which cards to cover can come from our own data: the card sync already stores each card's EDHREC
  rank, so the sync can list cards that match the replacement pattern sorted by popularity. Not run
  yet, because this sandbox only has the small test fixture, not the real card file.

- Cost: $0. It runs in the same Durable Object as now, in microseconds per action.
- Effort: about 1 to 2 weeks for the framework plus the first 20 to 30 cards **[estimate]**,
  then minutes per additional card of the same shape.
- Limit: only the cards in the library are automated; unusual effects stay manual (with the badge).

### C. Run a full rules engine (XMage)

[XMage](https://github.com/magefree/mage) enforces the full rules server-side, supports
multiplayer Commander, and implements more than 32,000 unique cards (its README).
Checked in its repository:

- License: MIT (`LICENSE.txt`), so it can be used in a private project.
- Runtime: Java 8 or later (`pom.xml`: `java.version` 8). The README suggests `-Xmx` around 2 GB
  for AI games.
- Network: clients talk to the server over JBoss Remoting (`Mage.Common/pom.xml`), a Java
  protocol on port 17171 (`Mage.Server/config/config.xml`), not HTTP or WebSocket. A browser
  cannot connect directly.
- Default `maxGameThreads` is 10 games at once (`config.xml`).

What adopting it would take:
1. **A Java host.** Workers cannot run a JVM. Options:
   - Oracle Cloud Always Free Arm VM: 2 OCPUs and 12 GB of memory per month, $0, but Oracle may
     reclaim instances that stay idle for 7 days
     ([Oracle docs](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm);
     the allowance was halved in June 2026, [InfoQ](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/)).
   - Cloudflare Containers: not on the Free plan; Workers Paid is $5/month and includes
     25 GiB-hours of memory, then $0.0000025 per GiB-second
     ([pricing](https://developers.cloudflare.com/containers/pricing/)). Worked example with a
     `standard-1` instance (4 GiB), assuming the JVM fits in it **[assumption]**:
     - Game nights only, 4 hours a week (about 17 hours a month): 17 × 4 = 68 GiB-hours;
       68 − 25 = 43 GiB-hours over; 43 × 3,600 × $0.0000025 = **$0.39**, so about **$5.39/month**.
     - Always on (730 hours): 730 × 4 = 2,920 GiB-hours; 2,895 over × 3,600 × $0.0000025 =
       **$26.06**, so about **$31/month**.
     - vCPU and disk have their own included amounts and are not counted above.
2. **A bridge** written in Java that logs in to XMage as each player and translates its messages
   to WebSocket JSON for our web app.
3. **A new game UI.** XMage drives the game by asking players questions (priority, targets,
   choices, mulligans). Our table is free-form drag and drop; it would need to be rebuilt around
   XMage's prompts. Hidden information, undo and the trigger reminders would all move to XMage.
4. **Deck mapping** from our Oracle ids to XMage's card names and set codes.

- Effort: several months of part-time work **[estimate]**, mostly items 2 and 3.
- Trade-off: full automation, but games play like a strict client; players lose the "anything
  goes" table that makes casual Commander easy (manual fixes, house rules).

### D. Forge

[Forge](https://github.com/Card-Forge/forge) is another full engine (GPL-3.0, Java 17). Its README
mentions online play but documents no headless server or API, so it would need more integration
work than XMage. Not pursued further.

## Recommendation

Do **B** when you want more automation: it fits the assisted-rules decision, costs nothing to
host, and keeps the free-form table. Revisit **C** only if the group wants a strict, fully
automated game; budget about $5 to $31 a month for hosting on Cloudflare (or the Oracle free VM
with its idle-reclaim risk) and a large rebuild of the game screen.
