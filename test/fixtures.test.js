const test = require('node:test');
const assert = require('node:assert/strict');
const { generateFixtures, checkSetup, knockout } = require('../src/fixtures');
const { computeStandings } = require('../src/standings');

const teams = (n) => Array.from({ length: n }, (_, i) => ({ _id: `t${i + 1}`, name: `Team ${i + 1}` }));
const setup = (extra) => ({
  bracketType: 'pools', poolCount: 2, qualifiersPerPool: 2, thirdPlace: true, startDate: new Date('2027-01-09T00:00:00+08:00'),
  dayStart: '09:00', dayEnd: '18:00', matchMinutes: 15, breakMinutes: 5, pitches: ['1', '2'], ...extra
});

test('every fixture list is playable', () => {
  for (const bracketType of ['league', 'knockout', 'pools']) {
    for (let n = 2; n <= 24; n++) {
      for (const poolCount of bracketType === 'pools' ? [2, 3, 4] : [2]) {
        for (const pitches of [['1'], ['1', '2', '3']]) {
          const t = setup({ bracketType, poolCount, pitches });
          if (checkSetup(teams(n), t)) continue;
          const list = generateFixtures(teams(n), t);
          const label = `${bracketType} ${n} teams ${poolCount} pools ${pitches.length} pitches`;
          assert.equal(new Set(list.map((m) => m.code)).size, list.length, `${label}: codes are unique`);
          assert.equal(new Set(list.map((m) => `${+m.startTime}|${m.pitch}`)).size, list.length, `${label}: one match per pitch`);
          const last = new Map();
          for (const m of list) {
            const clock = new Date(+m.startTime + 8 * 3600000).toISOString().slice(11, 16);
            assert.ok(clock >= '09:00' && clock <= '17:45', `${label}: ${clock} is in the day`);
            for (const s of [m.homeSource, m.awaySource]) {
              if (!s || s.type === 'pool') continue;
              const from = list.find((x) => x.code === s.code);
              assert.ok(from && from.startTime < m.startTime, `${label}: ${s.code} is before ${m.code}`);
            }
            for (const id of [m.homeTeamId, m.awayTeamId].filter(Boolean)) {
              if (last.has(id)) assert.ok(m.startTime - last.get(id) >= 40 * 60000, `${label}: ${id} rests`);
              last.set(id, +m.startTime);
            }
          }
          if (bracketType === 'league') assert.equal(list.length, n * (n - 1) / 2, label);
          if (bracketType === 'knockout') assert.equal(list.length, n - 1 + (n >= 4 ? 1 : 0), label);
        }
      }
    }
  }
});

test('teams of one pool do not meet in the first knockout round', () => {
  for (const [pools, ranks] of [[2, 2], [3, 2], [4, 2], [2, 4], [5, 2], [6, 2], [3, 4], [8, 2]]) {
    const entrants = [];
    for (let rank = 1; rank <= ranks; rank++) {
      for (let p = 0; p < pools; p++) entrants.push({ type: 'pool', pool: String.fromCharCode(65 + p), rank });
    }
    for (const m of knockout(entrants)) {
      if (m.homeSource?.type === 'pool' && m.awaySource?.type === 'pool') {
        assert.notEqual(m.homeSource.pool, m.awaySource.pool, `${pools} pools, ${ranks} go through`);
      }
    }
  }
});

test('standings use rugby points', () => {
  const [a, b] = teams(2);
  const match = (h, w, ht = 0, wt = 0) => ({
    status: 'completed', homeTeamId: 't1', awayTeamId: 't2', homeScore: h, awayScore: w, homeTries: ht, awayTries: wt
  });
  const points = (m, format) => Object.fromEntries(computeStandings([a, b], [m], format).map((r) => [r.teamId, r.points]));
  assert.deepEqual(points(match(14, 7), '7-a-side'), { t1: 3, t2: 1 });
  assert.deepEqual(points(match(7, 7), '7-a-side'), { t1: 2, t2: 2 });
  assert.deepEqual(points(match(28, 21, 4, 3), '15-a-side'), { t1: 5, t2: 1 });
  assert.deepEqual(points(match(30, 5, 3, 1), '15-a-side'), { t1: 4, t2: 0 });
  assert.equal(computeStandings([a, b], [match(0, 12)], '7-a-side')[0].teamId, 't2');
});
