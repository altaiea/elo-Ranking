# Captain's Cup results

One file per month, `YYYY-MM.json`, plus `index.json` listing the months
that have a file (`{ "months": ["2026-11"] }`). Add each new month there. The Knockout tab works out the tiers and
the bracket itself from the previous month's final Monthly Rankings, so a
month's file only needs the series that have been played.

```json
{
  "month": "2026-11",
  "seededFrom": "2026-10",
  "series": [
    {
      "captains": [3, 6],
      "winner": 3,
      "score": [5, 3],
      "format": "1x Bo9",
      "wager": false,
      "dates": ["2026-11-04"]
    }
  ]
}
```

- `captains`: the two captains' player ids (same ids as `current_stats.json`).
  The site finds the bracket match by this pair, so the order does not matter.
- `winner`: the captain whose team won the series.
- `score`: maps won by each captain, in the same order as `captains`.
  For "2x Bo5" give the combined map score.
- `format`: "2x Bo5", "1x Bo7" or "1x Bo9". The final is always "1x Bo9".
- `wager`: always false. The 2x wager was dropped on 17 Nov 2026, so the
  captains always get 1.5x. The multiplier
  applies to each captain's total Elo change over the whole series (all maps,
  both sets for 2x Bo5), not map by map.
- `dates`: the history days the series' maps were played on.
- `mapIds`: the `mapId` of every map in the series (from `history/`). These
  maps make up that month's Knockout cards. They still count for the overall card and
  Elo as normal. (A map in `history/` with a `"cup"` field counts too.)
- Optional `tiers`: `[[ids], [ids], ...]` overrides the automatic tiers for
  the month, for example when someone is away.
- From January 2027 (`qualifierFrom` in `js/knockoutRules.js`): `tiers[0]` is
  still ranks 1-6, but ranks 5 and 6 play a Qualifier first. Its series has
  `"stage": "Qualifier"` and `tier` 0. The winner joins Premier as seed 5
  (seeds 1-3 get byes, 4 plays 5), the loser joins Swing (`tiers[1]`, ranks
  7-9) as seed 4. `tiers[2]` is everyone else. A later series' `tierPlayers`
  is the bracket it was played in (Premier: ranks 1-4 and the Qualifier
  winner; Swing: ranks 7-9 and the Qualifier loser).
- Optional `forfeits`: `[ids]`, players who give up their next match this
  month. As soon as their opponent is known, the opponent goes through
  (no maps, so no Elo). If both players of a match forfeit, nobody goes
  through, and whoever would have met the winner goes straight through too.
  December 2026: Hazza and Toji swapped tiers, and Toji (11), Hamz (17) and
  Safy (13) forfeited, so Nabeel v Sion decides Challenger.
- `decider` (on a series): true when it was not the final but decided the tier
  because everybody on the other side had forfeited. Its winner gets the +20.

The Elo side (1.5x for captains and the +20 tier-winner bonus) is not
applied by the site. It belongs in the CODStats Elo engine; the numbers are
in `js/knockoutRules.js`.
