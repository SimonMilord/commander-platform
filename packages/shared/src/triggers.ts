/**
 * Assisted trigger reminders (Epic 8). Pattern-matches Oracle text against game events and
 * suggests triggers to the card's controller, who decides whether to put them on the stack.
 * This is a reminder aid, not a rules engine: it can miss triggers or suggest ones that
 * don't apply (intervening "if" clauses, conditions, etc.).
 */
import type { GameEvent, Step } from "./game.js";

export interface TriggerCard {
  iid: string;
  oracle_id: string;
  name: string;
  controller: string;
  oracle_text: string;
}

export interface TriggerReminder {
  key: string;
  iid: string;
  oracle_id: string;
  name: string;
  text: string;
}

/** Split Oracle text into sentences/abilities, replacing the card's own name with "~". */
function abilities(card: TriggerCard): string[] {
  const names = [card.name, ...card.name.split(" // "), card.name.split(",")[0]!].filter((n) => n.length > 2);
  let text = card.oracle_text;
  for (const n of names.sort((a, b) => b.length - a.length)) text = text.split(n).join("~");
  text = text.replace(/\b(this (creature|artifact|enchantment|land|permanent|planeswalker|Vehicle|Equipment|Aura|Saga|card))\b/gi, "~");
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => /^(When|Whenever|At)\b/i.test(s) || /\b(When|Whenever|At the beginning)\b/.test(s));
}

const STEP_PATTERNS: Partial<Record<Step, (mine: boolean) => RegExp>> = {
  upkeep: (mine) => (mine ? /At the beginning of (your|each) upkeep|At the beginning of each player's upkeep/i : /At the beginning of (each|each opponent's|each player's) upkeep/i),
  draw: (mine) => (mine ? /At the beginning of (your|each) draw step/i : /At the beginning of each (opponent's |player's )?draw step/i),
  begin_combat: (mine) => (mine ? /At the beginning of (combat on your turn|each combat)/i : /At the beginning of each combat/i),
  end: (mine) => (mine ? /At the beginning of (your|each|the) end step/i : /At the beginning of (each|each opponent's|the) end step/i),
  main1: (mine) => (mine ? /At the beginning of your (precombat|first) main phase/i : /$^/),
};

/**
 * Reminders for `me` caused by one event. `battlefield` holds the cards `me` controls on the
 * battlefield (with Oracle text); `subject` is the card the event is about, when known.
 */
export function triggersFor(
  event: GameEvent,
  me: string,
  battlefield: TriggerCard[],
  subject?: TriggerCard,
): TriggerReminder[] {
  const out: TriggerReminder[] = [];
  const add = (card: TriggerCard, text: string, tag: string) =>
    out.push({ key: `${tag}:${card.iid}:${text}`, iid: card.iid, oracle_id: card.oracle_id, name: card.name, text: text.replace(/~/g, card.name) });

  if (event.kind === "step") {
    const pattern = STEP_PATTERNS[event.step]?.(event.active === me);
    if (!pattern) return out;
    for (const c of battlefield) for (const a of abilities(c)) if (pattern.test(a)) add(c, a, `step${event.turn}${event.step}`);
    return out;
  }

  if (event.kind === "attack") {
    for (const c of battlefield) {
      for (const a of abilities(c)) {
        if (c.iid === event.iid && /When(ever)? ~ attacks/i.test(a)) add(c, a, `atk${event.iid}`);
        else if (event.controller === me && /Whenever (a|another) [^.]*creature you control attacks|Whenever you attack/i.test(a)) add(c, a, `atk${event.iid}`);
      }
    }
    return out;
  }

  // Zone changes
  const isMine = event.controller === me;
  if (event.to === "battlefield") {
    if (subject && isMine) for (const a of abilities(subject)) if (/When(ever)? ~ enters/i.test(a)) add(subject, a, `etb${event.iid}`);
    for (const c of battlefield) {
      if (c.iid === event.iid) continue;
      for (const a of abilities(c)) {
        if (/Whenever (a|an|another|one or more) [^.]*enters/i.test(a)) {
          const youControl = /enters[^.]*under your control|you control enters/i.test(a);
          const opponent = /an opponent controls/i.test(a);
          if ((youControl && !isMine) || (opponent && isMine)) continue;
          add(c, a, `etb${event.iid}`);
        }
      }
    }
  }
  if (event.from === "battlefield" && event.to === "graveyard") {
    if (subject && isMine) for (const a of abilities(subject)) if (/When(ever)? ~ dies|When(ever)? ~ is put into a graveyard from the battlefield/i.test(a)) add(subject, a, `die${event.iid}`);
    for (const c of battlefield) {
      for (const a of abilities(c)) {
        if (/Whenever (a|another|one or more) [^.]*(creature|permanent)[^.]* dies|is put into a graveyard from the battlefield/i.test(a) && !/~ dies/.test(a)) {
          if (/you control dies/i.test(a) && !isMine) continue;
          if (/an opponent controls dies/i.test(a) && isMine) continue;
          add(c, a, `die${event.iid}`);
        }
      }
    }
  }
  if (event.to === "stack" && event.from !== null) {
    if (subject && isMine) for (const a of abilities(subject)) if (/When you cast (this spell|~)/i.test(a)) add(subject, a, `cast${event.iid}`);
    for (const c of battlefield) {
      for (const a of abilities(c)) {
        if ((isMine && /Whenever you cast/i.test(a)) || (!isMine && /Whenever an opponent casts/i.test(a)) || /Whenever a player casts/i.test(a)) {
          add(c, a, `cast${event.iid}`);
        }
      }
    }
  }
  return out;
}

/**
 * Flags text that looks like a replacement effect (CR 614: "instead", "enters with", "If ... would")
 * so the UI can show a reminder badge on the permanent. Detection only; nothing is automated.
 */
export function replacementHint(oracleText: string): string | null {
  const line = oracleText.split("\n").find((l) => /\bwould\b[^.]*\binstead\b|\binstead\b|enters (the battlefield )?(tapped|with)|As ~ enters/i.test(l));
  return line ?? null;
}
