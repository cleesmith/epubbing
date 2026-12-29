import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import JSZip from 'jszip';
import { IDBFactory } from 'fake-indexeddb';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { extractEpubCover } from '@/lib/epub-cover';
import { inspectEpubCover } from '@/lib/epub-cover-size';
import PainterEpubCover from './PainterEpubCover';

vi.mock('@/lib/epub-cover', () => ({ extractEpubCover: vi.fn() }));
vi.mock('@/lib/epub-cover-size', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/epub-cover-size')>(), inspectEpubCover: vi.fn(),
}));

const zip = new JSZip();
const button = 'Create a paperback cover using your EPUB cover';
const show = (pages = 327, logoDataUrl?: string, subtitle?: string) =>
  render(<PainterEpubCover zip={zip} pages={pages} title='Book A' subtitle={subtitle} author='A Writer' logoDataUrl={logoDataUrl} />);
beforeEach(() => {
  zip.remove('OEBPS/meta.json');
  history.replaceState(null, '', '/writer/library/');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.mocked(extractEpubCover).mockResolvedValue(new Blob(['test'], { type: 'image/jpeg' }));
  vi.mocked(inspectEpubCover).mockResolvedValue({ width: 1838, height: 2775, dpi: null, isJpeg: true });
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('shares only on click and replaces one slot on the next click', async () => {
  const replace = vi.fn();
  const open = vi.spyOn(window, 'open').mockReturnValue({ location: { replace } } as unknown as Window);
  // Use a structured-cloneable Blob for fake-indexeddb in jsdom.
  vi.stubGlobal('Blob', NodeBlob);
  const subtitle = 'A Tale of Smuffin\nAt the Bookshop';
  show(327, 'data:image/png;base64,iVBORw0KGgo=', subtitle);
  const action = await screen.findByRole('button', { name: button });
  expect(extractEpubCover).toHaveBeenCalledWith(zip);
  expect(await indexedDB.databases()).toHaveLength(0);
  const blurb = 'Words about Smuffin\n\nA second paragraph.';
  for (let i = 1; i <= 2; i++) {
    zip.file('OEBPS/meta.json', JSON.stringify({ paperbackBlurb: i === 1 ? 'Prior blurb' : blurb }));
    fireEvent.click(action);
    expect(open).toHaveBeenCalledTimes(i);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(i));
  }
  const urls = replace.mock.calls.map(([href]) => new URL(href));
  expect(urls[0]!.hash).not.toEqual(urls[1]!.hash);
  expect(urls[1]!.href).toBe(window.location.origin + '/ridgepaint/' + urls[1]!.hash);
  expect(urls[1]!.hash).toMatch(/^#paperback\?pages=327&transfer=[a-f0-9]{32}$/);
  const db = await new Promise<IDBDatabase>(resolve => {
    const req = indexedDB.open('WriterPainter');
    req.onsuccess = () => resolve(req.result);
  });
  const all = db.transaction('transfers').objectStore('transfers').getAll();
  const rows = await new Promise<unknown[]>(resolve => { all.onsuccess = () => resolve(all.result); });
  db.close();
  expect(rows).toEqual([expect.objectContaining({
    token: urls[1]!.hash.split('transfer=')[1], title: 'Book A', subtitle, author: 'A Writer', pages: 327, blurb,
    publisherLogo: expect.objectContaining({ type: 'image/png', size: 8 }),
  })]);
});

it.each([undefined, 'broken', '{"paperbackBlurb":42}', '{"paperbackBlurb":"  "}'])(
  'shares artwork without a blurb for metadata %s', async meta => {
    if (meta) zip.file('OEBPS/meta.json', meta);
    const replace = vi.fn();
    vi.spyOn(window, 'open').mockReturnValue({ location: { replace } } as unknown as Window);
    show();
    fireEvent.click(await screen.findByText(button));
    await waitFor(() => expect(replace).toHaveBeenCalledOnce());
    const db = await new Promise<IDBDatabase>(resolve => {
      const req = indexedDB.open('WriterPainter');
      req.onsuccess = () => resolve(req.result);
    });
    const read = db.transaction('transfers').objectStore('transfers').get('paperback');
    const row = await new Promise<{ blurb?: string; subtitle?: string; publisherLogo?: Blob }>(resolve => { read.onsuccess = () => resolve(read.result); });
    db.close();
    expect(row.blurb).toBeUndefined();
    expect(row.subtitle).toBeUndefined();
    expect(row.publisherLogo).toBeUndefined();
  },
);

it('does not store a cover when the browser blocks the new tab', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null);
  show();
  fireEvent.click(await screen.findByText(button));
  expect(await screen.findByText(/Allow Writer/)).toBeTruthy();
  expect(await indexedDB.databases()).toHaveLength(0);
});

it('keeps a failed write from opening a stale cover', async () => {
  vi.stubGlobal('indexedDB', undefined);
  const close = vi.fn();
  vi.spyOn(window, 'open').mockReturnValue({ close } as unknown as Window);
  show();
  fireEvent.click(await screen.findByText(button));
  expect(await screen.findByText(/Could not share/)).toBeTruthy();
  expect(close).toHaveBeenCalledOnce();
});

it.each([23, 831, 82.5])('skips cover extraction for an unsupported proof of %s pages', pages => {
  show(pages);
  expect(extractEpubCover).not.toHaveBeenCalled();
});

it('leaves the original separate-port local setup alone', () => {
  history.replaceState(null, '', '/library/');
  show();
  expect(extractEpubCover).not.toHaveBeenCalled();
});

it('explains a missing cover', async () => {
  vi.mocked(extractEpubCover).mockRejectedValueOnce(new Error('No cover'));
  show();
  expect(await screen.findByText(/No readable EPUB cover/)).toBeTruthy();
  expect(screen.queryByText(button)).toBeNull();
});

it('keeps an older front image at its original dimensions', async () => {
  vi.mocked(inspectEpubCover).mockResolvedValueOnce({ width: 1707, height: 2560, dpi: 300, isJpeg: true });
  show();
  expect(await screen.findByText(/1838 × 2775/)).toBeTruthy();
  expect(screen.queryByText(button)).toBeNull();
});
