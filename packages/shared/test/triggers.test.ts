import { describe, expect, it } from "vitest";
import { replacementHint, triggersFor, type TriggerCard } from "../src/index.js";

const atraxa: TriggerCard = {
  iid: "c1",
  oracle_id: "x",
  name: "Atraxa, Praetors' Voice",
  controller: "me",
  oracle_text: "Flying, vigilance, deathtouch, lifelink\nAt the beginning of your end step, proliferate.",
};
const solemn: TriggerCard = {
  iid: "c2",
  oracle_id: "y",
  name: "Solemn Simulacrum",
  controller: "me",
  oracle_text:
    "When Solemn Simulacrum enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.\nWhen Solemn Simulacrum dies, you may draw a card.",
};
const soulWarden: TriggerCard = {
  iid: "c3",
  oracle_id: "z",
  name: "Soul Warden",
  controller: "me",
  oracle_text: "Whenever another creature enters, you gain 1 life.",
};

describe("triggersFor", () => {
  it("reminds about my end step triggers only on my turn", () => {
    const mine = triggersFor({ kind: "step", step: "end", active: "me", turn: 3 }, "me", [atraxa]);
    expect(mine.map((r) => r.text)).toEqual(["At the beginning of your end step, proliferate."]);
    expect(triggersFor({ kind: "step", step: "end", active: "opp", turn: 4 }, "me", [atraxa])).toEqual([]);
  });

  it("finds enters and dies triggers on the card itself, plus watchers", () => {
    const etb = triggersFor(
      { kind: "zone", iid: "c2", oracle_id: "y", from: "stack", to: "battlefield", player: "me", controller: "me" },
      "me",
      [solemn, soulWarden],
      solemn,
    );
    expect(etb.map((r) => r.name)).toEqual(["Solemn Simulacrum", "Soul Warden"]);
    expect(etb[0]!.text).toContain("When Solemn Simulacrum enters");
    const dies = triggersFor(
      { kind: "zone", iid: "c9", oracle_id: "y", from: "battlefield", to: "graveyard", player: "me", controller: "me" },
      "me",
      [],
      { ...solemn, iid: "c9" },
    );
    expect(dies.map((r) => r.text)).toEqual(["When Solemn Simulacrum dies, you may draw a card."]);
  });

  it("does not fire my cards' self triggers for opponents' cards", () => {
    const r = triggersFor(
      { kind: "zone", iid: "c7", oracle_id: "y", from: "stack", to: "battlefield", player: "opp", controller: "opp" },
      "me",
      [atraxa],
      { ...solemn, iid: "c7", controller: "opp" },
    );
    expect(r).toEqual([]);
  });
});

describe("replacementHint", () => {
  it("spots replacement-style text", () => {
    expect(replacementHint("If a creature would die, exile it instead.")).toContain("instead");
    expect(replacementHint("This land enters tapped.")).toBeTruthy();
    expect(replacementHint("Flying")).toBeNull();
  });
});
