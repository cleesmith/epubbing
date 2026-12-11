import React from 'react';
import { COVER_PAGE_MIN, COVER_PAGE_MAX } from '@/lib/paperback-cover';

function painterPaperbackUrl(pages: number): string {
  const host = window.location.hostname.replace(/\.$/, '');
  const local = host === 'localhost' || host.endsWith('.localhost') ||
    host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
  const base = local ? 'http://127.0.0.1:4177/' : 'https://slipthetrap.com/ridgepaint/';
  return `${base}#paperback?pages=${pages}`;
}

export default function PainterCoverLink({ pages, className = '' }: { pages: number; className?: string }) {
  if (!Number.isInteger(pages) || pages < COVER_PAGE_MIN || pages > COVER_PAGE_MAX) return null;
  return (
    <a className={`link link-primary text-sm ${className}`} href={painterPaperbackUrl(pages)}
      target='_blank' rel='noopener noreferrer'>Open in Painter to create a paperback book cover</a>
  );
}
