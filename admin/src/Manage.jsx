import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { Alert, Empty, Field, Loading, TYPES, isoLocal, time } from './ui';

const NUMBERS = ['maxTeams', 'matchMinutes', 'breakMinutes', 'poolCount', 'qualifiersPerPool'];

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
      <Field label="Name"><input name="name" defaultValue={t?.name} required maxLength={120} /></Field>
      <Field label="Venue"><input name="venue" defaultValue={t?.venue} maxLength={200} /></Field>
      <Field label="About (optional)"><textarea name="description" rows={3} defaultValue={t?.description} maxLength={2000} /></Field>
      <div className="grid2">
        <Field label="Rugby format">
          <select name="format" defaultValue={t?.format || '7-a-side'}>
            <option value="7-a-side">7-a-side</option><option value="10-a-side">10-a-side</option><option value="15-a-side">15-a-side</option>
          </select>
        </Field>
        <Field label="Most teams allowed"><input name="maxTeams" type="number" min={2} max={64} defaultValue={t?.maxTeams || 16} required /></Field>
        <Field label="How teams play">
          <select name="bracketType" value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        {type === 'pools' && (
          <>
            <Field label="Number of pools"><input name="poolCount" type="number" min={2} max={8} defaultValue={t?.poolCount || 2} required /></Field>
            <Field label="Teams through from each pool"><input name="qualifiersPerPool" type="number" min={1} max={4} defaultValue={t?.qualifiersPerPool || 2} required /></Field>
          </>
        )}
      </div>
      {type !== 'league' && (
        <label className="check"><input name="thirdPlace" type="checkbox" defaultChecked={t?.thirdPlace ?? true} /> Play a third place match</label>
      )}
      <h3>Times and pitches</h3>
      <div className="grid2">
        <Field label="First day"><input name="startDate" type="date" defaultValue={isoLocal(t?.startDate).slice(0, 10)} required /></Field>
        <Field label="Pitches" hint="Put a comma between names."><input name="pitches" defaultValue={(t?.pitches || ['Pitch 1']).join(', ')} required /></Field>
        <Field label="First match of the day"><input name="dayStart" type="time" defaultValue={t?.dayStart || '09:00'} required /></Field>
        <Field label="Day ends"><input name="dayEnd" type="time" defaultValue={t?.dayEnd || '18:00'} required /></Field>
        <Field label="Minutes for each match"><input name="matchMinutes" type="number" min={5} max={120} defaultValue={t?.matchMinutes ?? 15} required /></Field>
        <Field label="Minutes between matches"><input name="breakMinutes" type="number" min={0} max={60} defaultValue={t?.breakMinutes ?? 5} required /></Field>
      </div>
      <Alert>{error}</Alert>
      <button className="btn primary" disabled={busy}>{label}</button>
    </form>
  );
}

export function Settings({ t, reload }) {
  const { busy, error, run } = useAction();
  const removal = useAction();
  const [saved, setSaved] = useState(false);
  const remove = () => {
    if (window.confirm(`Delete ${t.name} with all its teams and results? This cannot be undone.`)) {
      removal.run(async () => { await api('DELETE', `/tournaments/${t._id}`); window.location.hash = '#/'; });
    }
  };
  return (
    <div className="narrow">
      <TournamentForm
        t={t} busy={busy} error={error} label="Save settings"
        onSave={(body) => { setSaved(false); run(async () => { await api('PUT', `/tournaments/${t._id}`, body); await reload(); setSaved(true); }); }}
      />
      {saved && <p className="good" role="status">Saved. New times are used the next time you make the fixtures.</p>}
      <div className="panel danger">
        <h3>Delete tournament</h3>
        <p>This also deletes its teams, matches and results.</p>
        <Alert>{removal.error}</Alert>
        <button className="btn" onClick={remove} disabled={removal.busy}>Delete tournament</button>
      </div>
    </div>
  );
}

export function ManageTeams({ t, reload }) {
  const state = useLoad(`/tournaments/${t._id}/teams`, 30);
  const { busy, error, run } = useAction();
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
            <h3>{open ? 'Registration is open' : 'Registration is closed'}</h3>
            <p>{open
              ? 'Teams can register on this page. Share this link with them:'
              : 'Open it so that teams can register themselves. The tournament becomes public.'}</p>
            {open && <input readOnly aria-label="Registration link" value={`${window.location.origin}/#/t/${t._id}/register`} onFocus={(e) => e.target.select()} />}
            <button className={`btn ${open ? '' : 'primary'}`} disabled={busy}
              onClick={() => act('PUT', `/tournaments/${t._id}/registration`, { open: !open })}>
              {open ? 'Close and make private' : 'Open registration'}
            </button>
          </div>
          <form className="panel" onSubmit={add}>
            <h3>Add a team yourself</h3>
            <Field label="Team name"><input name="name" required maxLength={80} /></Field>
            <Field label="State or city"><input name="state" maxLength={80} /></Field>
            <button className="btn primary" disabled={busy}>Add team</button>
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
                        <small>{[x.state, x.contactPerson, x.phone, x.email, x.squad.length > 0 && `${x.squad.length} players`].filter(Boolean).join(', ')}</small>
                      </div>
                      {!locked && status !== 'approved' && <button className="btn small primary" disabled={busy} onClick={() => act('PUT', `/teams/${x._id}`, { status: 'approved' })}>Approve</button>}
                      {!locked && status !== 'rejected' && <button className="btn small" disabled={busy} onClick={() => act('PUT', `/teams/${x._id}`, { status: 'rejected' })}>{status === 'pending' ? 'Reject' : 'Take out'}</button>}
                      {!locked && status === 'rejected' && <button className="btn small" disabled={busy} onClick={() => act('DELETE', `/teams/${x._id}`)}>Delete</button>}
                    </li>
                  ))}
                </ul>
              </section>
            );
          };
          return teams.length
            ? [group('pending', 'Waiting for you'), group('approved', 'Approved'), group('rejected', 'Not taking part')]
            : <Empty title="No teams yet">Open registration, or add the teams yourself.</Empty>;
        }}
      </Loading>
    </>
  );
}

export function ManageFixtures({ t, reload }) {
  const state = useLoad(`/tournaments/${t._id}/matches`, 30);
  const referees = useLoad('/referees');
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(null);
  const make = (remake) => {
    if (remake && !window.confirm('Make all fixtures again? Times, pitches and referees you changed will be lost.')) return;
    run(async () => {
      await api('POST', `/tournaments/${t._id}/fixtures`, {});
      await Promise.all([state.reload(), reload()]);
    });
  };
  const clear = () => {
    if (!window.confirm('Delete all fixtures? You can then change the teams.')) return;
    run(async () => { await api('DELETE', `/tournaments/${t._id}/fixtures`); await Promise.all([state.reload(), reload()]); });
  };
  const save = (id, body) => run(async () => { await api('PUT', `/matches/${id}`, body); await state.reload(); setEditing(null); });
  return (
    <Loading state={state}>
      {(all) => {
        if (!all.length) {
          return (
            <Empty title="No fixtures yet">
              {`You have ${t.teamCount} approved teams. The fixtures, times and pitches are made for you, and the tournament becomes public.`}
              <Alert>{error}</Alert>
              <button className="btn primary" disabled={busy} onClick={() => make(false)}>Make fixtures</button>
            </Empty>
          );
        }
        const started = all.some((m) => m.status !== 'scheduled');
        return (
          <>
            {!started && (
              <div className="bar">
                <span className="quiet">Nothing has started, so you can still change everything.</span>
                <span className="buttons">
                  <button className="btn" disabled={busy} onClick={() => make(true)}>Make again</button>
                  <button className="btn" disabled={busy} onClick={clear}>Delete fixtures</button>
                </span>
              </div>
            )}
            <Alert>{error}</Alert>
            {referees.data?.length === 0 && <p className="quiet note">There are no referee accounts yet. An admin can add them on the People page. You can also score every match yourself.</p>}
            <ul className="rows">
              {all.map((m) => (
                <li key={m._id}>
                  <div>
                    <strong>{m.homeTeamName} v {m.awayTeamName}</strong>
                    <small>{m.code}, {time(m.startTime)}, {m.pitch}</small>
                  </div>
                  <select aria-label={`Referee for ${m.code}`} value={m.refereeId || ''} disabled={busy || m.status === 'completed'}
                    onChange={(e) => save(m._id, { refereeId: e.target.value || null })}>
                    <option value="">No referee</option>
                    {(referees.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  {m.status === 'scheduled' && <button className="btn small" onClick={() => setEditing(editing === m._id ? null : m._id)}>Move</button>}
                  <a className="btn small" href={`#/m/${m._id}`}>{m.status === 'completed' ? 'Result' : 'Score'}</a>
                  {editing === m._id && (
                    <form className="move" onSubmit={(e) => {
                      e.preventDefault();
                      const f = Object.fromEntries(new FormData(e.target));
                      save(m._id, { startTime: `${f.startTime}:00+08:00`, pitch: f.pitch });
                    }}>
                      <Field label="Date and time"><input name="startTime" type="datetime-local" defaultValue={isoLocal(m.startTime)} required /></Field>
                      <Field label="Pitch"><select name="pitch" defaultValue={m.pitch}>{[...new Set([m.pitch, ...t.pitches])].map((p) => <option key={p}>{p}</option>)}</select></Field>
                      <button className="btn primary" disabled={busy}>Save</button>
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
