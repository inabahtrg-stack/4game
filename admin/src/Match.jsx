import React, { useCallback, useEffect, useState } from 'react';
import { api, useAction, useLoad } from './api';
import { tr, trName } from './i18n';
import { ShareLink } from './share';
import { applyAction, cacheMatch, cachedMatch, newId, useQueue } from './offline';
import { Alert, Field, Loading, date, time } from './ui';

const LABEL = {
  try: tr('Try'), conversion: tr('Conversion'), penalty: tr('Penalty'), 'drop-goal': tr('Drop goal'),
  'penalty-try': tr('Penalty try'), 'yellow-card': tr('Yellow card'), 'red-card': tr('Red card')
};
const POINTS = [['try', 5], ['conversion', 2], ['penalty', 3], ['drop-goal', 3], ['penalty-try', 7]];

const BIN_MINUTES = { '7-a-side': 2, '10-a-side': 5, '15-a-side': 10 };

export default function Match({ id, dashboard }) {
  const state = useLoad(`/matches/${id}`, 10);
  const [match, setMatch] = useState(() => cachedMatch(id));
  // An answer that was asked for before the last tap can arrive after it, so keep the newest.
  const accept = useCallback((m) => {
    setMatch((old) => {
      if (old && old.updatedAt > m.updatedAt) return old;
      if (m.canScore) cacheMatch(m);
      return m;
    });
  }, []);
  useEffect(() => { if (state.data) accept(state.data); }, [state.data, accept]);
  return <Loading state={{ ...state, data: match }}>{(m) => <Page m={m} setMatch={accept} reload={state.reload} dashboard={dashboard} />}</Loading>;
}

function SinBin({ m }) {
  const [now, setNow] = useState(Date.now());
  const limit = BIN_MINUTES[m.format] * 60000;
  const out = m.status !== 'live' ? [] : m.events
    .filter((e) => e.type === 'yellow-card' && now - Date.parse(e.timestamp) < limit);
  useEffect(() => {
    if (m.status !== 'live') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [m.status]);
  return out.map((e) => {
    const left = Math.min(limit, Math.max(0, limit - (now - Date.parse(e.timestamp)))) / 1000;
    return (
      <p className="bin" key={e._id}>
        <b>{Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, '0')}</b>
        {tr('Sin bin')}: {[e.player, m[`${e.team}TeamName`]].filter(Boolean).join(', ')}
      </p>
    );
  });
}

function Page({ m: saved, setMatch, reload, dashboard }) {
  const q = useQueue(saved._id, setMatch);
  const m = q.queue.reduce(applyAction, saved);
  const played = m.status !== 'scheduled';
  const state = m.status === 'live' ? tr('Live') : m.status === 'completed' ? tr('Full time') : `${date(m.startTime)}, ${time(m.startTime)}`;
  const names = ['home', 'away'].map((s) => trName(m[`${s}TeamName`]));
  const share = `${played ? `${names[0]} ${m.homeScore} - ${m.awayScore} ${names[1]}` : `${names[0]} v ${names[1]}`}\n${state}. ${m.tournamentName}, ${trName(m.roundName)}`;
  return (
    <>
      <a className="back" href={dashboard ? `#/dashboard/t/${m.tournamentId}/fixtures` : `#/t/${m.tournamentId}`}>{m.tournamentName}</a>
      <div className="board">
        <p className="info">
          {m.status === 'live' && <b className="live">{tr('Live')}</b>}
          {m.status === 'completed' && <b>{tr('Full time')}</b>}
          <span>{trName(m.roundName)}</span><span>{date(m.startTime)}, {time(m.startTime)}</span><span>{m.pitch}</span>
        </p>
        {['home', 'away'].map((s) => (
          <div key={s} className={`team ${m.winner === s ? 'won' : ''}`}>
            <h1>{trName(m[`${s}TeamName`])}</h1>
            <output aria-label={tr('Score of {name}', { name: trName(m[`${s}TeamName`]) })}>{played ? m[`${s}Score`] : '-'}</output>
          </div>
        ))}
        {m.status === 'completed' && m.stage === 'knockout' && m.homeScore === m.awayScore && (
          <p className="info">{tr('{name} went through after a draw.', { name: m[`${m.winner}TeamName`] })}</p>
        )}
        {m.refereeName && <p className="info">{tr('Referee')}: {m.refereeName}</p>}
      </div>
      <SinBin m={m} />
      {m.canScore && <Controls m={m} q={q} setMatch={setMatch} reload={reload} />}
      {m.events.length > 0 && (
        <section>
          <h2>{tr('What happened')}</h2>
          <ol className="events">
            {[...m.events].reverse().map((e) => (
              <li key={e._id} className={e.type}>
                <span className="min">{e.minute}'</span>
                <strong>{LABEL[e.type]}</strong>
                <span>{m[`${e.team}TeamName`]}{e.player && `, ${e.player}`}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="buttons foot"><ShareLink text={share} path={`/m/${m._id}`}>{tr('Share on WhatsApp')}</ShareLink></div>
    </>
  );
}

function Controls({ m, q, setMatch, reload }) {
  const { busy, error, run } = useAction();
  const [asking, setAsking] = useState(null); // the event that still needs a player
  const [ending, setEnding] = useState(false);
  const [paper, setPaper] = useState(false);
  const send = (action, body = {}) => run(async () => {
    try {
      setMatch(await api('POST', `/matches/${m._id}/${action}`, body));
    } catch (e) { reload(); throw e; }
  });
  const waiting = q.queue.length > 0;
  const notice = (
    <>
      {q.offline && <p className="offline" role="status">{tr('No internet. {n} taps are saved on this phone and are sent when it is back. Keep scoring.', { n: q.queue.length })}</p>}
      <Alert>{q.refused && `${tr('Some taps were not saved, because the match changed on another device.')} ${q.refused}`}</Alert>
    </>
  );
  const ready = m.homeTeamId && m.awayTeamId;
  const winnerChoice = m.stage === 'knockout';

  if (m.status === 'completed') {
    if (waiting || q.refused) return <div className="panel">{notice}</div>;
    return m.canManage ? (
      <div className="panel">
        <h3>{tr('Wrong result?')}</h3>
        <p>{tr('Open the match again to correct it. This works until the next match starts.')}</p>
        <Alert>{error}</Alert>
        <button className="btn" disabled={busy} onClick={() => send('reopen')}>{tr('Open again')}</button>
      </div>
    ) : null;
  }

  if (m.status === 'scheduled') {
    return (
      <div className="panel">
        {!ready && <p>{tr('The teams are not known yet. They appear when the earlier matches are finished.')}</p>}
        <Alert>{error}</Alert>
        {notice}
        {ready && !paper && (
          <div className="buttons">
            <button className="btn primary big" disabled={busy} onClick={() => q.push('start')}>{tr('Start match')}</button>
            <button className="btn big" onClick={() => setPaper(true)}>{tr('Enter a final score')}</button>
          </div>
        )}
        {ready && paper && (
          <form onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.target));
            const { winner, ...numbers } = f;
            send('end', { ...Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, Number(v)])), winner });
          }}>
            <div className="grid2">
              {['home', 'away'].map((s) => (
                <React.Fragment key={s}>
                  <Field label={tr('Points of {name}', { name: m[`${s}TeamName`] })}><input name={`${s}Score`} type="number" min={0} max={300} required /></Field>
                  <Field label={tr('Tries of {name}', { name: m[`${s}TeamName`] })}><input name={`${s}Tries`} type="number" min={0} max={60} defaultValue={0} required /></Field>
                </React.Fragment>
              ))}
            </div>
            {winnerChoice && (
              <Field label={tr('If it is a draw, who goes through?')}>
                <select name="winner" defaultValue="">
                  <option value="">{tr('Choose only for a draw')}</option><option value="home">{m.homeTeamName}</option><option value="away">{m.awayTeamName}</option>
                </select>
              </Field>
            )}
            <div className="buttons">
              <button className="btn primary" disabled={busy}>{tr('Save result')}</button>
              <button type="button" className="btn" onClick={() => setPaper(false)}>{tr('Cancel')}</button>
            </div>
          </form>
        )}
      </div>
    );
  }

  const add = (type, team) => {
    const id = newId();
    q.push('events', { id, type, team });
    setAsking(type === 'penalty-try' ? null : id);
  };
  const asked = m.events.find((e) => e._id === asking);
  const setPlayer = (player) => { q.push('player', { id: asking, player }); setAsking(null); };
  const last = m.events[m.events.length - 1];
  const draw = m.homeScore === m.awayScore;
  return (
    <div className="panel scoring">
      {notice}
      {asked && <PlayerPick key={asking} e={asked} m={m} onPick={setPlayer} onSkip={() => setAsking(null)} />}
      <div className="pads">
        {['home', 'away'].map((s) => (
          <fieldset key={s}>
            <legend>{m[`${s}TeamName`]}</legend>
            {POINTS.map(([type, n]) => (
              <button key={type} className={`pad ${type}`} onClick={() => add(type, s)}>{LABEL[type]}<b>+{n}</b></button>
            ))}
            <button className="pad yellow" onClick={() => add('yellow-card', s)}>{tr('Yellow card')}</button>
            <button className="pad red" onClick={() => add('red-card', s)}>{tr('Red card')}</button>
          </fieldset>
        ))}
      </div>
      <div className="buttons">
        <button className="btn big" disabled={!last} onClick={() => { q.push('undo', { id: last._id }); setAsking(null); }}>{last ? tr('Undo {name}', { name: LABEL[last.type].toLowerCase() }) : tr('Undo')}</button>
        <button className="btn big" onClick={() => setEnding(!ending)}>{tr('End match')}</button>
      </div>
      {ending && (
        <div className="confirm">
          <p><strong>{tr('End at {a} to {b}?', { a: m.homeScore, b: m.awayScore })}</strong>{draw && winnerChoice && ` ${tr('Choose who goes through.')}`}</p>
          <div className="buttons">
            {draw && winnerChoice ? ['home', 'away'].map((s) => (
              <button key={s} className="btn primary big" onClick={() => q.push('end', { winner: s })}>{m[`${s}TeamName`]}</button>
            )) : <button className="btn primary big" onClick={() => q.push('end')}>{tr('Yes, end match')}</button>}
            <button className="btn big" onClick={() => setEnding(false)}>{tr('Keep playing')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerPick({ e, m, onPick, onSkip }) {
  const [other, setOther] = useState('');
  const squad = m.squads?.[e.team] || [];
  return (
    <div className="pick" role="group" aria-label={tr('Who was it?')}>
      <p><strong>{LABEL[e.type]}, {m[`${e.team}TeamName`]}.</strong> {tr('Who was it?')}</p>
      <div className="chips">
        {squad.map((p, i) => (
          <button key={i} className="chip" onClick={() => onPick(p.name)}>{p.number && <b>{p.number}</b>}{p.name}</button>
        ))}
        <button className="chip skip" onClick={onSkip}>{tr('Skip')}</button>
      </div>
      <form onSubmit={(ev) => { ev.preventDefault(); if (other.trim()) onPick(other.trim()); }}>
        <input aria-label={tr('Other name or number')} placeholder={tr('Other name or number')} value={other} onChange={(ev) => setOther(ev.target.value)} maxLength={80} />
        <button className="btn">{tr('Save')}</button>
      </form>
    </div>
  );
}
