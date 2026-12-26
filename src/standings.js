// Sevens and tens: win 3, draw 2, loss 1.
// Fifteens: win 4, draw 2, loss 0, plus a bonus point for 4 or more tries and
// one for losing by 7 or less.
function tablePoints(format, own, other, ownTries) {
  if (format === '15-a-side') {
    const result = own > other ? 4 : own === other ? 2 : 0;
    return result + (ownTries >= 4 ? 1 : 0) + (own < other && other - own <= 7 ? 1 : 0);
  }
  return own > other ? 3 : own === other ? 2 : 1;
}

// teams: [{ _id, name }], matches: completed matches between those teams
function computeStandings(teams, matches, format) {
  const rows = new Map(teams.map((t) => [String(t._id), {
    teamId: String(t._id), teamName: t.name,
    played: 0, won: 0, drawn: 0, lost: 0, for: 0, against: 0, diff: 0, tries: 0, points: 0
  }]));
  for (const m of matches) {
    if (m.status !== 'completed') continue;
    const sides = [
      [m.homeTeamId, m.homeScore, m.awayScore, m.homeTries],
      [m.awayTeamId, m.awayScore, m.homeScore, m.awayTries]
    ];
    for (const [id, own, other, tries] of sides) {
      const row = rows.get(String(id));
      if (!row) continue;
      row.played++;
      row[own > other ? 'won' : own === other ? 'drawn' : 'lost']++;
      row.for += own;
      row.against += other;
      row.diff = row.for - row.against;
      row.tries += tries || 0;
      row.points += tablePoints(format, own, other, tries || 0);
    }
  }
  return [...rows.values()]
    .sort((a, b) => b.points - a.points || b.diff - a.diff || b.tries - a.tries ||
      b.for - a.for || a.teamName.localeCompare(b.teamName))
    .map((row, i) => ({ position: i + 1, ...row }));
}

module.exports = { computeStandings };
