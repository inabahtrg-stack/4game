import React, { useEffect, useState } from 'react';
import { api, session, useAction, useLoad } from './api';
import { Alert, Empty, Field, Loading, MatchRow, STATUS, date } from './ui';
import Tournament from './Tournament';
import Match from './Match';
import { TournamentForm } from './Manage';

const useHash = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => { setHash(window.location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return hash.replace(/^#\/?/, '').split('/');
};

const useSession = () => {
  const [value, setValue] = useState(session.read);
  useEffect(() => {
    const update = () => setValue(session.read());
    window.addEventListener('4game-session', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('4game-session', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return value?.user;
};

export default function App() {
  const [page, id, tab] = useHash();
  const user = useSession();
  const staff = ['admin', 'organizer'].includes(user?.role);
  const link = (to, label) => (
    <a href={`#/${to}`} aria-current={(page || '') === to ? 'page' : undefined}>{label}</a>
  );

  let view;
  if (page === 't' && id) view = <Tournament key={id + user?.id} id={id} tab={tab} />;
  else if (page === 'm' && id) view = <Match key={id + user?.id} id={id} />;
  else if (page === 'login') view = <Login user={user} />;
  else if (!page) view = <Home key={user?.id} staff={staff} />;
  else if (!user) view = <Login user={user} />;
  else if (page === 'new' && staff) view = <NewTournament />;
  else if (page === 'my-matches') view = <MyMatches />;
  else if (page === 'people' && user.role === 'admin') view = <People me={user} />;
  else if (page === 'account') view = <Account user={user} />;
  else view = <Empty title="Page not found"><a href="#/">Go to all tournaments</a></Empty>;

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="logo" href="#/" aria-label="4Game home"><b>4</b>Game</a>
          <nav>
            {link('', 'Tournaments')}
            {user?.role === 'referee' && link('my-matches', 'My matches')}
            {user?.role === 'admin' && link('people', 'People')}
            {user ? link('account', 'Account') : link('login', 'Sign in')}
          </nav>
        </div>
      </header>
      <main className="wrap">{view}</main>
    </>
  );
}

function Home({ staff }) {
  const live = useLoad('/matches/live', 15);
  const list = useLoad('/tournaments', 60);
  return (
    <>
      {live.data?.length > 0 && (
        <section>
          <h2>Playing now</h2>
          <div className="list">{live.data.map((m) => <MatchRow key={m._id} m={m} showTournament />)}</div>
        </section>
      )}
      <section>
        <div className="bar">
          <h1>Tournaments</h1>
          {staff && <a className="btn primary" href="#/new">New tournament</a>}
        </div>
        <Loading state={list}>
          {(all) => (all.length ? (
            <div className="cards">
              {all.map((t) => (
                <a className="card" key={t._id} href={`#/t/${t._id}`}>
                  <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
                  <h3>{t.name}</h3>
                  <p>{date(t.startDate)}</p>
                  <p>{t.venue || 'Venue to be set'}</p>
                  <p className="quiet">{t.teamCount} {t.teamCount === 1 ? 'team' : 'teams'}, {t.format}</p>
                </a>
              ))}
            </div>
          ) : (
            <Empty title="No tournaments yet">
              {staff ? 'Create the first one with the button above.' : 'Tournaments appear here when an organiser opens them.'}
            </Empty>
          ))}
        </Loading>
      </section>
    </>
  );
}

function NewTournament() {
  const { busy, error, run } = useAction();
  return (
    <section className="narrow">
      <h1>New tournament</h1>
      <p className="lead">It stays private until you open registration or make the fixtures.</p>
      <TournamentForm
        busy={busy} error={error} label="Create tournament"
        onSave={(body) => run(async () => {
          const t = await api('POST', '/tournaments', body);
          window.location.hash = `#/t/${t._id}/teams`;
        })}
      />
    </section>
  );
}

function Login({ user }) {
  const { busy, error, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    run(async () => {
      const s = await api('POST', '/auth/login', form);
      session.write(s);
      if (window.location.hash === '#/login') window.location.hash = s.user.role === 'referee' ? '#/my-matches' : '#/';
    });
  };
  if (user) return <Empty title={`You are signed in as ${user.name}`}><a href="#/">Go to all tournaments</a></Empty>;
  return (
    <section className="narrow">
      <h1>Sign in</h1>
      <p className="lead">For organisers and referees. Fans and teams do not need an account.</p>
      <form className="panel" onSubmit={submit}>
        <Field label="Email"><input name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
        <Alert>{error}</Alert>
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
      </form>
    </section>
  );
}

function MyMatches() {
  const list = useLoad('/matches/mine', 30);
  return (
    <section>
      <h1>My matches</h1>
      <Loading state={list}>
        {(all) => (all.length
          ? <div className="list">{all.map((m) => <MatchRow key={m._id} m={m} showTournament />)}</div>
          : <Empty title="No matches yet">An organiser gives you matches. They appear here.</Empty>)}
      </Loading>
    </section>
  );
}

const ROLE = { admin: 'Admin', organizer: 'Organiser', referee: 'Referee' };

function People({ me }) {
  const list = useLoad('/users');
  const { busy, error, run } = useAction();
  const [done, setDone] = useState('');
  const add = (e) => {
    e.preventDefault();
    const form = e.target;
    const body = Object.fromEntries(new FormData(form));
    setDone('');
    run(async () => {
      await api('POST', '/users', body);
      form.reset();
      setDone(`${body.name} can sign in now. Send them the email and password you typed.`);
      await list.reload();
    });
  };
  const remove = (u) => {
    if (window.confirm(`Remove ${u.name}? They will not be able to sign in.`)) {
      run(async () => { await api('DELETE', `/users/${u.id}`); await list.reload(); });
    }
  };
  return (
    <section>
      <h1>People</h1>
      <div className="split">
        <form className="panel" onSubmit={add}>
          <h3>Add a person</h3>
          <Field label="Name"><input name="name" required maxLength={80} /></Field>
          <Field label="Email"><input name="email" type="email" autoComplete="off" required /></Field>
          <Field label="Role">
            <select name="role" defaultValue="referee">
              <option value="referee">Referee: scores the matches given to them</option>
              <option value="organizer">Organiser: runs their own tournaments</option>
              <option value="admin">Admin: can do everything</option>
            </select>
          </Field>
          <Field label="First password" hint="At least 8 characters. They can change it later.">
            <input name="password" type="text" minLength={8} autoComplete="off" required />
          </Field>
          <Alert>{error}</Alert>
          {done && <p className="good" role="status">{done}</p>}
          <button className="btn primary" disabled={busy}>Add person</button>
        </form>
        <Loading state={list}>
          {(all) => (
            <ul className="rows">
              {all.map((u) => (
                <li key={u.id}>
                  <div><strong>{u.name}</strong><small>{u.email}</small></div>
                  <span className="tag">{ROLE[u.role] || u.role}</span>
                  {u.id !== me.id && <button className="btn small" onClick={() => remove(u)} disabled={busy}>Remove</button>}
                </li>
              ))}
            </ul>
          )}
        </Loading>
      </div>
    </section>
  );
}

function Account({ user }) {
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    const form = e.target;
    setDone(false);
    run(async () => {
      session.write(await api('PUT', '/auth/password', Object.fromEntries(new FormData(form))));
      form.reset();
      setDone(true);
    });
  };
  return (
    <section className="narrow">
      <div className="bar">
        <h1>{user.name}</h1>
        <button className="btn" onClick={() => { session.write(null); window.location.hash = '#/'; }}>Sign out</button>
      </div>
      <p className="lead">{user.email}, {(ROLE[user.role] || user.role).toLowerCase()}</p>
      <form className="panel" onSubmit={submit}>
        <h3>Change password</h3>
        <Field label="Current password"><input name="current" type="password" autoComplete="current-password" required /></Field>
        <Field label="New password" hint="At least 8 characters.">
          <input name="password" type="password" minLength={8} autoComplete="new-password" required />
        </Field>
        <Alert>{error}</Alert>
        {done && <p className="good" role="status">Your password is changed.</p>}
        <button className="btn primary" disabled={busy}>Change password</button>
      </form>
    </section>
  );
}
