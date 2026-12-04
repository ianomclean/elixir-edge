# /// script
# requires-python = ">=3.11"
# dependencies = ["requests>=2.31"]
# ///
"""
Phase 0 spike for Elixir Edge: checks every Clash Royale API endpoint the app needs,
through the RoyaleAPI proxy, using YOUR player and clan tags. Throwaway - not app code.

Usage (from the elixir-edge folder, after `source ~/.elixir-edge/env.sh`):
  uv run spike/cr_spike.py check     # key works? who am I? which clan?
  uv run spike/cr_spike.py report    # every endpoint: OK/FAIL plus the facts we need for the ADRs

Settings (in ~/.elixir-edge/env.sh):
  export CR_API_KEY="..."            # key created for IP 45.79.218.79
  export CR_PLAYER_TAG="#ABC123"     # your tag, from your in-game profile
  export CR_CLAN_TAG=""              # optional: worked out from your profile if blank

Raw JSON goes to spike-output/ (git-ignored).
This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell
and Supercell is not responsible for it.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

import requests

BASE = "https://proxy.royaleapi.dev/v1"
OUT = Path("spike-output")
UA = {"User-Agent": "elixir-edge-spike/0.1 (personal fan project)"}


def die(msg: str) -> None:
    print(f"\nERROR: {msg}\n", file=sys.stderr)
    sys.exit(1)


def norm_tag(tag: str) -> str:
    t = tag.strip().upper().replace("O", "0")
    return t if t.startswith("#") else "#" + t


def enc(tag: str) -> str:
    return quote(norm_tag(tag), safe="")


def settings() -> tuple[str, str, str]:
    key = os.environ.get("CR_API_KEY", "").strip()
    player = os.environ.get("CR_PLAYER_TAG", "").strip()
    clan = os.environ.get("CR_CLAN_TAG", "").strip()
    if not key or "PASTE" in key:
        die("CR_API_KEY is not set. Run: source ~/.elixir-edge/env.sh (and check the file with: cat ~/.elixir-edge/env.sh)")
    if not player or "PASTE" in player:
        die("CR_PLAYER_TAG is not set. Find it under your name in your in-game profile, e.g. #2PP0Q8Y")
    return key, norm_tag(player), (norm_tag(clan) if clan else "")


def call(key: str, path: str, **params):
    """Returns (status, json_or_text). Never raises on HTTP errors."""
    try:
        r = requests.get(f"{BASE}{path}", headers={"Authorization": f"Bearer {key}", **UA},
                         params=params or None, timeout=30)
    except requests.RequestException as e:
        return 0, f"network error: {type(e).__name__}"
    time.sleep(0.25)  # stay well under any rate limit
    try:
        body = r.json()
    except ValueError:
        body = r.text[:300]
    return r.status_code, body


def explain(status: int, body) -> str:
    reason = body.get("reason", "") if isinstance(body, dict) else ""
    if status == 403 and "invalidIp" in reason:
        return "403 invalidIp: your key isn't allowed for the proxy. Create a key with IP 45.79.218.79"
    if status == 403:
        return f"403 {reason or 'accessDenied'}: key wrong, expired or revoked. Copy it again from the developer portal"
    if status == 404:
        return "404 notFound: the tag is wrong (letter O is usually zero 0) or this endpoint is not available"
    if status == 429:
        return "429 throttled: wait a minute and retry"
    if status == 0:
        return str(body)
    return f"{status} {reason}".strip()


def save(name: str, data) -> None:
    OUT.mkdir(exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False))


def cmd_check(_args) -> None:
    key, ptag, ctag = settings()
    s, p = call(key, f"/players/{enc(ptag)}")
    if s != 200:
        die(explain(s, p))
    save("player", p)
    clan = p.get("clan") or {}
    print("\nConnected OK through the RoyaleAPI proxy.\n")
    print(f"  Player     : {p.get('name')} {ptag}")
    print(f"  Trophies   : {p.get('trophies')} (best {p.get('bestTrophies')})")
    print(f"  King level : {p.get('expLevel')}")
    print(f"  Clan       : {clan.get('name', 'no clan')} {clan.get('tag', '')}")
    if clan.get("tag") and not ctag:
        print(f"\n  Tip: add this line to ~/.elixir-edge/env.sh (with nano):\n  export CR_CLAN_TAG=\"{clan.get('tag')}\"")
    print()


def find_rank(items: list, tag: str):
    for it in items or []:
        if it.get("tag") == tag:
            return it.get("rank")
    return None


def cmd_report(_args) -> None:
    key, ptag, ctag = settings()
    rows: list[tuple[str, str, str]] = []  # (check, result, detail)

    def ok(name, s, body, detail=""):
        rows.append((name, "OK" if s == 200 else "FAIL", detail if s == 200 else explain(s, body)))
        return s == 200

    s, p = call(key, f"/players/{enc(ptag)}")
    if not ok("Player profile", s, p, f"{p.get('name') if isinstance(p, dict) else ''}, {p.get('trophies') if isinstance(p, dict) else ''} trophies"):
        die(explain(s, p))
    save("player", p)
    ctag = ctag or (p.get("clan") or {}).get("tag", "")
    deck = [c.get("name") for c in p.get("currentDeck", [])]
    rows.append(("Current deck in profile", "OK" if deck else "FAIL", ", ".join(deck) if deck else "no currentDeck field"))
    pol = p.get("currentPathOfLegendSeasonResult") or p.get("pathOfLegendSeasonResult")
    rows.append(("Path of Legends in profile", "OK" if pol else "INFO", json.dumps(pol)[:80] if pol else "field not present (may be unranked)"))

    s, bl = call(key, f"/players/{enc(ptag)}/battlelog")
    if ok("Battle log", s, bl, f"{len(bl)} battles" if isinstance(bl, list) else ""):
        save("battlelog", bl)
        types = sorted({b.get("type", "?") for b in bl})
        times = sorted(b.get("battleTime", "") for b in bl)
        rows.append(("  battle types seen", "INFO", ", ".join(types)))
        rows.append(("  oldest / newest", "INFO", f"{times[0] if times else '-'} / {times[-1] if times else '-'}"))
        has_levels = any(c.get("level") for b in bl for side in b.get("opponent", []) for c in side.get("cards", []))
        rows.append(("  opponent card levels", "OK" if has_levels else "FAIL", "present" if has_levels else "missing"))

    s, uc = call(key, f"/players/{enc(ptag)}/upcomingchests")
    ok("Upcoming chests (optional)", s, uc, f"{len(uc.get('items', []))} items" if isinstance(uc, dict) else "")

    if not ctag:
        rows.append(("Clan", "SKIP", "you're not in a clan"))
    else:
        s, c = call(key, f"/clans/{enc(ctag)}")
        if ok("Clan profile", s, c, f"{c.get('name')}, {c.get('members')} members, score {c.get('clanScore')}, war trophies {c.get('clanWarTrophies')}" if isinstance(c, dict) else ""):
            save("clan", c)
            loc = c.get("location") or {}
            rows.append(("  clan location", "INFO", f"{loc.get('name')} (id {loc.get('id')})"))
        s, m = call(key, f"/clans/{enc(ctag)}/members")
        ok("Clan members", s, m, f"{len(m.get('items', []))} members" if isinstance(m, dict) else "")
        s, rr = call(key, f"/clans/{enc(ctag)}/currentriverrace")
        if ok("Current river race", s, rr, f"state={rr.get('state')}, period={rr.get('periodType')}, {len(rr.get('clans', []))} clans" if isinstance(rr, dict) else ""):
            save("currentriverrace", rr)
        s, rl = call(key, f"/clans/{enc(ctag)}/riverracelog", limit=5)
        ok("River race log", s, rl, f"{len(rl.get('items', []))} recent races" if isinstance(rl, dict) else "")

    s, locs = call(key, "/locations", limit=300)
    uk_id = global_id = None
    if ok("Locations", s, locs, f"{len(locs.get('items', []))} locations" if isinstance(locs, dict) else ""):
        for l in locs.get("items", []):
            if l.get("countryCode") == "GB" or l.get("name") == "United Kingdom":
                uk_id = l.get("id")
            if l.get("name") in ("International", "Global"):
                global_id = global_id or l.get("id")
        rows.append(("  United Kingdom location id", "OK" if uk_id else "FAIL", str(uk_id)))
        rows.append(("  International/global id", "INFO", str(global_id)))

    for label, loc in (("UK", uk_id), ("global", "global")):
        if not loc:
            continue
        s, rc = call(key, f"/locations/{loc}/rankings/clans", limit=1000)
        if ok(f"Clan rankings ({label})", s, rc, f"{len(rc.get('items', []))} clans listed" if isinstance(rc, dict) else ""):
            r = find_rank(rc.get("items"), ctag)
            last = (rc.get("items") or [{}])[-1].get("clanScore")
            rows.append((f"  your clan's {label} rank", "INFO", f"#{r}" if r else f"not in list (lowest listed score {last})"))
        s, rw = call(key, f"/locations/{loc}/rankings/clanwars", limit=1000)
        if ok(f"Clan war rankings ({label})", s, rw, f"{len(rw.get('items', []))} clans listed" if isinstance(rw, dict) else ""):
            r = find_rank(rw.get("items"), ctag)
            rows.append((f"  your clan's {label} war rank", "INFO", f"#{r}" if r else "not in list"))
        s, pl = call(key, f"/locations/{loc}/pathoflegend/players", limit=200)
        if ok(f"Path of Legends players ({label})", s, pl, f"{len(pl.get('items', []))} players" if isinstance(pl, dict) else ""):
            save(f"pol_{label}", pl)

    s, cards = call(key, "/cards")
    if ok("Card list", s, cards, f"{len(cards.get('items', []))} cards, {len(cards.get('supportItems', []))} support items" if isinstance(cards, dict) else ""):
        save("cards", cards)

    # News sources: we only read headlines, dates and links.
    for name, url in (("Official CR blog page", "https://supercell.com/en/games/clashroyale/blog/"),
                      ("RoyaleAPI blog RSS (guess)", "https://royaleapi.com/blog/rss.xml"),
                      ("RoyaleAPI blog feed (guess)", "https://royaleapi.com/blog/feed")):
        try:
            r = requests.get(url, headers=UA, timeout=20)
            links = len(set(re.findall(r'/blog/(?:news|release-notes)/[a-z0-9-]+', r.text))) if "supercell" in url else None
            is_feed = "<rss" in r.text[:500] or "<feed" in r.text[:500]
            detail = f"HTTP {r.status_code}" + (f", {links} article links" if links is not None else "") + (", is a feed" if is_feed else "")
            rows.append((name, "OK" if r.status_code == 200 else "FAIL", detail))
        except requests.RequestException as e:
            rows.append((name, "FAIL", type(e).__name__))

    width = max(len(r[0]) for r in rows) + 2
    lines = [f"Elixir Edge spike - {datetime.now(timezone.utc):%d %b %Y %H:%M} UTC - player {ptag}, clan {ctag or '-'}", ""]
    lines += [f"{r[0]:<{width}} {r[1]:<5} {r[2]}" for r in rows]
    text = "\n".join(lines)
    OUT.mkdir(exist_ok=True)
    (OUT / "report.txt").write_text(text)
    print("\n" + text + "\n")
    fails = [r for r in rows if r[1] == "FAIL"]
    print(f"{len(fails)} FAIL line(s). Copy this report into ADR-0002. Raw JSON is in {OUT}/ (git-ignored).\n")


def main() -> None:
    p = argparse.ArgumentParser(description="Elixir Edge Phase 0 spike")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check").set_defaults(fn=cmd_check)
    sub.add_parser("report").set_defaults(fn=cmd_report)
    args = p.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
