// ======================================================
// THE LAST SERIES
// ======================================================
// Works out the most recent series from the history and hands it to the loading
// screen (js/loadingScreen.js). A series is the last run of maps between the same two teams.

import { MAP_PICTURES, getPlayerName, modeLabel } from "./config.js";
import { cardNumbers } from "./cardNumbers.js";
import { loadAllHistory } from "./data.js";
import { lastMonthWinner } from "./monthWinner.js";

const ids = side => (side || []).map(p => Number(p.playerId)).sort((a, b) => a - b);
const teamsOf = m => [ids(m.game?.teams?.A), ids(m.game?.teams?.B)];

// days: loadAllHistory(), oldest first. The winners come first in everything it returns.
export function lastSeries(days) {
    const day = [...days].reverse().find(d => (d.maps || []).some(m => m?.game?.teams));
    if (!day) return null;
    const maps = day.maps.filter(m => m?.game?.teams);
    const [A, B] = teamsOf(maps[maps.length - 1]), keyA = A.join(), keyB = B.join(), everyone = new Set([...A, ...B]);

    // Back from the last map. Other players' maps in between are skipped; the series
    // starts after the last map where one of these players was in another line-up.
    const found = [];
    for (let i = maps.length - 1; i >= 0; i--) {
        const [a, b] = teamsOf(maps[i]);
        const same = a.join() === keyA && b.join() === keyB, swapped = a.join() === keyB && b.join() === keyA;
        if (same || swapped) found.unshift({ map: maps[i], swapped });
        else if ([...a, ...b].some(id => everyone.has(id))) break;
    }

    const change = {};
    const games = found.map(({ map, swapped }) => {
        (map.elo || []).forEach(e => { change[e.playerId] = (change[e.playerId] || 0) + Number(e.change || 0); });
        const result = map.game.result || {}, aWon = (result.winningTeam === 1) !== swapped;
        const score = result.score ? [result.score.teamA, result.score.teamB] : null;      // overtime maps have no score
        return { mode: modeLabel(map.gameMode), map: map.extras?.map || "", aWon, score: score && swapped ? score.reverse() : score };
    });
    const winsA = games.filter(g => g.aWon).length, winsB = games.length - winsA, flip = winsB > winsA;
    return {
        date: day.date,
        won: flip ? B : A,
        lost: flip ? A : B,
        wins: flip ? [winsB, winsA] : [winsA, winsB],
        games: games.map(g => ({ mode: g.mode, map: g.map, picture: MAP_PICTURES.has(g.map.toUpperCase()), won: g.aWon !== flip, score: g.score && flip ? [g.score[1], g.score[0]] : g.score })),
        change
    };
}

// players: the site's player list, for the rating numbers on the cards.
export async function showLastSeries(players) {
    const [days, winner] = await Promise.all([loadAllHistory(), lastMonthWinner()]);
    const { change, ...series } = lastSeries(days) || {};
    if (!series.date) return;
    const card = id => ({ id, name: getPlayerName(id), gold: id === winner, change: change[id] || 0, numbers: cardNumbers(players.find(p => p.id === id)) });
    window.loadingScreen?.draw({ ...series, won: series.won.map(card), lost: series.lost.map(card) });
}
