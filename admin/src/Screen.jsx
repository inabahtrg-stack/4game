import React, { useEffect, useState } from 'react';
import { useLoad } from './api';
import { tr, trName } from './i18n';
import { Loading, MadeBy, time } from './ui';

const SECONDS = 12;
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// A page for a TV or projector at the field. It changes by itself.
export default function Screen({ id }) {
  const t = useLoad(`/tournaments/${id}`, 60);
  const matches = useLoad(`/tournaments/${id}/matches`, 10);
  const tables = useLoad(`/tournaments/${id}/standings`, 20);
  const sponsors = useLoad(`/tournaments/${id}/sponsors`, 600);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => s + 1), SECONDS * 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    // Asks the computer not to switch the screen off, where the browser can do that.
    let lock;
    const ask = () => navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { document.removeEventListener('visibilitychange', ask); lock?.release(); };
  }, []);

  if (!t.data || !matches.data) return <div className="screen"><Loading state={t.error ? t : { ...matches }}>{() => null}</Loading></div>;

  const all = matches.data;
  const live = all.filter((m) => m.status === 'live');
  const next = all.filter((m) => m.status === 'scheduled').slice(0, 6);
  const done = all.filter((m) => m.status === 'completed').slice(-6).reverse();
  const final = all.find((m) => m.code === 'F' && m.status === 'completed');
  const logos = (sponsors.data || []).filter((s) => s.logo || s.name);

  const Row = ({ m }) => (
    <li>
      <span className="at">{m.status === 'live' ? <b className="live">{tr('Live')}</b> : time(m.startTime)}<small>{m.pitch}</small></span>
      <span className="a">{trName(m.homeTeamName)}</span>
      <b className="score">{m.status === 'scheduled' ? 'v' : `${m.homeScore} - ${m.awayScore}`}</b>
      <span>{trName(m.awayTeamName)}</span>
    </li>
  );
  const list = (title, rows) => rows.length > 0 && [title, <ul className="games">{rows.map((m) => <Row key={m._id} m={m} />)}</ul>];
  const slides = [
    final && [tr('Champion'), <p className="winner">{final[`${final.winner}TeamName`]}</p>],
    ...chunk(live, 6).map((rows) => list(tr('Playing now'), rows)),
    list(tr('Next matches'), next),
    ...chunk(tables.data || [], 2).map((pair) => [tr('Standings'), (
      <div className="boards">
        {pair.map((table) => (
          <table key={table.pool || 'all'}>
            <caption>{table.pool ? trName(`Pool ${table.pool}`) : ''}</caption>
            <tbody>
              {table.rows.slice(0, 8).map((r) => (
                <tr key={r.teamId}><td>{r.position}</td><th scope="row">{r.teamName}</th><td>{r.diff > 0 ? `+${r.diff}` : r.diff}</td><td><b>{r.points}</b></td></tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    )]),
    list(tr('Results'), done)
  ].filter(Boolean);
  const [title, body] = slides[step % slides.length] || [t.data.name, null];

  return (
    <div className="screen">
      <header><div><strong>{t.data.name}</strong><h1>{title}</h1></div><MadeBy /></header>
      <div className="stage" key={step % (slides.length || 1)}>{body}</div>
      <footer>
        {logos.length > 0
          ? <><span>{tr('Sponsors')}</span>{logos.map((s, i) => (s.logo ? <img key={i} src={s.logo} alt={s.name} /> : <strong key={i}>{s.name}</strong>))}</>
          : <span>{window.location.host}</span>}
      </footer>
    </div>
  );
}
