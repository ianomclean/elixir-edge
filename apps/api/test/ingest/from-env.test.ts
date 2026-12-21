import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/env";
import { gameApiFromEnv, MissingApiKeyError } from "../../src/ingest/client";
import battlelog from "../fixtures/battlelog.json";
import cards from "../fixtures/cards.json";
import clan from "../fixtures/clan.json";
import player from "../fixtures/player.json";

type ApiEnv = Pick<Env, "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY">;

const fixturesEnv: ApiEnv = {
  CR_API_MODE: "fixtures",
  CR_API_BASE_URL: "https://proxy.example.test/v1",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("gameApiFromEnv: fixtures mode (preview Worker)", () => {
  it("serves the recorded fixtures without a key and without touching the network", async () => {
    const network = vi.spyOn(globalThis, "fetch");
    const api = gameApiFromEnv(fixturesEnv);

    expect((await api.getPlayer("#PQL00000")).name).toBe(player.name);
    expect((await api.getClan("#PQL00002")).name).toBe(clan.name);
    expect(await api.getBattleLog("#PQL00000")).toHaveLength(battlelog.length);
    expect((await api.getCards()).items).toHaveLength(cards.items.length);
    await expect(api.getCurrentRiverRace("#PQL00002")).resolves.toHaveProperty("clan");
    await expect(api.getPathOfLegendPlayers(57000000)).resolves.toHaveProperty("items");
    // F2's member list and race log, so previews can run every F2 job.
    await expect(api.fetchClanMembers("#PQL00002")).resolves.toMatchObject({ ok: true });
    await expect(api.fetchRiverRaceLog("#PQL00002")).resolves.toMatchObject({ ok: true });

    expect(network).not.toHaveBeenCalled();
  });

  it("still validates tags, as the live client does", async () => {
    await expect(gameApiFromEnv(fixturesEnv).getPlayer("not a tag!")).rejects.toThrow(
      "Invalid tag",
    );
  });
});

describe("gameApiFromEnv: live mode (production)", () => {
  it("refuses to start without CR_API_KEY rather than calling the API unauthenticated", () => {
    expect(() => gameApiFromEnv({ ...fixturesEnv, CR_API_MODE: "live" })).toThrow(
      MissingApiKeyError,
    );
    expect(() => gameApiFromEnv({ ...fixturesEnv, CR_API_MODE: "live", CR_API_KEY: "" })).toThrow(
      MissingApiKeyError,
    );
  });

  it("calls the configured API with the key", async () => {
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(cards, { status: 200 }));
    const api = gameApiFromEnv({ ...fixturesEnv, CR_API_MODE: "live", CR_API_KEY: "k" });
    await api.getCards();
    const [url, init] = network.mock.calls[0] ?? [];
    expect(url instanceof Request ? url.url : url?.toString()).toBe(
      "https://proxy.example.test/v1/cards",
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer k");
  });
});

it("refuses an unknown CR_API_MODE (fails closed)", () => {
  const env = { ...fixturesEnv, CR_API_MODE: "mock" } as unknown as ApiEnv;
  expect(() => gameApiFromEnv(env)).toThrow("CR_API_MODE");
});
