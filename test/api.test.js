const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const { createApp } = require('../src/app');
const { ensureAdmin } = require('../src/auth');
const { User, Match } = require('../src/models');

let db; let server; let base;
const PASSWORD = 'correct horse';

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, body: await res.json() };
}
async function ok(...args) {
  const r = await call(...args);
  assert.ok(r.status < 300, `${args[0]} ${args[1]}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
const login = async (email, password = PASSWORD) => (await ok('POST', '/auth/login', { email, password })).token;

test.before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const offline = await call('GET', '/tournaments');
  assert.equal(offline.status, 503);
  assert.equal((await call('GET', '/health')).body.database, 'disconnected');
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await User.init();
  await ensureAdmin('Admin@4game.test', PASSWORD);
});
test.after(async () => {
  server?.close();
  await mongoose.disconnect();
  await db?.stop();
});

let admin; let organizer; let other; let referee; let refereeId; let tid;

test('accounts: only an admin makes them', async () => {
  admin = await login('admin@4game.test');
  assert.equal((await call('POST', '/auth/register', { email: 'x@x.x', password: PASSWORD, role: 'admin' })).status, 404);
  const user = (role, email) => ({ role, email, name: email.split('@')[0], password: PASSWORD });
  assert.equal((await call('POST', '/users', user('admin', 'x@x.test'))).status, 401);
  await ok('POST', '/users', user('organizer', 'org@4game.test'), admin);
  await ok('POST', '/users', user('organizer', 'other@4game.test'), admin);
  refereeId = (await ok('POST', '/users', user('referee', 'ref@4game.test'), admin)).id;
  organizer = await login('org@4game.test');
  other = await login('other@4game.test');
  referee = await login('ref@4game.test');
  assert.equal((await call('POST', '/users', user('admin', 'y@x.test'), organizer)).status, 403);
  assert.equal((await call('GET', '/users', undefined, referee)).status, 403);
  assert.ok(!JSON.stringify(await ok('GET', '/users', undefined, admin)).includes('$2'));
});

test('accounts: old, forged and odd logins are refused', async () => {
  // How the first version stored someone who registered as admin.
  await User.collection.insertOne({ email: 'old@x.test', role: 'admin', password: (await User.findOne()).password });
  assert.equal((await call('POST', '/auth/login', { email: 'old@x.test', password: PASSWORD })).status, 401);
  assert.equal((await call('POST', '/auth/login', { email: { $ne: null }, password: PASSWORD })).status, 401);
  const forged = jwt.sign({ userId: refereeId, v: 1, role: 'admin' }, 'your_secret_key_12345');
  assert.equal((await call('GET', '/users', undefined, forged)).status, 401);
});

test('accounts: password change and removal end old logins', async () => {
  const u = await ok('POST', '/users', { role: 'referee', name: 'Temp', email: 'temp@x.test', password: PASSWORD }, admin);
  const first = await login('temp@x.test');
  const { token } = await ok('PUT', '/auth/password', { current: PASSWORD, password: 'another password' }, first);
  assert.equal((await call('GET', '/auth/me', undefined, first)).status, 401);
  await ok('GET', '/auth/me', undefined, token);
  await ok('DELETE', `/users/${u.id}`, undefined, admin);
  assert.equal((await call('GET', '/auth/me', undefined, token)).status, 401);
  assert.equal(await User.countDocuments({ email: 'temp@x.test' }), 0, 'nothing is kept');
  const old = (await ok('GET', '/users', undefined, admin)).find((x) => x.email === 'old@x.test');
  assert.equal(old.active, false);
  await ok('DELETE', `/users/${old.id}`, undefined, admin);
});

test('accounts: ADMIN_PASSWORD resets only when it changes', async () => {
  const { token } = await ok('PUT', '/auth/password', { current: PASSWORD, password: 'my own password' }, admin);
  await ensureAdmin('admin@4game.test', PASSWORD);
  await ok('GET', '/auth/me', undefined, token);
  await ensureAdmin('admin@4game.test', 'a new setting');
  admin = await login('admin@4game.test', 'a new setting');
});

test('login: repeated wrong passwords are blocked', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/auth/login', { email: 'guess@x.test', password: 'wrong' });
  assert.equal(last.status, 429);
  await login('org@4game.test');
});

test('tournament: drafts are private and only the owner can change it', async () => {
  assert.equal((await call('POST', '/tournaments', { name: 'X' })).status, 401);
  assert.equal((await call('POST', '/tournaments', { name: 'X' }, referee)).status, 403);
  assert.equal((await call('POST', '/tournaments', { name: 'X', matchMinutes: -5 }, organizer)).status, 400);
  const t = await ok('POST', '/tournaments', {
    name: 'KL Sevens', venue: 'Padang', startDate: '2027-01-09', pitches: ['Pitch 1', 'Pitch 2'], maxTeams: 8, status: 'active'
  }, organizer);
  tid = t._id;
  assert.equal(t.status, 'draft');
  assert.equal((await call('GET', `/tournaments/${tid}`)).status, 404);
  assert.equal((await ok('GET', '/tournaments')).length, 0);
  assert.equal((await ok('GET', '/tournaments', undefined, organizer)).length, 1);
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { name: 'Early' })).status, 404);
  await ok('PUT', `/tournaments/${tid}/registration`, { open: true }, organizer);
  assert.equal((await call('PUT', `/tournaments/${tid}`, { name: 'Mine' }, other)).status, 403);
  assert.equal((await call('DELETE', `/tournaments/${tid}`, undefined, other)).status, 403);
  await ok('PUT', `/tournaments/${tid}`, { description: 'By admin' }, admin);
});

test('teams: public sign-up waits for approval and contacts stay private', async () => {
  const body = (i) => ({ name: `Team ${i}`, contactPerson: 'Someone', phone: '0123', status: 'approved', squad: [{ name: 'P', number: 1 }], consent: true, playersConsent: true });
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { name: 'No contact' })).status, 400);
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { ...body(1), consent: undefined })).status, 400);
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { ...body(1), playersConsent: false })).status, 400);
  for (let i = 1; i <= 8; i++) {
    const team = await ok('POST', `/tournaments/${tid}/teams`, body(i));
    assert.equal(team.status, 'pending');
    assert.equal((await call('PUT', `/teams/${team._id}`, { status: 'approved' })).status, 401);
    await ok('PUT', `/teams/${team._id}`, { status: 'approved' }, organizer);
  }
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { ...body(1), name: 'TEAM 1' })).status, 409);
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, body(9))).status, 409, 'full');
  const seen = await ok('GET', `/tournaments/${tid}/teams`);
  assert.equal(seen.length, 8);
  assert.equal(seen[0].phone, undefined);
  assert.equal((await ok('GET', `/tournaments/${tid}/teams`, undefined, organizer))[0].phone, '0123');
});

const play = async (m, home, away, token, winner) => {
  await ok('POST', `/matches/${m._id}/start`, {}, token);
  for (let i = 0; i < home; i++) await ok('POST', `/matches/${m._id}/events`, { type: 'try', team: 'home' }, token);
  for (let i = 0; i < away; i++) await ok('POST', `/matches/${m._id}/events`, { type: 'try', team: 'away' }, token);
  return ok('POST', `/matches/${m._id}/end`, { winner }, token);
};
const matches = (token) => ok('GET', `/tournaments/${tid}/matches`, undefined, token);
const find = async (code) => (await matches()).find((m) => m.code === code);

test('a tournament runs from the first match to the champion', async () => {
  const list = await ok('POST', `/tournaments/${tid}/fixtures`, {}, organizer);
  assert.equal(list.length, 16); // two pools of six, two semi-finals, third place, final
  assert.equal(new Date(list[0].startTime).toISOString(), '2027-01-09T01:00:00.000Z');
  assert.equal((await call('PUT', `/tournaments/${tid}`, { poolCount: 3 }, organizer)).status, 409);
  assert.equal((await call('POST', `/tournaments/${tid}/teams`, { name: 'Late' }, organizer)).status, 409);

  const a1 = list.find((m) => m.code === 'A1');
  assert.equal((await call('POST', `/matches/${a1._id}/start`, {})).status, 401);
  assert.equal((await call('POST', `/matches/${a1._id}/start`, {}, referee)).status, 403, 'not assigned yet');
  await ok('PUT', `/matches/${a1._id}`, { refereeId }, organizer);
  assert.equal((await ok('GET', '/matches/mine', undefined, referee)).length, 1);

  await ok('POST', `/matches/${a1._id}/start`, {}, referee);
  assert.equal((await call('POST', `/matches/${a1._id}/start`, {}, referee)).status, 409, 'starts once');
  assert.equal((await call('POST', `/tournaments/${tid}/fixtures`, {}, organizer)).status, 409);
  await ok('POST', `/matches/${a1._id}/events`, { type: 'try', team: 'home', player: 'Ali' }, referee);
  await ok('POST', `/matches/${a1._id}/events`, { type: 'conversion', team: 'home' }, referee);
  await ok('POST', `/matches/${a1._id}/events`, { type: 'try', team: 'away' }, referee);
  assert.equal((await ok('GET', '/matches/live')).length, 1);
  assert.equal((await call('POST', `/matches/${a1._id}/events`, { type: 'constructor', team: 'home' }, referee)).status, 400);
  let m = await ok('POST', `/matches/${a1._id}/undo`, {}, referee);
  assert.deepEqual([m.homeScore, m.awayScore, m.homeTries, m.awayTries], [7, 0, 1, 0]);
  m = await ok('POST', `/matches/${a1._id}/end`, {}, referee);
  assert.equal(m.winner, 'home');
  assert.equal((await call('POST', `/matches/${a1._id}/reopen`, {}, referee)).status, 403);

  const semi = await find('SF1');
  assert.equal(semi.homeTeamId, null);
  assert.equal(semi.homeTeamName, '1st Pool A');
  assert.equal((await call('POST', `/matches/${semi._id}/start`, {}, organizer)).status, 409);

  // The lower team number wins every other pool match.
  for (const p of list.filter((x) => x.stage === 'pool' && x.code !== 'A1')) {
    const homeWins = p.homeTeamName < p.awayTeamName;
    await play(p, homeWins ? 3 : 1, homeWins ? 1 : 3, organizer);
  }
  const tables = await ok('GET', `/tournaments/${tid}/standings`);
  assert.deepEqual(tables.map((t) => [t.pool, t.finished, t.rows[0].played]), [['A', true, 3], ['B', true, 3]]);
  const sf1 = await find('SF1');
  const sf2 = await find('SF2');
  assert.equal(sf1.homeTeamId, tables[0].rows[0].teamId);
  assert.equal(sf1.awayTeamId, tables[1].rows[1].teamId);

  await ok('POST', `/matches/${sf1._id}/start`, {}, organizer);
  assert.equal((await call('POST', `/matches/${sf1._id}/end`, {}, organizer)).status, 400, 'a draw needs a winner');
  await ok('POST', `/matches/${sf1._id}/end`, { winner: 'away' }, organizer);
  assert.equal((await find('F')).homeTeamId, sf1.awayTeamId);
  assert.equal((await find('3RD')).homeTeamId, sf1.homeTeamId);

  await ok('POST', `/matches/${sf1._id}/reopen`, {}, organizer);
  assert.equal((await find('F')).homeTeamId, null, 'reopening clears the final');
  await ok('POST', `/matches/${sf1._id}/end`, { winner: 'home' }, organizer);
  assert.equal((await call('POST', `/matches/${a1._id}/reopen`, {}, organizer)).status, 409);

  // Results from paper
  assert.equal((await call('POST', `/matches/${sf2._id}/end`, { homeScore: 5, awayScore: 10, homeTries: 2 }, organizer)).status, 400);
  await ok('POST', `/matches/${sf2._id}/end`, { homeScore: 5, awayScore: 10, homeTries: 1, awayTries: 2 }, organizer);
  await play(await find('3RD'), 1, 0, organizer);
  assert.equal((await ok('GET', `/tournaments/${tid}`)).status, 'active');
  await play(await find('F'), 2, 1, organizer);
  assert.equal((await ok('GET', `/tournaments/${tid}`)).status, 'completed');
  assert.equal((await find('F')).homeTeamName, sf1.homeTeamName);
});

test('two phones: every try counts once', async () => {
  const f = await find('F');
  await ok('POST', `/matches/${f._id}/reopen`, {}, organizer);
  await Promise.all(Array.from({ length: 10 }, () => ok('POST', `/matches/${f._id}/events`, { type: 'try', team: 'home' }, organizer)));
  const undone = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/matches/${f._id}/undo`, {}, organizer)));
  const m = await Match.findById(f._id);
  assert.equal(m.homeScore, 10 + 50 - 5 * undone.filter((r) => r.status === 200).length);
  assert.equal(m.homeScore, m.events.filter((e) => e.team === 'home').length * 5);
});

test('offline phone: things sent again or late are counted once, at the right time', async () => {
  const f = await find('F');
  const before = await Match.findById(f._id);
  const start = new Date(before.startedAt.getTime() - 10 * 60000);
  await Match.updateOne({ _id: f._id }, { startedAt: start });
  const id = 'a'.repeat(24);
  const at = new Date(start.getTime() + 4.5 * 60000).toISOString();
  const send = () => ok('POST', `/matches/${f._id}/events`, { id, at, type: 'try', team: 'home' }, organizer);
  await Promise.allSettled([send(), send()]);
  await send();
  let m = await ok('POST', `/matches/${f._id}/player`, { id, player: 'Ali' }, organizer);
  assert.equal(m.homeScore, before.homeScore + 5);
  assert.deepEqual([m.events.at(-1).minute, m.events.at(-1).player], [5, 'Ali']);
  assert.equal(m.squads.home[0].name, 'P');
  assert.deepEqual((await ok('GET', `/tournaments/${tid}/stats`)).map((p) => [p.player, p.tries, p.points]), [['Ali', 2, 10]]);
  assert.equal((await call('POST', `/matches/${f._id}/player`, { id, player: 'X' })).status, 401);
  for (let i = 0; i < 2; i++) m = await ok('POST', `/matches/${f._id}/undo`, { id }, organizer);
  assert.equal(m.homeScore, before.homeScore);
});

test('sponsors: only safe links and pictures', async () => {
  const put = (s, token = organizer) => call('PUT', `/tournaments/${tid}/sponsors`, s, token);
  const logo = 'data:image/png;base64,AAAA';
  assert.equal((await put([{ name: 'Kedai Demo', url: 'https://example.com', logo }])).status, 200);
  assert.equal((await put([{ name: 'X' }], other)).status, 403);
  for (const bad of [{ name: 'X', url: 'javascript:alert(1)' }, { name: 'X', logo: 'data:image/svg+xml;base64,AAAA' }, { url: 'https://example.com' }]) {
    assert.equal((await put([bad])).status, 400);
  }
  assert.equal((await ok('GET', `/tournaments/${tid}/sponsors`))[0].logo, logo);
  assert.equal((await ok('GET', `/tournaments/${tid}`)).sponsors, undefined);
});

test('delete removes the teams and matches too', async () => {
  await ok('DELETE', `/tournaments/${tid}`, undefined, organizer);
  assert.equal(await Match.countDocuments(), 0);
  assert.equal((await call('GET', '/tournaments/not-an-id')).status, 404);
});

test('privacy: names and contacts can be removed, results stay', async () => {
  const t = await ok('POST', '/tournaments', { name: 'Small', startDate: '2027-03-01', bracketType: 'league' }, organizer);
  await ok('PUT', `/tournaments/${t._id}/registration`, { open: true }, organizer);
  const ref = await ok('POST', '/users', { role: 'referee', name: 'Gone', email: 'gone@x.test', password: PASSWORD }, admin);
  for (const name of ['One', 'Two']) {
    const team = await ok('POST', `/tournaments/${t._id}/teams`, {
      name, contactPerson: 'Someone', phone: '0123', email: 'a@b.test', squad: [{ name: 'Ali' }, { name: 'Budi' }], consent: true, playersConsent: true
    });
    await ok('PUT', `/teams/${team._id}`, { status: 'approved' }, organizer);
  }
  const [m] = await ok('POST', `/tournaments/${t._id}/fixtures`, {}, organizer);
  await ok('PUT', `/matches/${m._id}`, { refereeId: ref.id }, organizer);
  await ok('POST', `/matches/${m._id}/start`, {}, organizer);
  for (const [team, player] of [['home', 'Ali'], ['home', 'ALI'], ['home', 'Budi'], ['away', 'Ali']]) {
    await ok('POST', `/matches/${m._id}/events`, { type: 'try', team, player }, organizer);
  }
  assert.equal((await call('POST', `/teams/${m.homeTeamId}/forget`, {}, other)).status, 403);
  assert.equal((await call('POST', `/teams/${m.homeTeamId}/forget`, { player: ' ' }, organizer)).status, 400);
  await ok('POST', `/teams/${m.homeTeamId}/forget`, { player: 'ali' }, organizer);
  let now = await ok('GET', `/matches/${m._id}`);
  assert.deepEqual(now.events.map((e) => e.player), [undefined, undefined, 'Budi', 'Ali']);
  assert.deepEqual(now.squads.home.map((p) => p.name), ['Budi']);
  const team = await ok('POST', `/teams/${m.homeTeamId}/forget`, {}, organizer);
  assert.deepEqual([team.phone, team.email, team.contactPerson, team.squad.length], [undefined, undefined, undefined, 0]);
  await ok('DELETE', `/users/${ref.id}`, undefined, admin);
  now = await ok('GET', `/matches/${m._id}`);
  assert.deepEqual([now.homeScore, now.awayScore, now.refereeId, now.refereeName], [15, 5, null, undefined]);
  assert.deepEqual(now.events.map((e) => e.player), [undefined, undefined, undefined, 'Ali']);
});
