// Pure functions that turn a list of teams into a timed fixture list.

const TIME_ZONE_OFFSET = '+08:00'; // Malaysia, which has no daylight saving time

// Every team plays every other team once. Returns rounds of [home, away].
function roundRobin(teams) {
  const list = teams.length % 2 ? [...teams, null] : [...teams];
  const rounds = [];
  for (let r = 0; r < list.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < list.length / 2; i++) {
      const a = list[i];
      const b = list[list.length - 1 - i];
      if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

// Spreads teams over pools like 1-2-3, 3-2-1, so that early teams are kept apart.
function splitPools(teams, count) {
  const pools = Array.from({ length: count }, () => []);
  teams.forEach((team, i) => {
    const row = Math.floor(i / count);
    const col = i % count;
    pools[row % 2 ? count - 1 - col : col].push(team);
  });
  return pools;
}

// Seed order that keeps seeds 1 and 2 apart until the final: 1,4,2,3 for four.
function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((s) => [s, next - s]);
  }
  return order;
}

const ROUND_NAMES = { 2: ['Final', 'F'], 4: ['Semi-final', 'SF'], 8: ['Quarter-final', 'QF'] };
const roundInfo = (size) => ROUND_NAMES[size] || [`Round of ${size}`, `R${size}-`];

const ordinal = (n) => ['1st', '2nd', '3rd'][n - 1] || `${n}th`;
function sourceLabel(s) {
  if (s.type === 'pool') return `${ordinal(s.rank)} Pool ${s.pool}`;
  return `${s.type === 'winner' ? 'Winner' : 'Loser'} ${s.code}`;
}

function side(prefix, entrant) {
  if (entrant.type) {
    return {
      [`${prefix}TeamId`]: null,
      [`${prefix}TeamName`]: sourceLabel(entrant),
      [`${prefix}Source`]: entrant
    };
  }
  return { [`${prefix}TeamId`]: entrant._id, [`${prefix}TeamName`]: entrant.name, [`${prefix}Source`]: null };
}

// entrants in seed order: teams, or { type: 'pool', pool, rank } places
function knockout(entrants, { thirdPlace = false } = {}) {
  let size = 2;
  while (size < entrants.length) size *= 2;
  const order = seedOrder(size).map((s) => entrants[s - 1] || null);

  // Two teams from one pool should not meet again straight away.
  const clash = (i) => order[i]?.pool && order[i].pool === order[i + 1]?.pool;
  for (let i = 0; i < size; i += 2) {
    if (!clash(i)) continue;
    for (let j = 0; j < size; j += 2) {
      if (j === i || !order[j] || !order[j + 1]) continue;
      [order[i + 1], order[j + 1]] = [order[j + 1], order[i + 1]];
      if (!clash(i) && !clash(j)) break;
      [order[i + 1], order[j + 1]] = [order[j + 1], order[i + 1]];
    }
  }

  const matches = [];
  let current = order;
  let round = 1;
  while (current.length > 1) {
    const [name, prefix] = roundInfo(current.length);
    const next = [];
    for (let i = 0; i < current.length; i += 2) {
      const [a, b] = [current[i], current[i + 1]];
      if (!a || !b) { next.push(a || b); continue; } // free pass to the next round
      const code = current.length === 2 ? prefix : `${prefix}${i / 2 + 1}`;
      matches.push({ stage: 'knockout', round, roundName: name, code, ...side('home', a), ...side('away', b) });
      next.push({ type: 'winner', code });
    }
    if (current.length === 4 && thirdPlace) {
      const semis = matches.filter((m) => m.roundName === 'Semi-final');
      if (semis.length === 2) {
        matches.push({
          stage: 'knockout', round: round + 1, roundName: 'Third place', code: '3RD',
          ...side('home', { type: 'loser', code: semis[0].code }),
          ...side('away', { type: 'loser', code: semis[1].code })
        });
      }
    }
    current = next;
    round++;
  }
  return matches;
}

// Returns phases: matches of one phase can be played in any order, and a phase
// starts only when the one before it is finished.
function buildPhases(teams, t) {
  const groupMatches = (groups, stage) => groups.flatMap(({ pool, teams: list }) => {
    let n = 0;
    return roundRobin(list).flatMap((pairs, r) => pairs.map(([a, b]) => ({
      stage, pool, round: r + 1, roundName: pool ? `Pool ${pool}` : `Round ${r + 1}`,
      code: `${pool || 'M'}${++n}`, ...side('home', a), ...side('away', b)
    })));
  }).sort((a, b) => a.round - b.round);

  if (t.bracketType === 'league') return [groupMatches([{ teams }], 'league')];

  let entrants = teams;
  const phases = [];
  if (t.bracketType === 'pools') {
    const pools = splitPools(teams, t.poolCount).map((list, i) => ({ pool: String.fromCharCode(65 + i), teams: list }));
    phases.push(groupMatches(pools, 'pool'));
    entrants = [];
    for (let rank = 1; rank <= t.qualifiersPerPool; rank++) {
      for (const { pool } of pools) entrants.push({ type: 'pool', pool, rank });
    }
  }
  const rounds = new Map();
  for (const m of knockout(entrants, { thirdPlace: t.thirdPlace })) {
    // The third place match is played before the final.
    const key = m.code === 'F' ? 'final' : m.code === '3RD' ? 'third' : m.round;
    rounds.set(key, [...(rounds.get(key) || []), m]);
  }
  const order = [...rounds.keys()].filter((k) => typeof k === 'number');
  for (const key of [...order, 'third', 'final']) if (rounds.has(key)) phases.push(rounds.get(key));
  return phases;
}

function checkSetup(teams, t) {
  if (!t.startDate) return 'Set a start date first.';
  if (teams.length < 2) return 'At least 2 approved teams are needed.';
  if (t.bracketType === 'pools') {
    const smallest = Math.floor(teams.length / t.poolCount);
    if (smallest < 2) return `${t.poolCount} pools need at least ${t.poolCount * 2} approved teams.`;
    if (smallest < t.qualifiersPerPool) return `Some pools have only ${smallest} teams, so ${t.qualifiersPerPool} cannot go through.`;
  }
  const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  if (minutes(t.dayEnd) - minutes(t.dayStart) < t.matchMinutes) return 'The day is too short for one match.';
  return null;
}

// Gives each match a time and a pitch. A team always rests for at least one slot.
function schedule(phases, t) {
  const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const step = t.matchMinutes + t.breakMinutes;
  const perDay = Math.floor((minutes(t.dayEnd) - minutes(t.dayStart) - t.matchMinutes) / step) + 1;
  const pitches = t.pitches.length ? t.pitches : ['Pitch 1'];
  const day = new Date(t.startDate.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const first = new Date(`${day}T${t.dayStart}:00${TIME_ZONE_OFFSET}`).getTime();
  const timeOf = (slot) =>
    new Date(first + Math.floor(slot / perDay) * 86400000 + (slot % perDay) * step * 60000);

  const lastSlot = new Map();
  const result = [];
  let slot = 0;
  phases.forEach((phase, p) => {
    if (p > 0) slot++; // rest between phases, because the teams are not known yet
    const waiting = [...phase];
    while (waiting.length) {
      let used = 0;
      for (let i = 0; i < waiting.length && used < pitches.length;) {
        const m = waiting[i];
        const ids = [m.homeTeamId, m.awayTeamId].filter(Boolean).map(String);
        if (ids.some((id) => lastSlot.has(id) && slot - lastSlot.get(id) < 2)) { i++; continue; }
        ids.forEach((id) => lastSlot.set(id, slot));
        result.push({ ...m, startTime: timeOf(slot), pitch: pitches[used++] });
        waiting.splice(i, 1);
      }
      slot++;
    }
  });
  return result;
}

const generateFixtures = (teams, t) => schedule(buildPhases(teams, t), t);

module.exports = { generateFixtures, checkSetup, knockout, roundRobin, splitPools, sourceLabel };
