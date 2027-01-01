const { Match, Team, Tournament } = require('./models');
const { computeStandings } = require('./standings');
const { sourceLabel } = require('./fixtures');

const id = (v) => (v ? String(v) : null);

// One table per pool, or a single table for a league.
function buildTables(matches, teams, format) {
  const groups = new Map();
  for (const m of matches) {
    if (m.stage === 'knockout') continue;
    const key = m.pool || '';
    if (!groups.has(key)) groups.set(key, { ids: new Set(), matches: [] });
    const g = groups.get(key);
    g.matches.push(m);
    for (const t of [m.homeTeamId, m.awayTeamId]) if (t) g.ids.add(id(t));
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([pool, g]) => ({
    pool: pool || null,
    finished: g.matches.every((m) => m.status === 'completed'),
    rows: computeStandings(teams.filter((t) => g.ids.has(id(t._id))), g.matches, format)
  }));
}

// Puts the right teams in the knockout places. It works everything out again
// from the results, so it is also correct after a match is reopened.
async function updateProgress(tournamentId) {
  const tournament = await Tournament.findById(tournamentId);
  const [matches, teams] = await Promise.all([
    Match.find({ tournamentId }), Team.find({ tournamentId })
  ]);
  if (!tournament || !matches.length) return;
  const tables = buildTables(matches, teams, tournament.format);
  const byCode = new Map(matches.map((m) => [m.code, m]));
  const names = new Map(teams.map((t) => [id(t._id), t.name]));

  const resolve = (s) => {
    if (s.type === 'pool') {
      const table = tables.find((t) => t.pool === s.pool);
      return table?.finished ? table.rows[s.rank - 1]?.teamId || null : null;
    }
    const from = byCode.get(s.code);
    if (from?.status !== 'completed') return null;
    const homeGoes = (from.winner === 'home') === (s.type === 'winner');
    return id(homeGoes ? from.homeTeamId : from.awayTeamId);
  };

  for (const m of matches) {
    if (m.stage !== 'knockout' || m.status !== 'scheduled') continue;
    for (const side of ['home', 'away']) {
      const s = m[`${side}Source`];
      if (!s) continue;
      const teamId = resolve(s);
      m[`${side}TeamId`] = teamId;
      m[`${side}TeamName`] = teamId ? names.get(teamId) : sourceLabel(s);
    }
    if (m.isModified()) await m.save();
  }

  const status = matches.every((m) => m.status === 'completed') ? 'completed' : 'active';
  if (tournament.status !== status) await Tournament.updateOne({ _id: tournamentId }, { status });
}

// Matches that already used the result of this match.
async function startedDependants(match) {
  const filter = match.stage === 'pool'
    ? { $or: [{ 'homeSource.pool': match.pool }, { 'awaySource.pool': match.pool }] }
    : { $or: [{ 'homeSource.code': match.code }, { 'awaySource.code': match.code }] };
  return Match.countDocuments({
    tournamentId: match.tournamentId, stage: 'knockout', status: { $ne: 'scheduled' }, ...filter
  });
}

module.exports = { buildTables, updateProgress, startedDependants };
