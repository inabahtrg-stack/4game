const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { User, Tournament, Team, Match } = require('./models');
const { hash, signToken, publicUser, readUser, requireRole } = require('./auth');
const { generateFixtures, checkSetup } = require('./fixtures');
const { computeStats } = require('./stats');
const { buildTables, updateProgress, startedDependants } = require('./progress');

const EVENTS = {
  try: 5, conversion: 2, penalty: 3, 'drop-goal': 3, 'penalty-try': 7, 'yellow-card': 0, 'red-card': 0
};
const isTry = (type) => type === 'try' || type === 'penalty-try';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const pick = (body, fields) =>
  Object.fromEntries(fields.filter((f) => body?.[f] !== undefined).map((f) => [f, body[f]]));

const TOURNAMENT_FIELDS = ['name', 'description', 'venue', 'format', 'bracketType', 'poolCount',
  'qualifiersPerPool', 'thirdPlace', 'maxTeams', 'startDate', 'dayStart', 'dayEnd',
  'matchMinutes', 'breakMinutes', 'pitches'];
const TEAM_FIELDS = ['name', 'state', 'contactPerson', 'email', 'phone', 'squad'];

const canManage = (user, t) =>
  !!user && (user.role === 'admin' || (user.role === 'organizer' && String(t.createdBy) === String(user._id)));

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use('/api/v1/tournaments/:id/sponsors', express.json({ limit: '1mb' }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  app.use('/api/v1', api);

  api.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date(),
      uptime: process.uptime(),
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
    });
  });

  api.use((req, res, next) => {
    if (mongoose.connection.readyState === 1) return next();
    res.status(503).json({ error: 'The database is offline. Please try again later.' });
  });

  // Express 4 does not catch errors from async handlers by itself.
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const get = (path, ...h) => api.get(path, ...h.map(wrap));
  const post = (path, ...h) => api.post(path, ...h.map(wrap));
  const put = (path, ...h) => api.put(path, ...h.map(wrap));
  const del = (path, ...h) => api.delete(path, ...h.map(wrap));

  api.param('id', (req, res, next, value) => {
    if (!/^[a-f\d]{24}$/i.test(value)) return res.status(404).json({ error: 'Not found.' });
    next();
  });
  api.use(wrap(readUser));

  const staff = requireRole('organizer', 'admin');
  const admin = requireRole('admin');

  // Drafts exist only for the people who manage them.
  const loadTournament = async (req, res, next) => {
    req.tournament = await Tournament.findById(req.params.id);
    if (!req.tournament || (req.tournament.status === 'draft' && !canManage(req.user, req.tournament))) {
      fail(404, 'Tournament not found.');
    }
    next();
  };
  const manage = async (req, res, next) => {
    if (!req.user) fail(401, 'Please sign in first.');
    if (!canManage(req.user, req.tournament)) fail(403, 'You can only change your own tournaments.');
    next();
  };
  const loadMatch = async (req, res, next) => {
    req.match = await Match.findById(req.params.id);
    req.tournament = req.match && await Tournament.findById(req.match.tournamentId);
    if (!req.tournament || (req.tournament.status === 'draft' && !canManage(req.user, req.tournament))) {
      fail(404, 'Match not found.');
    }
    next();
  };
  const canScore = (user, match, t) =>
    canManage(user, t) || (user?.role === 'referee' && String(match.refereeId) === String(user._id));
  const score = async (req, res, next) => {
    if (!req.user) fail(401, 'Please sign in first.');
    if (!canScore(req.user, req.match, req.tournament)) fail(403, 'You are not the referee of this match.');
    next();
  };

  // ---------- Accounts ----------

  const loginLimit = rateLimit({
    windowMs: 15 * 60000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${text(req.body?.email).toLowerCase()}`,
    message: { error: 'Too many tries. Please wait 15 minutes.' }
  });

  post('/auth/login', loginLimit, async (req, res) => {
    const email = text(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = email && await User.findOne({ email, active: true });
    if (!user || !(await bcrypt.compare(password, user.password))) fail(401, 'Wrong email or password.');
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  get('/auth/me', async (req, res) => {
    if (!req.user) fail(401, 'Please sign in first.');
    res.json(publicUser(req.user));
  });

  const checkPassword = (p) => {
    if (typeof p !== 'string' || p.length < 8) fail(400, 'The password needs at least 8 characters.');
    if (Buffer.byteLength(p) > 72) fail(400, 'The password is too long.');
  };

  put('/auth/password', loginLimit, async (req, res) => {
    if (!req.user) fail(401, 'Please sign in first.');
    if (!(await bcrypt.compare(String(req.body?.current || ''), req.user.password))) {
      fail(400, 'The current password is wrong.');
    }
    checkPassword(req.body?.password);
    req.user.password = await hash(req.body.password);
    req.user.tokenVersion++;
    await req.user.save();
    res.json({ token: signToken(req.user), user: publicUser(req.user) });
  });

  get('/users', admin, async (req, res) => {
    // Closed accounts from before are listed too, so that their data can be deleted.
    res.json((await User.find().sort('name')).map((u) => ({ ...publicUser(u), active: u.active })));
  });

  const ROLES = ['referee', 'organizer', 'admin'];
  post('/users', admin, async (req, res) => {
    const email = text(req.body?.email).toLowerCase();
    const name = text(req.body?.name);
    if (!/^\S+@\S+\.\S+$/.test(email)) fail(400, 'Enter a valid email.');
    if (!name) fail(400, 'Enter a name.');
    if (!ROLES.includes(req.body?.role)) fail(400, 'Choose a role.');
    checkPassword(req.body?.password);
    if (await User.exists({ email, active: true })) fail(409, 'This email already has an account.');
    const user = await User.findOneAndUpdate({ email }, {
      $set: { name, role: req.body.role, password: await hash(req.body.password), active: true },
      $inc: { tokenVersion: 1 }
    }, { upsert: true, returnDocument: 'after' });
    res.status(201).json(publicUser(user));
  });

  del('/users/:id', admin, async (req, res) => {
    if (String(req.user._id) === req.params.id) fail(400, 'You cannot remove your own account.');
    await Match.updateMany({ refereeId: req.params.id }, { $set: { refereeId: null } });
    await User.deleteOne({ _id: req.params.id });
    res.json({ success: true });
  });

  get('/referees', staff, async (req, res) => {
    const list = await User.find({ role: 'referee', active: true }).sort('name');
    res.json(list.map((u) => ({ id: u._id, name: u.name })));
  });

  // ---------- Tournaments ----------

  const view = (t, user, teamCount) => ({
    ...t.toObject(), createdBy: undefined, teamCount, canManage: canManage(user, t)
  });

  get('/tournaments', async (req, res) => {
    const filter = { status: { $ne: 'draft' } };
    const all = await Tournament.find(
      req.user?.role === 'admin' ? {} : req.user ? { $or: [filter, { createdBy: req.user._id }] } : filter
    ).sort('-startDate');
    const counts = await Team.aggregate([
      { $match: { status: 'approved', tournamentId: { $in: all.map((t) => t._id) } } },
      { $group: { _id: '$tournamentId', n: { $sum: 1 } } }
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    res.json(all.map((t) => view(t, req.user, byId.get(String(t._id)) || 0)));
  });

  const tournamentBody = (body) => {
    const data = pick(body, TOURNAMENT_FIELDS);
    if (data.pitches !== undefined) {
      if (!Array.isArray(data.pitches)) fail(400, 'Enter at least one pitch.');
      data.pitches = [...new Set(data.pitches.map(text).filter(Boolean))].slice(0, 20);
      if (!data.pitches.length) fail(400, 'Enter at least one pitch.');
    }
    return data;
  };

  post('/tournaments', staff, async (req, res) => {
    const t = await Tournament.create({ ...tournamentBody(req.body), createdBy: req.user._id });
    res.status(201).json(view(t, req.user, 0));
  });

  const countTeams = (t) => Team.countDocuments({ tournamentId: t._id, status: 'approved' });

  get('/tournaments/:id', loadTournament, async (req, res) => {
    res.json(view(req.tournament, req.user, await countTeams(req.tournament)));
  });

  put('/tournaments/:id', loadTournament, manage, async (req, res) => {
    const t = req.tournament;
    t.set(tournamentBody(req.body));
    const scoring = ['format', 'bracketType', 'poolCount', 'qualifiersPerPool', 'thirdPlace'];
    if (scoring.some((f) => t.isModified(f)) && await Match.exists({ tournamentId: t._id })) {
      fail(409, 'Delete the fixtures before you change the format.');
    }
    await t.save();
    res.json(view(t, req.user, await countTeams(t)));
  });

  // Opens or closes public team registration. Fixtures and results set the other states.
  put('/tournaments/:id/registration', loadTournament, manage, async (req, res) => {
    const t = req.tournament;
    if (!['draft', 'registration'].includes(t.status)) fail(409, 'The tournament has already started.');
    t.status = req.body?.open ? 'registration' : 'draft';
    await t.save();
    res.json(view(t, req.user, await countTeams(t)));
  });

  del('/tournaments/:id', loadTournament, manage, async (req, res) => {
    const tournamentId = req.tournament._id;
    await Promise.all([Match.deleteMany({ tournamentId }), Team.deleteMany({ tournamentId })]);
    await req.tournament.deleteOne();
    res.json({ success: true });
  });

  // ---------- Sponsors ----------

  get('/tournaments/:id/sponsors', loadTournament, async (req, res) => {
    const t = await Tournament.findById(req.params.id).select('+sponsors');
    res.json(t.sponsors || []);
  });

  put('/tournaments/:id/sponsors', loadTournament, manage, async (req, res) => {
    if (!Array.isArray(req.body) || req.body.length > 10) fail(400, 'Add up to 10 sponsors.');
    const sponsors = req.body.map((x) => {
      const s = { name: text(x?.name), url: text(x?.url), logo: text(x?.logo) };
      if (!s.name) fail(400, 'Enter the sponsor name.');
      if (s.url && !/^https?:\/\/\S{3,300}$/i.test(s.url)) fail(400, 'The sponsor link must start with https://');
      if (s.logo && (s.logo.length > 90000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.logo))) {
        fail(400, 'The logo is not a valid picture.');
      }
      return s;
    });
    await Tournament.updateOne({ _id: req.params.id }, { $set: { sponsors } }, { runValidators: true });
    res.json(sponsors);
  });

  // ---------- Teams ----------

  const teamView = (team, full) => {
    const o = team.toObject();
    return full ? o : { _id: o._id, name: o.name, state: o.state, squad: o.squad, status: o.status };
  };
  const teamBody = (body) => {
    const data = pick(body, TEAM_FIELDS);
    if (data.squad !== undefined) {
      if (!Array.isArray(data.squad)) fail(400, 'The squad list is not valid.');
      data.squad = data.squad.map((p) => ({ name: text(p?.name), number: Number(p?.number) || undefined }))
        .filter((p) => p.name).slice(0, 40);
    }
    return data;
  };
  const checkTeamName = async (t, name, except) => {
    if (!text(name)) fail(400, 'Enter a team name.');
    const names = await Team.find({ tournamentId: t._id, status: { $ne: 'rejected' }, _id: { $ne: except } }, 'name');
    if (names.some((x) => x.name.toLowerCase() === text(name).toLowerCase())) {
      fail(409, 'A team with this name is already registered.');
    }
  };
  const checkOpen = async (t) => {
    if (await Match.exists({ tournamentId: t._id })) fail(409, 'The fixtures are already made. Delete them to change the teams.');
  };
  const checkRoom = async (t) => {
    if (await countTeams(t) >= t.maxTeams) fail(409, `The tournament is full (${t.maxTeams} teams).`);
  };

  get('/tournaments/:id/teams', loadTournament, async (req, res) => {
    const full = canManage(req.user, req.tournament);
    const teams = await Team.find({ tournamentId: req.tournament._id, ...(full ? {} : { status: 'approved' }) }).sort('createdAt');
    res.json(teams.map((t) => teamView(t, full)));
  });

  const registerLimit = rateLimit({
    windowMs: 3600000, limit: 60, standardHeaders: true, legacyHeaders: false,
    skip: (req) => !!req.user, message: { error: 'Too many registrations. Please try again later.' }
  });

  post('/tournaments/:id/teams', registerLimit, loadTournament, async (req, res) => {
    const t = req.tournament;
    const manager = canManage(req.user, t);
    if (!manager && t.status !== 'registration') fail(409, 'Registration is closed.');
    const data = teamBody(req.body);
    if (!manager && !(text(data.contactPerson) && text(data.phone))) {
      fail(400, 'Enter a contact person and a phone number.');
    }
    if (!manager && req.body.consent !== true) fail(400, 'Please read and accept the privacy notice.');
    if (!manager && data.squad?.length && req.body.playersConsent !== true) {
      fail(400, 'Please confirm that the players agree to show their names.');
    }
    await checkOpen(t);
    await checkTeamName(t, data.name);
    await checkRoom(t);
    const team = await Team.create({ ...data, tournamentId: t._id, status: manager ? 'approved' : 'pending',
      ...(!manager && { consentAt: new Date(), ...(data.squad?.length && { playersConsentAt: new Date() }) })
    });
    res.status(201).json(teamView(team, true));
  });

  const loadTeam = async (req, res, next) => {
    req.team = await Team.findById(req.params.id);
    req.tournament = req.team && await Tournament.findById(req.team.tournamentId);
    if (!req.tournament) fail(404, 'Team not found.');
    next();
  };

  put('/teams/:id', loadTeam, manage, async (req, res) => {
    const { team, tournament } = req;
    const data = teamBody(req.body);
    const status = req.body?.status;
    if (data.name !== undefined || status === 'approved') {
      await checkTeamName(tournament, data.name ?? team.name, team._id);
    }
    if ((status && status !== team.status) || (data.name !== undefined && text(data.name) !== team.name)) {
      await checkOpen(tournament);
    }
    if (status === 'approved' && team.status !== 'approved') await checkRoom(tournament);
    team.set(data);
    if (status) team.status = status;
    await team.save();
    res.json(teamView(team, true));
  });

  // Deletes personal data and keeps the results: one player by name, or the contact and all players.
  post('/teams/:id/forget', loadTeam, manage, async (req, res) => {
    const { team } = req;
    const player = text(req.body?.player).toLowerCase();
    if (req.body?.player !== undefined && !player) fail(400, 'Enter a name.');
    const gone = (name) => !player || text(name).toLowerCase() === player;
    team.squad = team.squad.filter((p) => !gone(p.name));
    if (!player) team.set({ contactPerson: undefined, phone: undefined, email: undefined });
    await team.save();
    for (const side of ['home', 'away']) {
      const played = await Match.find({ [`${side}TeamId`]: team._id }, 'events');
      const names = [...new Set(played.flatMap((m) => m.events)
        .filter((e) => e.team === side && e.player && gone(e.player)).map((e) => e.player))];
      if (names.length) {
        await Match.updateMany({ [`${side}TeamId`]: team._id }, { $unset: { 'events.$[e].player': '' } },
          { arrayFilters: [{ 'e.team': side, 'e.player': { $in: names } }] });
      }
    }
    res.json(teamView(team, true));
  });

  del('/teams/:id', loadTeam, manage, async (req, res) => {
    await checkOpen(req.tournament);
    await req.team.deleteOne();
    res.json({ success: true });
  });

  // ---------- Fixtures ----------

  const matchView = (m, user, t) => ({ ...m.toObject(), canScore: canScore(user, m, t) });
  const listMatches = async (t, user) =>
    (await Match.find({ tournamentId: t._id }).sort('startTime pitch').populate('refereeId', 'name'))
      .map((m) => {
        const referee = m.refereeId;
        m.depopulate('refereeId');
        return { ...matchView(m, user, t), refereeName: referee?.name };
      });

  const checkNotStarted = async (t) => {
    if (await Match.exists({ tournamentId: t._id, status: { $ne: 'scheduled' } })) {
      fail(409, 'A match has already started, so the fixtures cannot be changed.');
    }
  };

  post('/tournaments/:id/fixtures', loadTournament, manage, async (req, res) => {
    const t = req.tournament;
    await checkNotStarted(t);
    const teams = await Team.find({ tournamentId: t._id, status: 'approved' }).sort('createdAt');
    const problem = checkSetup(teams, t);
    if (problem) fail(400, problem);
    const fixtures = generateFixtures(teams, t);
    await Match.deleteMany({ tournamentId: t._id });
    await Match.insertMany(fixtures.map((m) => ({ ...m, tournamentId: t._id })));
    t.status = 'active';
    t.endDate = fixtures[fixtures.length - 1].startTime;
    await t.save();
    res.status(201).json(await listMatches(t, req.user));
  });

  del('/tournaments/:id/fixtures', loadTournament, manage, async (req, res) => {
    await checkNotStarted(req.tournament);
    await Match.deleteMany({ tournamentId: req.tournament._id });
    req.tournament.status = 'registration';
    await req.tournament.save();
    res.json({ success: true });
  });

  get('/tournaments/:id/matches', loadTournament, async (req, res) => {
    res.json(await listMatches(req.tournament, req.user));
  });

  get('/tournaments/:id/standings', loadTournament, async (req, res) => {
    const [matches, teams] = await Promise.all([
      Match.find({ tournamentId: req.tournament._id }), Team.find({ tournamentId: req.tournament._id })
    ]);
    res.json(buildTables(matches, teams, req.tournament.format));
  });

  get('/tournaments/:id/stats', loadTournament, async (req, res) => {
    res.json(computeStats(await Match.find({ tournamentId: req.tournament._id }), EVENTS));
  });

  // ---------- Matches ----------

  const withTournament = async (matches) => {
    const ts = await Tournament.find({ _id: { $in: matches.map((m) => m.tournamentId) }, status: { $ne: 'draft' } });
    const byId = new Map(ts.map((t) => [String(t._id), t]));
    return matches.filter((m) => byId.has(String(m.tournamentId)))
      .map((m) => ({ ...m.toObject(), tournamentName: byId.get(String(m.tournamentId)).name }));
  };

  get('/matches/live', async (req, res) => {
    res.json(await withTournament(await Match.find({ status: 'live' }).sort('startTime')));
  });

  get('/matches/mine', requireRole('referee'), async (req, res) => {
    res.json(await withTournament(await Match.find({ refereeId: req.user._id }).sort('startTime')));
  });

  const sendMatch = async (req, res, m) => {
    const [referee, home, away] = await Promise.all([
      m.refereeId && User.findById(m.refereeId, 'name'),
      m.homeTeamId && Team.findById(m.homeTeamId, 'squad'),
      m.awayTeamId && Team.findById(m.awayTeamId, 'squad')
    ]);
    res.json({ squads: { home: home?.squad || [], away: away?.squad || [] }, format: req.tournament.format, ...matchView(m, req.user, req.tournament), refereeName: referee?.name,
      canManage: canManage(req.user, req.tournament), tournamentName: req.tournament.name });
  };

  get('/matches/:id', loadMatch, (req, res) => sendMatch(req, res, req.match));

  // Time, pitch and referee
  put('/matches/:id', loadMatch, manage, async (req, res) => {
    const data = pick(req.body, ['startTime', 'pitch', 'refereeId']);
    if (data.refereeId === '') data.refereeId = null;
    if (data.refereeId && !(await User.exists({ _id: String(data.refereeId), role: 'referee', active: true }))) {
      fail(400, 'This referee account does not exist.');
    }
    req.match.set(data);
    await req.match.save();
    await sendMatch(req, res, req.match);
  });

  // Each change names the state it expects, so two phones cannot apply it twice.
  const change = async (req, res, expected, update, message) => {
    const m = await Match.findOneAndUpdate({ _id: req.match._id, ...expected }, update,
      { returnDocument: 'after', runValidators: true });
    if (!m) fail(409, message);
    return m;
  };

  // A referee's phone can work without internet and send everything later, with the
  // time it happened. Sending the same thing twice must then change nothing.
  const happenedAt = (value, earliest) => {
    const at = typeof value === 'string' ? Date.parse(value) : NaN;
    const now = Date.now();
    return new Date(at >= earliest && at <= now ? at : now);
  };

  post('/matches/:id/start', loadMatch, score, async (req, res) => {
    if (!req.match.homeTeamId || !req.match.awayTeamId) fail(409, 'The teams for this match are not known yet.');
    const m = await change(req, res, { status: 'scheduled' },
      { $set: { status: 'live', startedAt: happenedAt(req.body?.at, Date.now() - 6 * 3600000) } }, 'This match has already started.');
    await sendMatch(req, res, m);
  });

  const eventId = (body) => (/^[a-f\d]{24}$/.test(body?.id) ? body.id : null);

  post('/matches/:id/events', loadMatch, score, async (req, res) => {
    const { type, team } = req.body || {};
    if (!Object.hasOwn(EVENTS, type) || !['home', 'away'].includes(team)) fail(400, 'Unknown event.');
    const _id = eventId(req.body) || new mongoose.Types.ObjectId().toString();
    if (req.match.events.id(_id)) return sendMatch(req, res, req.match);
    const started = req.match.startedAt?.getTime() || Date.now();
    const timestamp = happenedAt(req.body.at, started);
    const minute = Math.min(Math.floor((timestamp - started) / 60000) + 1, 120);
    const m = await change(req, res, { status: 'live', 'events._id': { $ne: _id } }, {
      $push: { events: { _id, type, team, player: text(req.body.player) || undefined, minute, timestamp } },
      $inc: { [`${team}Score`]: EVENTS[type], [`${team}Tries`]: isTry(type) ? 1 : 0 }
    }, 'The match is not live.');
    await sendMatch(req, res, m);
  });

  // Adds the player to something that is already scored, so scoring itself is one tap.
  post('/matches/:id/player', loadMatch, score, async (req, res) => {
    const m = await change(req, res, { 'events._id': eventId(req.body) }, req.body?.player
      ? { $set: { 'events.$.player': text(req.body.player).slice(0, 80) } }
      : { $unset: { 'events.$.player': 1 } }, 'The match has changed. Please try again.');
    await sendMatch(req, res, m);
  });

  post('/matches/:id/undo', loadMatch, score, async (req, res) => {
    const id = eventId(req.body);
    const last = id ? req.match.events.id(id) : req.match.events.at(-1);
    if (id && !last) return sendMatch(req, res, req.match); // already undone
    if (!last) fail(409, 'There is nothing to undo.');
    const m = await change(req, res, { status: 'live', 'events._id': last._id }, {
      $pull: { events: { _id: last._id } },
      $inc: { [`${last.team}Score`]: -(EVENTS[last.type] || 0), [`${last.team}Tries`]: isTry(last.type) ? -1 : 0 }
    }, 'The match has changed. Please try again.');
    await sendMatch(req, res, m);
  });

  // Ends a match. A score can be sent too, for a result that was kept on paper.
  post('/matches/:id/end', loadMatch, score, async (req, res) => {
    const { match } = req;
    if (!match.homeTeamId || !match.awayTeamId) fail(409, 'The teams for this match are not known yet.');
    const data = { homeScore: match.homeScore, awayScore: match.awayScore, homeTries: match.homeTries, awayTries: match.awayTries };
    const typed = req.body?.homeScore !== undefined || req.body?.awayScore !== undefined;
    if (typed) {
      for (const f of Object.keys(data)) {
        const v = f.endsWith('Tries') ? req.body[f] ?? 0 : req.body[f];
        if (!Number.isInteger(v) || v < 0 || v > 300) fail(400, 'Enter the scores as whole numbers.');
        data[f] = v;
      }
      if (data.homeTries * 5 > data.homeScore || data.awayTries * 5 > data.awayScore) {
        fail(400, 'There are too many tries for this score.');
      }
    } else if (match.status !== 'live') {
      fail(409, 'The match is not live.');
    }
    let winner = data.homeScore > data.awayScore ? 'home' : data.homeScore < data.awayScore ? 'away' : 'draw';
    if (winner === 'draw' && match.stage === 'knockout') {
      if (!['home', 'away'].includes(req.body?.winner)) fail(400, 'A knockout match needs a winner. Choose who goes through.');
      winner = req.body.winner;
    }
    // The score is part of the condition, so that a try added meanwhile is not lost.
    const m = await change(req, res,
      { status: match.status === 'live' ? 'live' : 'scheduled', homeScore: match.homeScore, awayScore: match.awayScore },
      { $set: { ...data, winner, status: 'completed' } }, 'The match has changed. Please try again.');
    await updateProgress(m.tournamentId);
    await sendMatch(req, res, m);
  });

  post('/matches/:id/reopen', loadMatch, manage, async (req, res) => {
    if (await startedDependants(req.match)) fail(409, 'The next match has already started, so this result is final.');
    const m = await change(req, res, { status: 'completed' },
      { $set: { status: 'live', winner: null, startedAt: req.match.startedAt || new Date() } }, 'The match is not finished.');
    await updateProgress(m.tournamentId);
    await sendMatch(req, res, m);
  });

  // ---------- Errors ----------

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      const first = Object.values(err.errors || {})[0];
      return res.status(400).json({ error: `Please check the field "${first?.path || err.path}".` });
    }
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request is not valid.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

module.exports = { createApp };
