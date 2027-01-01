import React from 'react';
import { api, useAction, useLoad } from './api';
import { tr } from './i18n';
import { Alert, Field } from './ui';

const Logo = ({ s }) => (s.logo ? <img src={s.logo} alt={s.name} /> : <strong>{s.name}</strong>);

export function SponsorStrip({ id }) {
  const { data } = useLoad(`/tournaments/${id}/sponsors`);
  if (!data?.length) return null;
  return (
    <aside className="sponsors" aria-label={tr('Sponsors')}>
      <h2>{tr('Sponsors')}</h2>
      <div>
        {data.map((s, i) => (s.url
          ? <a key={i} href={s.url} target="_blank" rel="noreferrer sponsored"><Logo s={s} /></a>
          : <span key={i}><Logo s={s} /></span>))}
      </div>
    </aside>
  );
}

// Makes a logo small enough to keep with the tournament.
async function readLogo(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(tr('This file is not a picture.')); });
  for (const width of [480, 320, 200, 120]) {
    const scale = Math.min(1, width / bitmap.width, width / 2 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    if (url.length <= 90000) return url;
  }
  throw new Error(tr('This logo is too detailed. Try a simpler picture.'));
}

export function SponsorEditor({ id }) {
  const state = useLoad(`/tournaments/${id}/sponsors`);
  const { busy, error, run } = useAction();
  const list = state.data;
  const save = async (next) => state.setData(await api('PUT', `/tournaments/${id}/sponsors`, next));
  const add = (e) => {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    run(async () => {
      const file = f.get('logo');
      await save([...list, { name: f.get('name'), url: f.get('url'), logo: file.size ? await readLogo(file) : '' }]);
      form.reset();
    });
  };
  if (!list) return null;
  return (
    <div className="panel">
      <h3>{tr('Sponsors')}</h3>
      <p>{tr('They are shown on the tournament page and on the big screen.')}</p>
      {list.map((s, i) => (
        <div className="sponsor-row" key={i}>
          <Logo s={s} /><span>{s.name}</span>
          <button className="btn small" disabled={busy} onClick={() => run(() => save(list.filter((_, k) => k !== i)))}>{tr('Remove')}</button>
        </div>
      ))}
      {list.length < 10 && (
        <form onSubmit={add}>
          <Field label={tr('Sponsor name')}><input name="name" required maxLength={80} /></Field>
          <Field label={tr('Website (optional)')}><input name="url" type="url" placeholder="https://" /></Field>
          <Field label={tr('Logo (optional)')}><input name="logo" type="file" accept="image/*" /></Field>
          <button className="btn" disabled={busy}>{tr('Add sponsor')}</button>
        </form>
      )}
      <Alert>{error}</Alert>
    </div>
  );
}
