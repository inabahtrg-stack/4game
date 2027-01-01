import React, { useEffect, useState } from 'react';
import { api, session, useAction, useLoad } from './api';
import { Alert, Empty, Field, Loading, MatchRow, STATUS, date, MadeBy } from './ui';
import Tournament from './Tournament';
import Match from './Match';
import Screen from './Screen';
import { lang, setLang, tr } from './i18n';
import Dashboard from './Dashboard';
import Legal, { LegalLinks } from './Legal';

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

export const LangButton = () => (
  <button className="lang" lang={lang === 'ms' ? 'en' : 'ms'} onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')}>
    {lang === 'ms' ? 'English' : 'Bahasa Melayu'}
  </button>
);

// Two parts share one address: the app for fans, teams and referees, and the
// dashboard for organisers and admins at #/dashboard.
export default function App() {
  const path = useHash();
  const user = useSession();
  if (path[0] === 'screen' && path[1]) return <Screen id={path[1]} />;
  return path[0] === 'dashboard'
    ? <Dashboard path={path.slice(1)} user={user} />
    : <PhoneApp path={path} user={user} />;
}

function PhoneApp({ path: [page, id, tab], user }) {
  const staff = ['admin', 'organizer'].includes(user?.role);
  let view;
  if (page === 't' && id) view = <Tournament key={id + user?.id} id={id} tab={tab} />;
  else if (page === 'm' && id) view = <Match key={id + user?.id} id={id} />;
  else if (page === 'privacy' || page === 'terms') view = <Legal key={page} page={page} />;
  else if (page === 'login') view = <Login user={user} />;
  else if (!page) view = <Home key={user?.id} />;
  else if (!user) view = <Login user={user} />;
  else if (page === 'my-matches') view = <MyMatches />;
  else if (page === 'account') view = <Account user={user} />;
  else view = <NotFound />;
  const link = (to, label, icon) => (
    <a href={`#/${to}`} aria-current={(page || '') === to ? 'page' : undefined}><Icon name={icon} />{label}</a>
  );
  return (
    <div className="phone">
      <header className="top">
        <div className="wrap">
          <a className="logo" href="#/" aria-label="4Game"><b>4</b>Game</a>
          <LangButton />
        </div>
      </header>
      <main className="wrap">{view}</main>
      <footer className="wrap"><MadeBy /><LegalLinks /></footer>
      <nav className="bottom" aria-label={tr('Menu')}>
        {link('', tr('Tournaments'), 'cup')}
        {user?.role === 'referee' && link('my-matches', tr('My matches'), 'whistle')}
        {staff && <a href="#/dashboard"><Icon name="board" />{tr('Dashboard')}</a>}
        {user ? link('account', tr('Account'), 'person') : link('login', tr('Sign in'), 'person')}
      </nav>
    </div>
  );
}

const PATHS = {
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 4 5M17 6h3c0 3-1 5-4 5M12 14v4M8 20h8',
  whistle: 'M3 9h11l7-2v4l-6 1a6 6 0 1 1-12 1zM9 14h.01',
  board: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  person: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 20c1-4 4-6 8-6s7 2 8 6'
};
export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export const NotFound = () => <Empty title={tr('Page not found')}><a href="#/">{tr('Go to all tournaments')}</a></Empty>;

// Android and desktop browsers offer to install. On an iPhone the person does it by hand.
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  window.dispatchEvent(new Event('4game-install'));
});

function InstallCard() {
  const [ready, setReady] = useState(!!installEvent);
  const [hidden, setHidden] = useState(() => localStorage.getItem('4game-install') === 'no');
  useEffect(() => {
    const update = () => setReady(true);
    window.addEventListener('4game-install', update);
    return () => window.removeEventListener('4game-install', update);
  }, []);
  const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (installed || hidden || !(ready || iphone)) return null;
  const close = () => { localStorage.setItem('4game-install', 'no'); setHidden(true); };
  return (
    <div className="install">
      <p><strong>{tr('Put 4Game on your home screen')}</strong>
        {iphone ? tr('Tap the Share button, then Add to Home Screen.') : tr('It opens like an app. No app store needed.')}</p>
      <div className="buttons">
        {!iphone && <button className="btn primary" onClick={async () => { installEvent.prompt(); await installEvent.userChoice; close(); }}>{tr('Install')}</button>}
        <button className="btn" onClick={close}>{tr('Not now')}</button>
      </div>
    </div>
  );
}

function Home() {
  const live = useLoad('/matches/live', 15);
  const list = useLoad('/tournaments', 60);
  return (
    <>
      <InstallCard />
      {live.data?.length > 0 && (
        <section>
          <h2>{tr('Playing now')}</h2>
          <div className="list">{live.data.map((m) => <MatchRow key={m._id} m={m} showTournament />)}</div>
        </section>
      )}
      <section>
        <h1 className="pagetitle">{tr('Tournaments')}</h1>
        <Loading state={list}>
          {(all) => (all.length ? (
            <div className="cards">
              {all.map((t) => (
                <a className="card" key={t._id} href={`#/t/${t._id}`}>
                  <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
                  <h3>{t.name}</h3>
                  <p>{date(t.startDate)}</p>
                  <p>{t.venue || tr('Venue to be set')}</p>
                  <p className="quiet">{tr('{n} teams', { n: t.teamCount })}, {t.format}</p>
                </a>
              ))}
            </div>
          ) : (
            <Empty title={tr('No tournaments yet')}>
              {tr('Tournaments appear here when an organiser opens them.')}
            </Empty>
          ))}
        </Loading>
      </section>
    </>
  );
}

export function Login({ user }) {
  const { busy, error, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    run(async () => {
      const s = await api('POST', '/auth/login', form);
      session.write(s);
      if (window.location.hash === '#/login') window.location.hash = s.user.role === 'referee' ? '#/my-matches' : '#/dashboard';
    });
  };
  if (user) return <Empty title={tr('You are signed in as {name}', { name: user.name })}><a href="#/">{tr('Go to all tournaments')}</a></Empty>;
  return (
    <section className="narrow">
      <h1>{tr('Sign in')}</h1>
      <p className="lead">{tr('For organisers and referees. Fans and teams do not need an account.')}</p>
      <form className="panel" onSubmit={submit}>
        <Field label={tr('Email')}><input name="email" type="email" autoComplete="username" required /></Field>
        <Field label={tr('Password')}><input name="password" type="password" autoComplete="current-password" required /></Field>
        <Alert>{error}</Alert>
        <button className="btn primary" disabled={busy}>{busy ? tr('Signing in') : tr('Sign in')}</button>
      </form>
    </section>
  );
}

function MyMatches() {
  const list = useLoad('/matches/mine', 30);
  return (
    <section>
      <h1>{tr('My matches')}</h1>
      <Loading state={list}>
        {(all) => (all.length
          ? <div className="list">{all.map((m) => <MatchRow key={m._id} m={m} showTournament />)}</div>
          : <Empty title={tr('No matches yet')}>{tr('An organiser gives you matches. They appear here.')}</Empty>)}
      </Loading>
    </section>
  );
}

export const ROLE = { admin: tr('Admin'), organizer: tr('Organiser'), referee: tr('Referee') };

export function Account({ user }) {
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
        <button className="btn" onClick={() => { session.write(null); window.location.hash = '#/'; }}>{tr('Sign out')}</button>
      </div>
      <p className="lead">{user.email}, {(ROLE[user.role] || user.role).toLowerCase()}</p>
      <form className="panel" onSubmit={submit}>
        <h3>{tr('Change password')}</h3>
        <Field label={tr('Current password')}><input name="current" type="password" autoComplete="current-password" required /></Field>
        <Field label={tr('New password')} hint={tr('At least 8 characters.')}>
          <input name="password" type="password" minLength={8} autoComplete="new-password" required />
        </Field>
        <Alert>{error}</Alert>
        {done && <p className="good" role="status">{tr('Your password is changed.')}</p>}
        <button className="btn primary" disabled={busy}>{tr('Change password')}</button>
      </form>
      <div className="panel">
        <h3>{tr('Your data')}</h3>
        <p>{tr('We keep your name, email, role and a scrambled password. To correct or delete your account, ask an admin of this site. Deleting it removes all of these.')}</p>
        <LegalLinks />
      </div>
    </section>
  );
}
