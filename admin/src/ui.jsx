import React, { useEffect, useState } from 'react';

const fmt = (options) => new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', ...options });
const DATE = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const TIME = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const date = (v) => (v ? DATE.format(new Date(v)) : 'Date to be set');
export const time = (v) => (v ? TIME.format(new Date(v)) : '--:--');
export const isoLocal = (v) => (v ? new Date(new Date(v).getTime() + 8 * 3600000).toISOString().slice(0, 16) : '');

export const STATUS = { draft: 'Draft', registration: 'Registration open', active: 'In progress', completed: 'Finished' };
export const TYPES = { pools: 'Pools, then knockout', league: 'League', knockout: 'Knockout' };

export const Alert = ({ children }) => (children ? <p className="alert" role="alert">{children}</p> : null);
export const Empty = ({ title, children }) => (
  <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>
);

// The free server sleeps when nobody uses it, so a first visit can take a minute.
export function Loading({ state, children }) {
  const [slow, setSlow] = useState(false);
  const waiting = !state.data && !state.error;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [waiting]);
  if (state.data) return children(state.data);
  if (state.error) {
    return (
      <div className="empty">
        <strong>This page could not load</strong>
        <p>{state.error}</p>
        <button className="btn" onClick={state.reload}>Try again</button>
      </div>
    );
  }
  return <p className="loading" role="status">{slow ? 'Waking the server up. This can take up to a minute.' : 'Loading'}</p>;
}

export const Field = ({ label, hint, children }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);

export function MatchRow({ m, showTournament }) {
  const played = m.status !== 'scheduled';
  const side = (s) => (
    <span className={`side ${m.status === 'completed' && m.winner === s ? 'won' : ''} ${m[`${s}TeamId`] ? '' : 'tbd'}`}>
      <span className="name">{m[`${s}TeamName`]}</span>
      {played && <span className="num">{m[`${s}Score`]}</span>}
    </span>
  );
  return (
    <a className={`match ${m.status}`} href={`#/m/${m._id}`}>
      <span className="when">
        {m.status === 'live' ? <b className="live">Live</b> : <b>{time(m.startTime)}</b>}
        <span>{m.pitch}</span>
      </span>
      <span className="sides">{side('home')}{side('away')}</span>
      <span className="what">{showTournament ? m.tournamentName : m.roundName}<small>{m.code}</small></span>
    </a>
  );
}
