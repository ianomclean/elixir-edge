import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runClanSync } from "../../src/ingest/clan-sync";
import { runRetention } from "../../src/ingest/retention";
import {
  CLAN_TAG,
  clanBody,
  clearF2Tables,
  memberList,
  memberTag,
  OWNER_TAG,
  routeApi,
} from "../support/f2";
import { clearSyncTables, syncEnv } from "../support/sync";

const START = Date.parse("2026-06-01T12:00:00.000Z");
const day = (n: number) => new Date(START + n * 86_400_000);
const LEAVER = memberTag(1);

/** Runs the clan sync on day `n`; member 1 is listed only when `present`. */
function sync(n: number, present: boolean) {
  const at = day(n);
  const members = memberList(4, present ? {} : { skip: [1] });
  const { api } = routeApi(
    [
      [/\/members$/, [members]],
      [/\/clans\/[^/]+$/, [clanBody()]],
    ],
    () => at,
  );
  const message = { kind: "clan-sync", scheduledTime: at.toISOString() } as const;
  return runClanSync(syncEnv({ CR_CLAN_TAG: CLAN_TAG }), message, { api, now: () => at });
}
const leaver = () =>
  env.DB.prepare("SELECT left_at FROM clan_member WHERE tag = ?")
    .bind(LEAVER)
    .first<{ left_at: string | null }>();

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
});

describe("a member who leaves", () => {
  it("keeps the date they left, and is counted as leaving once", async () => {
    expect(await sync(0, true)).toMatchObject({ membersLeft: 0 });
    expect(await sync(1, false)).toMatchObject({ membersLeft: 1 });
    expect(await sync(2, false)).toMatchObject({ membersLeft: 0 });
    expect(await sync(3, false)).toMatchObject({ membersLeft: 0 });
    expect(await leaver()).toEqual({ left_at: day(1).toISOString() });
  });

  it("is deleted 90 days later, though the sync ran in between", async () => {
    await sync(0, true);
    for (const n of [1, 30, 60, 90]) await sync(n, false);
    await runRetention(env.DB, day(90), { ownerTag: OWNER_TAG });
    expect(await leaver()).not.toBeNull();
    await runRetention(env.DB, day(92), { ownerTag: OWNER_TAG });
    expect(await leaver()).toBeNull();
    const { results } = await env.DB.prepare("SELECT id FROM member_snapshot WHERE tag = ?")
      .bind(LEAVER)
      .all();
    expect(results).toEqual([]);
  });

  it("gets a new date if they come back and leave again", async () => {
    await sync(0, true);
    await sync(1, false);
    await sync(2, true);
    expect(await leaver()).toEqual({ left_at: null });
    expect(await sync(3, false)).toMatchObject({ membersLeft: 1 });
    expect(await leaver()).toEqual({ left_at: day(3).toISOString() });
  });
});
