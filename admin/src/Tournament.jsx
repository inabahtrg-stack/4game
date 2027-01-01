import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { tr, trName } from './i18n';
import { parseSquad } from './squad';
import { Alert, Empty, Field, Loading, MatchRow, STATUS, TYPES, date } from './ui';
import { SponsorStrip } from './Sponsors';
import { shareTable, ShareLink } from './share';

export default function Tournament({ id, tab }) {
  const state = useLoad(`/tournaments/${id}`, 30);
  return <Loading state={state}>{(t) => <Page t={t} tab={tab} />}</Loading>;
}

function Page({ t, tab }) {
  const started = ['active', 'completed'].includes(t.status);
  const tabs = [
    ...(started ? [['matches', tr('Matches')]] : []),
    ...(started && t.bracketType !== 'knockout' ? [['standings', tr('Standings')]] : []),
    ...(started && t.bracketType !== 'league' ? [['bracket', tr('Bracket')]] : []),
    ...(started ? [['players', tr('Players')]] : []),
    ['teams', tr('Teams')],
    ...(t.status === 'registration' ? [['register', tr('Register a team')]] : [])
  ];
  const current = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
  const views = {
    matches: () => <Matches t={t} />,
    standings: () => <Standings t={t} />,
    bracket: () => <Bracket t={t} />,
    players: () => <Players t={t} />,
    teams: () => <Teams t={t} />,
    register: () => <Register t={t} />
  };
  return (
    <>
      <div className="hero">
        <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
        <h1>{t.name}</h1>
        <p>{date(t.startDate)}{t.venue && `, ${t.venue}`}</p>
        <p className="quiet">{tr('{n} teams', { n: t.teamCount })}, {t.format}, {TYPES[t.bracketType].toLowerCase()}</p>
        {t.description && <p className="about">{t.description}</p>}
      </div>
      <nav className="tabs" aria-label={tr('Tournament pages')}>
        {tabs.map(([k, label]) => (
          <a key={k} href={`#/t/${t._id}/${k}`} aria-current={k === current ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      {views[current]()}
      <div className="buttons foot">
        <ShareLink text={`${t.name}\n${date(t.startDate)}${t.venue ? `, ${t.venue}` : ''}`} path={`/t/${t._id}`}>{tr('Share on WhatsApp')}</ShareLink>
        {t.canManage && <a className="btn" href={`#/dashboard/t/${t._id}`}>{tr('Manage')}</a>}
      </div>
      <SponsorStrip id={t._id} />
    </>
  );
}

function Matches({ t }) {
  const state = useLoad(`/tournaments/${t._id}/matches`, 15);
  const [team, setTeam] = useState('');
  return (
    <Loading state={state}>
      {(all) => {
        const teams = [...new Map(all.flatMap((m) => [[m.homeTeamId, m.homeTeamName], [m.awayTeamId, m.awayTeamName]])
          .filter(([k]) => k)).entries()].sort((a, b) => a[1].localeCompare(b[1]));
        const shown = all.filter((m) => !team || m.homeTeamId === team || m.awayTeamId === team);
        const days = [...new Set(shown.map((m) => date(m.startTime)))];
        const live = shown.filter((m) => m.status === 'live');
        return (
          <>
            <Field label={tr('Show')}>
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">{tr('All teams')}</option>
                {teams.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
            </Field>
            {live.length > 0 && <><h2>{tr('Playing now')}</h2><div className="list">{live.map((m) => <MatchRow key={m._id} m={m} />)}</div></>}
            {days.map((d) => (
              <React.Fragment key={d}>
                <h2>{d}</h2>
                <div className="list">
                  {shown.filter((m) => date(m.startTime) === d).map((m) => <MatchRow key={m._id} m={m} />)}
                </div>
              </React.Fragment>
            ))}
          </>
        );
      }}
    </Loading>
  );
}

function Standings({ t }) {
  const state = useLoad(`/tournaments/${t._id}/standings`, 15);
  return (
    <Loading state={state}>
      {(tables) => (
        <>
          <div className="tables">
            {tables.map((table) => (
              <div className="panel scroll" key={table.pool || 'all'}>
                <h3>{table.pool ? trName(`Pool ${table.pool}`) : tr('Table')}</h3>
                <table>
                  <thead>
                    <tr><th scope="col">{tr('Team')}</th>
                      {[['P', tr('Played')], ['W', tr('Won')], ['D', tr('Drawn')], ['L', tr('Lost')], ['+/-', tr('Points difference')], ['T', tr('Tries')], [tr('Pts'), tr('Table points')]]
                        .map(([k, title]) => <th scope="col" key={k}><abbr title={title}>{k}</abbr></th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((r) => (
                      <tr key={r.teamId} className={table.pool && r.position <= t.qualifiersPerPool ? 'through' : ''}>
                        <th scope="row"><i>{r.position}</i>{r.teamName}</th>
                        <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                        <td>{r.diff > 0 ? `+${r.diff}` : r.diff}</td><td>{r.tries}</td><td><b>{r.points}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <ShareLink text={shareTable(t, tables)} path={`/t/${t._id}/standings`}>{tr('Share the table on WhatsApp')}</ShareLink>
          <p className="quiet note">
            {t.format === '15-a-side'
              ? tr('Win 4, draw 2, loss 0. One bonus point for 4 or more tries, and one for losing by 7 or less.')
              : tr('Win 3, draw 2, loss 1.')}
            {' '}{tr('Equal teams are ranked by points difference, then tries, then points scored.')}
            {t.bracketType === 'pools' && ` ${tr('Green places go through to the knockout.')}`}
          </p>
        </>
      )}
    </Loading>
  );
}

function Bracket({ t }) {
  const state = useLoad(`/tournaments/${t._id}/matches`, 15);
  return (
    <Loading state={state}>
      {(all) => {
        const knockout = all.filter((m) => m.stage === 'knockout');
        const rounds = [...new Set(knockout.map((m) => m.round))].sort((a, b) => a - b);
        const final = knockout.find((m) => m.code === 'F');
        const number = (m) => (m.code === '3RD' ? 99 : Number(m.code.replace(/^.*?(\d+)$/, '$1')) || 0);
        return (
          <>
            {final?.status === 'completed' && (
              <p className="champion"><span>{tr('Champion')}</span>{final[`${final.winner}TeamName`]}</p>
            )}
            <div className="bracket" tabIndex={0} role="group" aria-label={tr('Knockout bracket')}>
              {rounds.map((r) => {
                const list = knockout.filter((m) => m.round === r).sort((a, b) => number(a) - number(b));
                return (
                  <div className="round" key={r}>
                    <h3>{trName(list.find((m) => m.code !== '3RD').roundName)}</h3>
                    <div className="ties">
                      {list.map((m) => (
                        <div className="tie" key={m._id}>
                          {m.code === '3RD' && <h4>{tr('Third place')}</h4>}
                          <MatchRow m={m} />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        );
      }}
    </Loading>
  );
}

const TOP = [
  ['tries', tr('Most tries')], ['points', tr('Most points')]
];

function Players({ t }) {
  const state = useLoad(`/tournaments/${t._id}/stats`, 30);
  const board = (all, key, title) => {
    const rows = all.filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 10);
    return rows.length > 0 && (
      <div className="panel" key={key}>
        <h3>{title}</h3>
        <ol className="top10">
          {rows.map((p) => (
            <li key={p.teamName + p.player}><span><strong>{p.player}</strong><small>{p.teamName}</small></span><b>{p[key]}</b></li>
          ))}
        </ol>
      </div>
    );
  };
  return (
    <Loading state={state}>
      {(all) => {
        const cards = all.filter((p) => p.yellow || p.red).sort((a, b) => b.red - a.red || b.yellow - a.yellow);
        if (!all.length) return <Empty title={tr('No player results yet')}>{tr('They appear when the referee picks the player after a try or a card.')}</Empty>;
        return (
          <div className="tables">
            {TOP.map(([key, title]) => board(all, key, title))}
            {cards.length > 0 && (
              <div className="panel">
                <h3>{tr('Cards')}</h3>
                <ul className="top10">
                  {cards.map((p) => (
                    <li key={p.teamName + p.player}>
                      <span><strong>{p.player}</strong><small>{p.teamName}</small></span>
                      <span className="cardcount">
                        {p.yellow > 0 && <i className="y" aria-label={tr('Yellow card')}>{p.yellow}</i>}
                        {p.red > 0 && <i className="r" aria-label={tr('Red card')}>{p.red}</i>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      }}
    </Loading>
  );
}

function Teams({ t }) {
  const state = useLoad(`/tournaments/${t._id}/teams`, 60);
  return (
    <Loading state={state}>
      {(teams) => (teams.length ? (
        <div className="cards">
          {teams.map((x) => (
            <div className="card" key={x._id}>
              <h3>{x.name}</h3>
              <p className="quiet">{x.state}</p>
              {x.squad.length > 0 && (
                <details><summary>{tr('{n} players', { n: x.squad.length })}</summary>
                  <ul>{x.squad.map((p, i) => <li key={i}>{p.number ? `${p.number}. ` : ''}{p.name}</li>)}</ul>
                </details>
              )}
            </div>
          ))}
        </div>
      ) : <Empty title={tr('No teams yet')}>{tr('Teams appear here when the organiser approves them.')}</Empty>)}
    </Loading>
  );
}

// One player per line, with an optional shirt number: "10 Ali" or "Ali".
function Register({ t }) {
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState('');
  const [squad, setSquad] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    run(async () => {
      const team = await api('POST', `/tournaments/${t._id}/teams`, {
        ...body, squad: parseSquad(squad), consent: body.consent === 'on', playersConsent: body.playersConsent === 'on'
      });
      setSent(team.name);
    });
  };
  if (sent) {
    return (
      <Empty title={tr('{name} is registered', { name: sent })}>
        {tr('The organiser will check it. Your team appears in the team list when it is approved.')}
      </Empty>
    );
  }
  return (
    <form className="panel narrow" onSubmit={submit}>
      <Field label={tr('Team name')}><input name="name" required maxLength={80} /></Field>
      <Field label={tr('State or city')}><input name="state" maxLength={80} /></Field>
      <Field label={tr('Contact person')}><input name="contactPerson" autoComplete="name" required maxLength={120} /></Field>
      <Field label={tr('Phone')} hint={tr('Only the organiser can see your contact details.')}><input name="phone" type="tel" autoComplete="tel" required maxLength={40} /></Field>
      <Field label={tr('Email (optional)')}><input name="email" type="email" autoComplete="email" maxLength={200} /></Field>
      <Field label={tr('Players (optional)')} hint={tr('One player on each line, for example: 10 Ali. Everyone can see this list. For junior teams, write only a first name or a shirt number.')}>
        <textarea rows={6} value={squad} onChange={(e) => setSquad(e.target.value)} />
      </Field>
      {squad.trim() && (
        <label className="tick">
          <input type="checkbox" name="playersConsent" required />
          <span>{tr('The players agree that their names are shown to everyone. For players under 18, a parent or guardian agrees.')}</span>
        </label>
      )}
      <label className="tick">
        <input type="checkbox" name="consent" required />
        <span>{tr('I agree that my details are used to run this tournament, as explained in the privacy notice.')}</span>
      </label>
      <p className="quiet"><a href="#/privacy" target="_blank" rel="noreferrer">{tr('Privacy notice')}</a> · <a href="#/terms" target="_blank" rel="noreferrer">{tr('Terms of use')}</a></p>
      <Alert>{error}</Alert>
      <button className="btn primary" disabled={busy}>{busy ? tr('Sending') : tr('Register team')}</button>
    </form>
  );
}
