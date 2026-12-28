import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckViewSchema, OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { ARCHERS, BALLOON, MINIONS, ONE_AIR, owned, STORED } from "../support/doctor-deck";
import { OWNER_TAG } from "../support/f2";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, times } from "../support/f4";
import { count } from "../support/sync";

const storeOwned = (takenAt: string, ...cards: ReturnType<typeof owned>[]) =>
  env.DB.prepare(
    `INSERT INTO profile_snapshot (player_tag, taken_at, trophies, best_trophies, current_deck, cards)
     VALUES (?, ?, 1, 1, '[]', ?)`,
  )
    .bind(OWNER_TAG, takenAt, JSON.stringify(cards.map((c) => ({ ...c, evolutionLevel: null }))))
    .run();

beforeEach(async () => {
  await clearTodayTables();
  await env.DB.prepare("DELETE FROM profile_snapshot").run();
  mockAccessCerts();
  await env.DB.batch(
    [...STORED].map(([id, { name, elixirCost }]) =>
      env.DB.prepare("INSERT INTO card (id, name, elixir_cost) VALUES (?, ?, ?)").bind(
        id,
        name,
        elixirCost,
      ),
    ),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

const view = async () => {
  const { decks } = OverviewSchema.parse(await getDoctor(""));
  return DeckViewSchema.parse(await getDoctor(`/decks/${decks[0]?.deck ?? ""}`));
};

describe("suggestions, over stored data", () => {
  beforeEach(async () => {
    const opponents = [deck(BALLOON)];
    await storeDoctorBattles([
      ...times(7, { own: ONE_AIR, opponents, result: "loss" }),
      ...times(3, { own: ONE_AIR, opponents }),
      ...times(3, { own: ONE_AIR, result: "loss" }),
      ...times(7, { own: ONE_AIR }),
    ]);
  });

  it("US6 AS1: names a swap from the latest profile snapshot, and its figures' battles (FR-023)", async () => {
    await storeOwned("2026-12-01T00:00:00.000Z", owned(ARCHERS), owned(MINIONS, 3));
    await storeOwned("2026-12-02T00:00:00.000Z", owned(ARCHERS, 3), owned(MINIONS));
    const { deck: id, suggestions } = await view();
    const [first] = suggestions.items;
    expect(first?.text).toBe(
      "Your deck has 1 card that hits air, and you lose 70% to Balloon (n=10) vs 50% overall (n=20). Consider swapping Knight for Minions.",
    );
    expect(first?.evidence.map((e) => e.battles)).toEqual([10, 20]);
    for (const { claim, scope, battles } of first?.evidence ?? []) {
      const { total } = await getEvidence(claim, scope === "deck" ? id : undefined);
      expect(total, claim).toBe(battles);
    }
  });

  it("US6 AS3: is the same text every time, and nothing is stored (FR-025)", async () => {
    const before = await count("sync_run");
    expect(await view()).toEqual(await view());
    expect(await count("sync_run")).toBe(before);
  });

  it("names no swap without a profile snapshot", async () => {
    expect((await view()).suggestions.items[0]?.text).not.toContain("Consider");
  });
});
