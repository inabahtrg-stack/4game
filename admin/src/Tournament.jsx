import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { Alert, Empty, Field, Loading, MatchRow, STATUS, TYPES, date } from './ui';
import { ManageFixtures, ManageTeams, Settings } from './Manage';

export default function Tournament({ id, tab }) {
  const state = useLoad(`/tournaments/${id}`, 30);
  return <Loading state={state}>{(t) => <Page t={t} tab={tab} reload={state.reload} />}</Loading>;
}

function Page({ t, tab, reload }) {
  const started = ['active', 'completed'].includes(t.status);
  const tabs = [
    ...(started ? [['matches', 'Matches']] : []),
    ...(started && t.bracketType !== 'knockout' ? [['standings', 'Standings']] : []),
    ...(started && t.bracketType !== 'league' ? [['bracket', 'Bracket']] : []),
    ['teams', 'Teams'],
    ...(t.status === 'registration' ? [['register', 'Register a team']] : []),
    ...(t.canManage ? [['fixtures', 'Fixtures'], ['settings', 'Settings']] : [])
  ];
  const current = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
  const views = {
    matches: () => <Matches t={t} />,
    standings: () => <Standings t={t} />,
    bracket: () => <Bracket t={t} />,
    teams: () => (t.canManage ? <ManageTeams t={t} reload={reload} /> : <Teams t={t} />),
    register: () => <Register t={t} />,
    fixtures: () => <ManageFixtures t={t} reload={reload} />,
    settings: () => <Settings t={t} reload={reload} />
  };
  return (
    <>
      <div className="hero">
        <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
        <h1>{t.name}</h1>
        <p>{date(t.startDate)}{t.venue && `, ${t.venue}`}</p>
        <p className="quiet">{t.teamCount} teams, {t.format}, {TYPES[t.bracketType].toLowerCase()}</p>
        {t.description && <p className="about">{t.description}</p>}
      </div>
      <nav className="tabs" aria-label="Tournament pages">
        {tabs.map(([k, label]) => (
          <a key={k} href={`#/t/${t._id}/${k}`} aria-current={k === current ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      {views[current]()}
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
            <Field label="Show">
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">All teams</option>
                {teams.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
            </Field>
            {live.length > 0 && <><h2>Playing now</h2><div className="list">{live.map((m) => <MatchRow key={m._id} m={m} />)}</div></>}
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
                <h3>{table.pool ? `Pool ${table.pool}` : 'Table'}</h3>
                <table>
                  <thead>
                    <tr><th scope="col">Team</th>
                      {[['P', 'Played'], ['W', 'Won'], ['D', 'Drawn'], ['L', 'Lost'], ['+/-', 'Points difference'], ['T', 'Tries'], ['Pts', 'Table points']]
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
          <p className="quiet note">
            {t.format === '15-a-side'
              ? 'Win 4, draw 2, loss 0. One bonus point for 4 or more tries, and one for losing by 7 or less.'
              : 'Win 3, draw 2, loss 1.'}
            {' '}Equal teams are ranked by points difference, then tries, then points scored.
            {t.bracketType === 'pools' && ' Green places go through to the knockout.'}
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
              <p className="champion"><span>Champion</span>{final[`${final.winner}TeamName`]}</p>
            )}
            <div className="bracket" tabIndex={0} role="group" aria-label="Knockout bracket">
              {rounds.map((r) => {
                const list = knockout.filter((m) => m.round === r).sort((a, b) => number(a) - number(b));
                return (
                  <div className="round" key={r}>
                    <h3>{list.find((m) => m.code !== '3RD').roundName}</h3>
                    <div className="ties">
                      {list.map((m) => (
                        <div className="tie" key={m._id}>
                          {m.code === '3RD' && <h4>Third place</h4>}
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
                <details><summary>{x.squad.length} players</summary>
                  <ul>{x.squad.map((p, i) => <li key={i}>{p.number ? `${p.number}. ` : ''}{p.name}</li>)}</ul>
                </details>
              )}
            </div>
          ))}
        </div>
      ) : <Empty title="No teams yet">Teams appear here when the organiser approves them.</Empty>)}
    </Loading>
  );
}

// One player per line, with an optional shirt number: "10 Ali" or "Ali".
export const parseSquad = (value) => value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const m = line.match(/^(\d{1,3})[.)\s-]+(.+)$/);
  return m ? { number: Number(m[1]), name: m[2] } : { name: line };
});

function Register({ t }) {
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    run(async () => {
      const team = await api('POST', `/tournaments/${t._id}/teams`, { ...body, squad: parseSquad(body.squad) });
      setSent(team.name);
    });
  };
  if (sent) {
    return (
      <Empty title={`${sent} is registered`}>
        The organiser will check it. Your team appears in the team list when it is approved.
      </Empty>
    );
  }
  return (
    <form className="panel narrow" onSubmit={submit}>
      <Field label="Team name"><input name="name" required maxLength={80} /></Field>
      <Field label="State or city"><input name="state" maxLength={80} /></Field>
      <Field label="Contact person"><input name="contactPerson" autoComplete="name" required maxLength={120} /></Field>
      <Field label="Phone" hint="Only the organiser can see your contact details."><input name="phone" type="tel" autoComplete="tel" required maxLength={40} /></Field>
      <Field label="Email (optional)"><input name="email" type="email" autoComplete="email" maxLength={200} /></Field>
      <Field label="Players (optional)" hint="One player on each line, for example: 10 Ali. The list is public.">
        <textarea name="squad" rows={6} />
      </Field>
      <Alert>{error}</Alert>
      <button className="btn primary" disabled={busy}>{busy ? 'Sending' : 'Register team'}</button>
    </form>
  );
}
