import React from 'react';
import { tr, trName } from './i18n';

export const ShareLink = ({ text, path, children }) => (
  <a className="btn whatsapp" target="_blank" rel="noreferrer"
    href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${window.location.origin}/#${path}`)}`}>
    {children}
  </a>
);

export const shareTable = (t, tables) => [t.name, ...tables.flatMap((table) => [
  '', table.pool ? trName(`Pool ${table.pool}`) : tr('Table'),
  ...table.rows.map((r) => `${r.position}. ${r.teamName}: ${r.points} ${tr('pts')} (${r.diff > 0 ? '+' : ''}${r.diff})`)
])].join('\n');
