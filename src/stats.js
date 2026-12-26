// Players are free text next to a team, so the same name in two teams is two players.
function computeStats(matches, points) {
  const players = new Map();
  for (const m of matches) {
    for (const e of m.events) {
      if (!e.player) continue;
      const teamName = m[`${e.team}TeamName`];
      const key = `${m[`${e.team}TeamId`]}|${e.player.toLowerCase()}`;
      if (!players.has(key)) players.set(key, { player: e.player, teamName, tries: 0, points: 0, yellow: 0, red: 0 });
      const p = players.get(key);
      p.points += points[e.type] || 0;
      if (e.type === 'try') p.tries++;
      if (e.type === 'yellow-card') p.yellow++;
      if (e.type === 'red-card') p.red++;
    }
  }
  return [...players.values()].sort((a, b) =>
    b.tries - a.tries || b.points - a.points || a.player.localeCompare(b.player));
}

module.exports = { computeStats };
