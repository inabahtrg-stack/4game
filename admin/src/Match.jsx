import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { Alert, Field, Loading, date, time } from './ui';

const LABEL = {
  try: 'Try', conversion: 'Conversion', penalty: 'Penalty', 'drop-goal': 'Drop goal',
  'penalty-try': 'Penalty try', 'yellow-card': 'Yellow card', 'red-card': 'Red card'
};
const POINTS = [['try', 5], ['conversion', 2], ['penalty', 3], ['drop-goal', 3], ['penalty-try', 7]];

export default function Match({ id }) {
  const state = useLoad(`/matches/${id}`, 10);
  return <Loading state={state}>{(m) => <Page m={m} setMatch={state.setData} reload={state.reload} />}</Loading>;
}

function Page({ m, setMatch, reload }) {
  const played = m.status !== 'scheduled';
  return (
    <>
      <a className="back" href={`#/t/${m.tournamentId}`}>{m.tournamentName}</a>
      <div className="board">
        <p className="info">
          {m.status === 'live' && <b className="live">Live</b>}
          {m.status === 'completed' && <b>Full time</b>}
          <span>{m.roundName}</span><span>{date(m.startTime)}, {time(m.startTime)}</span><span>{m.pitch}</span>
        </p>
        {['home', 'away'].map((s) => (
          <div key={s} className={`team ${m.winner === s ? 'won' : ''}`}>
            <h1>{m[`${s}TeamName`]}</h1>
            <output aria-label={`${m[`${s}TeamName`]} score`}>{played ? m[`${s}Score`] : '-'}</output>
          </div>
        ))}
        {m.status === 'completed' && m.stage === 'knockout' && m.homeScore === m.awayScore && (
          <p className="info">{m[`${m.winner}TeamName`]} went through after a draw.</p>
        )}
        {m.refereeName && <p className="info">Referee: {m.refereeName}</p>}
      </div>
      {m.canScore && <Controls m={m} setMatch={setMatch} reload={reload} />}
      {m.events.length > 0 && (
        <section>
          <h2>What happened</h2>
          <ol className="events">
            {[...m.events].reverse().map((e) => (
              <li key={e._id} className={e.type}>
                <span className="min">{e.minute}'</span>
                <strong>{LABEL[e.type] || e.type}</strong>
                <span>{m[`${e.team}TeamName`]}{e.player && `, ${e.player}`}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function Controls({ m, setMatch, reload }) {
  const { busy, error, run } = useAction();
  const [player, setPlayer] = useState('');
  const [ending, setEnding] = useState(false);
  const [paper, setPaper] = useState(false);
  const send = (action, body = {}) => run(async () => {
    try {
      setMatch({ ...m, ...(await api('POST', `/matches/${m._id}/${action}`, body)) });
    } catch (e) { reload(); throw e; }
  });
  const ready = m.homeTeamId && m.awayTeamId;
  const winnerChoice = m.stage === 'knockout';

  if (m.status === 'completed') {
    return m.canManage ? (
      <div className="panel">
        <h3>Wrong result?</h3>
        <p>Open the match again to correct it. This works until the next match starts.</p>
        <Alert>{error}</Alert>
        <button className="btn" disabled={busy} onClick={() => send('reopen')}>Open again</button>
      </div>
    ) : null;
  }

  if (m.status === 'scheduled') {
    return (
      <div className="panel">
        {!ready && <p>The teams are not known yet. They appear when the earlier matches are finished.</p>}
        <Alert>{error}</Alert>
        {ready && !paper && (
          <div className="buttons">
            <button className="btn primary big" disabled={busy} onClick={() => send('start')}>Start match</button>
            <button className="btn big" onClick={() => setPaper(true)}>Enter a final score</button>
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
                  <Field label={`${m[`${s}TeamName`]} points`}><input name={`${s}Score`} type="number" min={0} max={300} required /></Field>
                  <Field label={`${m[`${s}TeamName`]} tries`}><input name={`${s}Tries`} type="number" min={0} max={60} defaultValue={0} required /></Field>
                </React.Fragment>
              ))}
            </div>
            {winnerChoice && (
              <Field label="If it is a draw, who goes through?">
                <select name="winner" defaultValue="">
                  <option value="">Choose only for a draw</option><option value="home">{m.homeTeamName}</option><option value="away">{m.awayTeamName}</option>
                </select>
              </Field>
            )}
            <div className="buttons">
              <button className="btn primary" disabled={busy}>Save result</button>
              <button type="button" className="btn" onClick={() => setPaper(false)}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    );
  }

  const add = async (type, team) => { if (await send('events', { type, team, player })) setPlayer(''); };
  const last = m.events[m.events.length - 1];
  const draw = m.homeScore === m.awayScore;
  return (
    <div className="panel scoring">
      <Field label="Player (optional)"><input value={player} onChange={(e) => setPlayer(e.target.value)} maxLength={80} placeholder="Name or number, before you tap" /></Field>
      <div className="pads">
        {['home', 'away'].map((s) => (
          <fieldset key={s} disabled={busy}>
            <legend>{m[`${s}TeamName`]}</legend>
            {POINTS.map(([type, n]) => (
              <button key={type} className={`pad ${type}`} onClick={() => add(type, s)}>{LABEL[type]}<b>+{n}</b></button>
            ))}
            <button className="pad yellow" onClick={() => add('yellow-card', s)}>Yellow card</button>
            <button className="pad red" onClick={() => add('red-card', s)}>Red card</button>
          </fieldset>
        ))}
      </div>
      <Alert>{error}</Alert>
      <div className="buttons">
        <button className="btn big" disabled={busy || !last} onClick={() => send('undo')}>{last ? `Undo ${LABEL[last.type].toLowerCase()}` : 'Undo'}</button>
        <button className="btn big" disabled={busy} onClick={() => setEnding(!ending)}>End match</button>
      </div>
      {ending && (
        <div className="confirm">
          <p><strong>End at {m.homeScore} to {m.awayScore}?</strong>{draw && winnerChoice && ' Choose who goes through.'}</p>
          <div className="buttons">
            {draw && winnerChoice ? ['home', 'away'].map((s) => (
              <button key={s} className="btn primary big" disabled={busy} onClick={() => send('end', { winner: s })}>{m[`${s}TeamName`]}</button>
            )) : <button className="btn primary big" disabled={busy} onClick={() => send('end')}>Yes, end match</button>}
            <button className="btn big" onClick={() => setEnding(false)}>Keep playing</button>
          </div>
        </div>
      )}
    </div>
  );
}
