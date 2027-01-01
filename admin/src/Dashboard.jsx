import React, { useState } from 'react';
import { api, useAction, useLoad } from './api';
import { tr } from './i18n';
import { Account, Icon, LangButton, Login, NotFound, ROLE } from './App';
import { Alert, Empty, Field, Loading, MadeBy, STATUS, date } from './ui';
import ManageTournament, { TournamentForm } from './Manage';
import Match from './Match';
import { LegalLinks } from './Legal';

export default function Dashboard({ path: [page, id, tab], user }) {
  if (!user) return <main className="wrap"><Login user={user} /></main>;
  if (!['admin', 'organizer'].includes(user.role)) {
    return (
      <main className="wrap">
        <Empty title={tr('The dashboard is for organisers')}><a href="#/">{tr('Open the app')}</a></Empty>
      </main>
    );
  }
  let view;
  if (!page) view = <Overview />;
  else if (page === 'new') view = <NewTournament />;
  else if (page === 't' && id) view = <ManageTournament key={id} id={id} tab={tab} />;
  else if (page === 'm' && id) view = <Match key={id} id={id} dashboard />;
  else if (page === 'people' && user.role === 'admin') view = <People me={user} />;
  else if (page === 'account') view = <Account user={user} />;
  else view = <NotFound />;
  const link = (to, label, icon) => (
    <a href={`#/dashboard${to && `/${to}`}`} aria-current={(page || '') === to || (!to && ['t', 'm', 'new'].includes(page)) ? 'page' : undefined}>
      <Icon name={icon} />{label}
    </a>
  );
  return (
    <div className="dash">
      <aside className="sidebar">
        <a className="logo" href="#/dashboard" aria-label="4Game"><b>4</b>Game</a>
        <nav aria-label={tr('Menu')}>
          {link('', tr('Tournaments'), 'board')}
          {user.role === 'admin' && link('people', tr('People'), 'whistle')}
          {link('account', tr('Account'), 'person')}
          <a href="#/"><Icon name="cup" />{tr('Open the app')}</a>
        </nav>
        <LangButton />
        <LegalLinks />
        <MadeBy />
      </aside>
      <main>{view}</main>
    </div>
  );
}

function Overview() {
  const list = useLoad('/tournaments', 30);
  return (
    <section>
      <div className="bar">
        <h1>{tr('Tournaments')}</h1>
        <a className="btn primary" href="#/dashboard/new">{tr('New tournament')}</a>
      </div>
      <Loading state={list}>
        {(all) => {
          const mine = all.filter((t) => t.canManage);
          return mine.length ? (
            <ul className="rows">
              {mine.map((t) => (
                <li key={t._id}>
                  <div><strong>{t.name}</strong><small>{date(t.startDate)}{t.venue && `, ${t.venue}`}</small></div>
                  <span>{tr('{n} teams', { n: t.teamCount })}</span>
                  <span className={`tag ${t.status}`}>{STATUS[t.status]}</span>
                  <a className="btn small" href={`#/dashboard/t/${t._id}`}>{tr('Manage')}</a>
                </li>
              ))}
            </ul>
          ) : <Empty title={tr('No tournaments yet')}>{tr('Create the first one with the button above.')}</Empty>;
        }}
      </Loading>
    </section>
  );
}

function NewTournament() {
  const { busy, error, run } = useAction();
  return (
    <section className="narrow">
      <h1>{tr('New tournament')}</h1>
      <p className="lead">{tr('It stays private until you open registration or make the fixtures.')}</p>
      <TournamentForm
        busy={busy} error={error} label={tr('Create tournament')}
        onSave={(body) => run(async () => {
          const t = await api('POST', '/tournaments', body);
          window.location.hash = `#/dashboard/t/${t._id}/teams`;
        })}
      />
    </section>
  );
}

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
      setDone(tr('{name} can sign in now. Send them the email and password you typed.', { name: body.name }));
      await list.reload();
    });
  };
  const remove = (u) => {
    if (window.confirm(tr('Delete the account of {name}? Their name, email and password are deleted. This cannot be undone.', { name: u.name }))) {
      run(async () => { await api('DELETE', `/users/${u.id}`); await list.reload(); });
    }
  };
  return (
    <section>
      <h1>{tr('People')}</h1>
      <div className="split">
        <form className="panel" onSubmit={add}>
          <h3>{tr('Add a person')}</h3>
          <Field label={tr('Name')}><input name="name" required maxLength={80} /></Field>
          <Field label={tr('Email')}><input name="email" type="email" autoComplete="off" required /></Field>
          <Field label={tr('Role')}>
            <select name="role" defaultValue="referee">
              <option value="referee">{tr('Referee: scores the matches given to them')}</option>
              <option value="organizer">{tr('Organiser: runs their own tournaments')}</option>
              <option value="admin">{tr('Admin: can do everything')}</option>
            </select>
          </Field>
          <Field label={tr('First password')} hint={tr('At least 8 characters. They can change it later.')}>
            <input name="password" type="text" minLength={8} autoComplete="off" required />
          </Field>
          <Alert>{error}</Alert>
          {done && <p className="good" role="status">{done}</p>}
          <button className="btn primary" disabled={busy}>{tr('Add person')}</button>
        </form>
        <Loading state={list}>
          {(all) => (
            <ul className="rows">
              {all.map((u) => (
                <li key={u.id}>
                  <div><strong>{u.name}</strong><small>{u.email}</small></div>
                  <span className="tag">{u.active ? ROLE[u.role] || u.role : tr('Closed account')}</span>
                  {u.id !== me.id && <button className="btn small" onClick={() => remove(u)} disabled={busy}>{tr('Delete')}</button>}
                </li>
              ))}
            </ul>
          )}
        </Loading>
      </div>
    </section>
  );
}
