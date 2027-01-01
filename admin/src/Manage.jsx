import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { SponsorEditor } from './Sponsors';
import { ShareLink } from './share';
import { tr, trName } from './i18n';
import { parseSquad } from './squad';
import { Alert, Empty, Field, Loading, MatchRow, STATUS, TYPES, date, isoLocal, time } from './ui';

const NUMBERS = ['maxTeams', 'matchMinutes', 'breakMinutes', 'poolCount', 'qualifiersPerPool'];

// Corrects or deletes the personal data of one team, at any time. Results stay.
function TeamData({ team, onDone }) {
  const stats = useLoad(`/tournaments/${team.tournamentId}/stats`);
  const { busy, error, run } = useAction();
  const act = (method, path, body) => run(async () => { await api(method, `/teams/${team._id}${path}`, body); await Promise.all([stats.reload(), onDone()]); });
  const names = [...team.squad.map((p) => p.name), ...(stats.data || []).filter((p) => p.teamName === team.name).map((p) => p.player)];
  const players = names.filter((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
  const save = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    act('PUT', '', { ...f, squad: parseSquad(f.squad) });
  };
  return (
    <div className="teamdata">
      <form onSubmit={save} key={team.updatedAt}>
        <div className="grid2">
          <Field label={tr('Contact person')}><input name="contactPerson" defaultValue={team.contactPerson} maxLength={120} /></Field>
          <Field label={tr('Phone')}><input name="phone" type="tel" defaultValue={team.phone} maxLength={40} /></Field>
          <Field label={tr('Email (optional)')}><input name="email" type="email" defaultValue={team.email} maxLength={200} /></Field>
        </div>
        <Field label={tr('Players (optional)')} hint={tr('One player on each line, for example: 10 Ali. Everyone can see this list. For junior teams, write only a first name or a shirt number.')}>
          <textarea name="squad" rows={5} defaultValue={team.squad.map((p) => [p.number, p.name].filter(Boolean).join(' ')).join('\n')} />
        </Field>
        <button className="btn primary" disabled={busy}>{tr('Save')}</button>
      </form>
      <Alert>{error}</Alert>
      <h3>{tr('Delete personal data')}</h3>
      <p>{tr('Names are taken out of the team list, the match events and the statistics. Scores and results stay.')}</p>
      <div className="chips">
        {players.map((name) => (
          <button key={name} className="btn small" disabled={busy}
            onClick={() => window.confirm(tr('Delete {name} from this tournament? This cannot be undone.', { name })) && act('POST', '/forget', { player: name })}>
            {tr('Delete {name}', { name })}
          </button>
        ))}
        <button className="btn small" disabled={busy}
          onClick={() => window.confirm(tr('Delete the contact details and all player names of {name}? This cannot be undone.', { name: team.name })) && act('POST', '/forget', {})}>
          {tr('Delete contact and all players')}
        </button>
      </div>
    </div>
  );
}

export default function ManageTournament({ id, tab = 'today' }) {
  const state = useLoad(`/tournaments/${id}`, 30);
  const tabs = [['today', tr('Overview')], ['teams', tr('Teams')], ['fixtures', tr('Fixtures')], ['settings', tr('Settings')]];
  return (
    <Loading state={state}>
      {(t) => (t.canManage ? (
        <>
          <div className="bar">
            <div>
              <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
              <h1>{t.name}</h1>
              <p className="quiet">{date(t.startDate)}{t.venue && `, ${t.venue}`}</p>
            </div>
            {t.status !== 'draft' && (
              <div className="buttons">
                <a className="btn" href={`#/t/${id}`}>{tr('See it in the app')}</a>
                <a className="btn" href={`#/screen/${id}`} target="_blank" rel="noreferrer">{tr('Big screen')}</a>
              </div>
            )}
          </div>
          <nav className="tabs" aria-label={tr('Tournament pages')}>
            {tabs.map(([k, label]) => <a key={k} href={`#/dashboard/t/${id}/${k}`} aria-current={k === tab ? 'page' : undefined}>{label}</a>)}
          </nav>
          {tab === 'teams' ? <ManageTeams t={t} reload={state.reload} />
            : tab === 'fixtures' ? <ManageFixtures t={t} reload={state.reload} />
              : tab === 'settings' ? <Settings t={t} reload={state.reload} /> : <Today t={t} />}
        </>
      ) : <Empty title={tr('You can only change your own tournaments.')} />)}
    </Loading>
  );
}

// What needs the organiser now.
function Today({ t }) {
  const matches = useLoad(`/tournaments/${t._id}/matches`, 15);
  const teams = useLoad(`/tournaments/${t._id}/teams`, 30);
  const go = (tab) => `#/dashboard/t/${t._id}/${tab}`;
  return (
    <Loading state={matches}>
      {(all) => {
        const count = (status) => all.filter((m) => m.status === status).length;
        const waiting = (teams.data || []).filter((x) => x.status === 'pending').length;
        const facts = [
          [waiting, tr('Teams waiting for you'), 'teams'],
          [t.teamCount, tr('Approved teams'), 'teams'],
          ...(all.length ? [
            [count('live'), tr('Playing now'), 'fixtures'],
            [`${count('completed')}/${all.length}`, tr('Matches finished'), 'fixtures'],
            [all.filter((m) => m.status === 'scheduled' && !m.refereeId).length, tr('Matches without a referee'), 'fixtures']
          ] : [])
        ];
        const next = all.filter((m) => m.status !== 'completed').slice(0, 8);
        return (
          <>
            <div className="facts">
              {facts.map(([n, label, tab]) => <a key={label} href={go(tab)}><b>{n}</b>{label}</a>)}
            </div>
            {!all.length && (
              <Empty title={tr('Next step')}>
                {t.teamCount < 2 ? tr('Open registration, or add the teams yourself.') : tr('Your teams are ready. Make the fixtures.')}
                <br /><a className="btn primary" href={go(t.teamCount < 2 ? 'teams' : 'fixtures')}>{t.teamCount < 2 ? tr('Teams') : tr('Fixtures')}</a>
              </Empty>
            )}
            {next.length > 0 && (
              <>
                <h2>{tr('Next matches')}</h2>
                <div className="list">{next.map((m) => <MatchRow key={m._id} m={m} base="#/dashboard/m/" />)}</div>
              </>
            )}
          </>
        );
      }}
    </Loading>
  );
}

export function TournamentForm({ t, busy, error, label, onSave }) {
  const [type, setType] = useState(t?.bracketType || 'pools');
  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    for (const k of NUMBERS) if (body[k] !== undefined) body[k] = Number(body[k]);
    body.pitches = body.pitches.split(',');
    body.startDate = `${body.startDate}T00:00:00+08:00`;
    if (type !== 'league') body.thirdPlace = body.thirdPlace === 'on';
    onSave(body);
  };
  return (
    <form className="panel" onSubmit={submit}>
      <Field label={tr('Name')}><input name="name" defaultValue={t?.name} required maxLength={120} /></Field>
      <Field label={tr('Venue')}><input name="venue" defaultValue={t?.venue} maxLength={200} /></Field>
      <Field label={tr('About (optional)')}><textarea name="description" rows={3} defaultValue={t?.description} maxLength={2000} /></Field>
      <div className="grid2">
        <Field label={tr('Rugby format')}>
          <select name="format" defaultValue={t?.format || '7-a-side'}>
            <option value="7-a-side">7-a-side</option><option value="10-a-side">10-a-side</option><option value="15-a-side">15-a-side</option>
          </select>
        </Field>
        <Field label={tr('Most teams allowed')}><input name="maxTeams" type="number" min={2} max={64} defaultValue={t?.maxTeams || 16} required /></Field>
        <Field label={tr('How teams play')}>
          <select name="bracketType" value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        {type === 'pools' && (
          <>
            <Field label={tr('Number of pools')}><input name="poolCount" type="number" min={2} max={8} defaultValue={t?.poolCount || 2} required /></Field>
            <Field label={tr('Teams through from each pool')}><input name="qualifiersPerPool" type="number" min={1} max={4} defaultValue={t?.qualifiersPerPool || 2} required /></Field>
          </>
        )}
      </div>
      {type !== 'league' && (
        <label className="check"><input name="thirdPlace" type="checkbox" defaultChecked={t?.thirdPlace ?? true} /> {tr('Play a third place match')}</label>
      )}
      <h3>{tr('Times and pitches')}</h3>
      <div className="grid2">
        <Field label={tr('First day')}><input name="startDate" type="date" defaultValue={isoLocal(t?.startDate).slice(0, 10)} required /></Field>
        <Field label={tr('Pitches')} hint={tr('Put a comma between names.')}><input name="pitches" defaultValue={(t?.pitches || ['Pitch 1']).join(', ')} required /></Field>
        <Field label={tr('First match of the day')}><input name="dayStart" type="time" defaultValue={t?.dayStart || '09:00'} required /></Field>
        <Field label={tr('Day ends')}><input name="dayEnd" type="time" defaultValue={t?.dayEnd || '18:00'} required /></Field>
        <Field label={tr('Minutes for each match')}><input name="matchMinutes" type="number" min={5} max={120} defaultValue={t?.matchMinutes ?? 15} required /></Field>
        <Field label={tr('Minutes between matches')}><input name="breakMinutes" type="number" min={0} max={60} defaultValue={t?.breakMinutes ?? 5} required /></Field>
      </div>
      <Alert>{error}</Alert>
      <button className="btn primary" disabled={busy}>{label}</button>
    </form>
  );
}

function Settings({ t, reload }) {
  const { busy, error, run } = useAction();
  const removal = useAction();
  const [saved, setSaved] = useState(false);
  const remove = () => {
    if (window.confirm(tr('Delete {name} with all its teams and results? This cannot be undone.', { name: t.name }))) {
      removal.run(async () => { await api('DELETE', `/tournaments/${t._id}`); window.location.hash = '#/dashboard'; });
    }
  };
  return (
    <div className="narrow">
      <TournamentForm
        t={t} busy={busy} error={error} label={tr('Save settings')}
        onSave={(body) => { setSaved(false); run(async () => { await api('PUT', `/tournaments/${t._id}`, body); await reload(); setSaved(true); }); }}
      />
      {saved && <p className="good" role="status">{tr('Saved. New times are used the next time you make the fixtures.')}</p>}
      <SponsorEditor id={t._id} />
      <div className="panel danger">
        <h3>{tr('Delete tournament')}</h3>
        <p>{tr('This also deletes its teams, matches and results.')}</p>
        <Alert>{removal.error}</Alert>
        <button className="btn" onClick={remove} disabled={removal.busy}>{tr('Delete tournament')}</button>
      </div>
    </div>
  );
}

function ManageTeams({ t, reload }) {
  const state = useLoad(`/tournaments/${t._id}/teams`, 30);
  const { busy, error, run } = useAction();
  const [shown, setShown] = useState('');
  const locked = ['active', 'completed'].includes(t.status);
  const refresh = () => Promise.all([state.reload(), reload()]);
  const act = (method, path, body) => run(async () => { await api(method, path, body); await refresh(); });
  const add = (e) => {
    e.preventDefault();
    const form = e.target;
    run(async () => {
      await api('POST', `/tournaments/${t._id}/teams`, Object.fromEntries(new FormData(form)));
      form.reset();
      await refresh();
    });
  };
  const open = t.status === 'registration';
  return (
    <>
      {!locked && (
        <div className="split">
          <div className="panel">
            <h3>{open ? tr('Registration is open') : tr('Registration is closed')}</h3>
            <p>{open
              ? tr('Teams can register on this page. Share this link with them:')
              : tr('Open it so that teams can register themselves. The tournament becomes public.')}</p>
            {open && <input readOnly aria-label={tr('Registration link')} value={`${window.location.origin}/#/t/${t._id}/register`} onFocus={(e) => e.target.select()} />}
            {open && <ShareLink text={tr('Register your team for {name}', { name: t.name })} path={`/t/${t._id}/register`}>{tr('Share on WhatsApp')}</ShareLink>}
            <button className={`btn ${open ? '' : 'primary'}`} disabled={busy}
              onClick={() => act('PUT', `/tournaments/${t._id}/registration`, { open: !open })}>
              {open ? tr('Close and make private') : tr('Open registration')}
            </button>
          </div>
          <form className="panel" onSubmit={add}>
            <h3>{tr('Add a team yourself')}</h3>
            <Field label={tr('Team name')}><input name="name" required maxLength={80} /></Field>
            <Field label={tr('State or city')}><input name="state" maxLength={80} /></Field>
            <button className="btn primary" disabled={busy}>{tr('Add team')}</button>
          </form>
        </div>
      )}
      <Alert>{error}</Alert>
      <Loading state={state}>
        {(teams) => {
          const group = (status, title) => {
            const list = teams.filter((x) => x.status === status);
            return list.length > 0 && (
              <section key={status}>
                <h2>{title} ({list.length})</h2>
                <ul className="rows">
                  {list.map((x) => (
                    <li key={x._id}>
                      <div>
                        <strong>{x.name}</strong>
                        <small>{[x.state, x.contactPerson, x.phone, x.email, x.squad.length > 0 && tr('{n} players', { n: x.squad.length })].filter(Boolean).join(', ')}</small>
                      </div>
                      <button className="btn small" aria-expanded={shown === x._id} onClick={() => setShown(shown === x._id ? '' : x._id)}>{tr('Details')}</button>
                      {!locked && status !== 'approved' && <button className="btn small primary" disabled={busy} onClick={() => act('PUT', `/teams/${x._id}`, { status: 'approved' })}>{tr('Approve')}</button>}
                      {!locked && status !== 'rejected' && <button className="btn small" disabled={busy} onClick={() => act('PUT', `/teams/${x._id}`, { status: 'rejected' })}>{status === 'pending' ? tr('Reject') : tr('Take out')}</button>}
                      {!locked && status === 'rejected' && <button className="btn small" disabled={busy} onClick={() => act('DELETE', `/teams/${x._id}`)}>{tr('Delete')}</button>}
                      {shown === x._id && <TeamData team={x} onDone={refresh} />}
                    </li>
                  ))}
                </ul>
              </section>
            );
          };
          return teams.length
            ? [group('pending', tr('Waiting for you')), group('approved', tr('Approved')), group('rejected', tr('Not taking part'))]
            : <Empty title={tr('No teams yet')}>{tr('Open registration, or add the teams yourself.')}</Empty>;
        }}
      </Loading>
    </>
  );
}

function ManageFixtures({ t, reload }) {
  const state = useLoad(`/tournaments/${t._id}/matches`, 30);
  const referees = useLoad('/referees');
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(null);
  const make = (remake) => {
    if (remake && !window.confirm(tr('Make all fixtures again? Times, pitches and referees you changed will be lost.'))) return;
    run(async () => {
      await api('POST', `/tournaments/${t._id}/fixtures`, {});
      await Promise.all([state.reload(), reload()]);
    });
  };
  const clear = () => {
    if (!window.confirm(tr('Delete all fixtures? You can then change the teams.'))) return;
    run(async () => { await api('DELETE', `/tournaments/${t._id}/fixtures`); await Promise.all([state.reload(), reload()]); });
  };
  const save = (id, body) => run(async () => { await api('PUT', `/matches/${id}`, body); await state.reload(); setEditing(null); });
  return (
    <Loading state={state}>
      {(all) => {
        if (!all.length) {
          return (
            <Empty title={tr('No fixtures yet')}>
              {tr('You have {n} approved teams. The fixtures, times and pitches are made for you, and the tournament becomes public.', { n: t.teamCount })}
              <Alert>{error}</Alert>
              <button className="btn primary" disabled={busy} onClick={() => make(false)}>{tr('Make fixtures')}</button>
            </Empty>
          );
        }
        const started = all.some((m) => m.status !== 'scheduled');
        return (
          <>
            {!started && (
              <div className="bar">
                <span className="quiet">{tr('Nothing has started, so you can still change everything.')}</span>
                <span className="buttons">
                  <button className="btn" disabled={busy} onClick={() => make(true)}>{tr('Make again')}</button>
                  <button className="btn" disabled={busy} onClick={clear}>{tr('Delete fixtures')}</button>
                </span>
              </div>
            )}
            <Alert>{error}</Alert>
            {referees.data?.length === 0 && <p className="quiet note">{tr('There are no referee accounts yet. An admin can add them on the People page. You can also score every match yourself.')}</p>}
            <ul className="rows">
              {all.map((m) => (
                <li key={m._id}>
                  <div>
                    <strong>{trName(m.homeTeamName)} v {trName(m.awayTeamName)}</strong>
                    <small>{m.code}, {time(m.startTime)}, {m.pitch}</small>
                  </div>
                  <select aria-label={tr('Referee for {name}', { name: m.code })} value={m.refereeId || ''} disabled={busy || m.status === 'completed'}
                    onChange={(e) => save(m._id, { refereeId: e.target.value || null })}>
                    <option value="">{tr('No referee')}</option>
                    {(referees.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  {m.status === 'scheduled' && <button className="btn small" onClick={() => setEditing(editing === m._id ? null : m._id)}>{tr('Move')}</button>}
                  <a className="btn small" href={`#/dashboard/m/${m._id}`}>{m.status === 'completed' ? tr('Result') : tr('Score')}</a>
                  {editing === m._id && (
                    <form className="move" onSubmit={(e) => {
                      e.preventDefault();
                      const f = Object.fromEntries(new FormData(e.target));
                      save(m._id, { startTime: `${f.startTime}:00+08:00`, pitch: f.pitch });
                    }}>
                      <Field label={tr('Date and time')}><input name="startTime" type="datetime-local" defaultValue={isoLocal(m.startTime)} required /></Field>
                      <Field label={tr('Pitch')}><select name="pitch" defaultValue={m.pitch}>{[...new Set([m.pitch, ...t.pitches])].map((p) => <option key={p}>{p}</option>)}</select></Field>
                      <button className="btn primary" disabled={busy}>{tr('Save')}</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </>
        );
      }}
    </Loading>
  );
}
