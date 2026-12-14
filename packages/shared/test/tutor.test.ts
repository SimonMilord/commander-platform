import { describe, expect, it } from "vitest";
import { librarySearchFor, matchesLibraryFilter } from "../src/index.js";

describe("librarySearchFor", () => {
  it("reads a fetch land", () => {
    expect(librarySearchFor("{T}, Pay 1 life, Sacrifice Verdant Catacombs: Search your library for a Swamp or Forest card, put it onto the battlefield, then shuffle.")).toEqual({
      filter: "Swamp or Forest",
      to: "battlefield",
      tapped: false,
      sacrifice: true,
    });
  });

  it("reads Evolving Wilds (tapped basic)", () => {
    expect(librarySearchFor("{T}, Sacrifice Evolving Wilds: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.")).toMatchObject({
      filter: "basic land",
      to: "battlefield",
      tapped: true,
      sacrifice: true,
    });
  });

  it("reads a tutor to hand", () => {
    expect(librarySearchFor("Search your library for a card, put that card into your hand, then shuffle.")).toEqual({ filter: "", to: "hand", tapped: false, sacrifice: false });
  });

  it("reads ramp with up to", () => {
    expect(librarySearchFor("Search your library for up to two basic land cards, reveal them, put one onto the battlefield tapped and the other into your hand, then shuffle.")).toMatchObject({
      filter: "basic land",
      tapped: true,
      sacrifice: false,
    });
  });

  it("ignores cards without a search", () => {
    expect(librarySearchFor("Flying")).toBeNull();
  });
});

describe("matchesLibraryFilter", () => {
  it("matches alternatives by type or name", () => {
    expect(matchesLibraryFilter("Swamp or Forest", "Overgrown Tomb", "Land — Swamp Forest")).toBe(true);
    expect(matchesLibraryFilter("Swamp or Forest", "Island", "Basic Land — Island")).toBe(false);
    expect(matchesLibraryFilter("basic land", "Forest", "Basic Land — Forest")).toBe(true);
    expect(matchesLibraryFilter("basic land", "Overgrown Tomb", "Land — Swamp Forest")).toBe(false);
    expect(matchesLibraryFilter("", "Anything", "Instant")).toBe(true);
  });
});
