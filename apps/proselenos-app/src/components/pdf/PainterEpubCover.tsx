import React, { useEffect, useState } from 'react';
import type JSZip from 'jszip';
import { extractEpubCover } from '@/lib/epub-cover';
import { EPUB_COVER_PIXELS, inspectEpubCover, matchesEpubCoverSize } from '@/lib/epub-cover-size';
import { COVER_PAGE_MIN, COVER_PAGE_MAX } from '@/lib/paperback-cover';
import { preparePainterLink } from '@/lib/painter-transfer';

type Props = { zip: JSZip; pages: number; title: string; subtitle?: string; author: string; logoDataUrl?: string };

export default function PainterEpubCover(props: Props) {
  if (!Number.isInteger(props.pages) || props.pages < COVER_PAGE_MIN || props.pages > COVER_PAGE_MAX) return null;
  // A standalone local Writer and Painter on port 4177 have separate storage.
  if (!window.location.pathname.startsWith('/writer/')) return null;
  return <CoverAction {...props} />;
}

// Use the Authors EPUB behind this proof, even if another book is open in Authors.
async function readBlurb(zip: JSZip): Promise<string | undefined> {
  const file = zip.file('OEBPS/meta.json');
  if (!file) return;
  try {
    const value = JSON.parse(await file.async('string'))?.paperbackBlurb;
    return typeof value === 'string' && value.trim() ? value : undefined;
  } catch {
    // Older or imported books can have unrelated metadata. Still send the cover.
    return undefined;
  }
}

// Reuse the logo resolved for the proof. No network request or extra EPUB scan.
function proofLogo(dataUrl?: string): Blob | undefined {
  const match = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(dataUrl ?? '');
  if (!match) return;
  try {
    const bytes = Uint8Array.from(atob(match[2]!), c => c.charCodeAt(0));
    return new Blob([bytes], { type: match[1]! });
  } catch {
    return undefined;
  }
}

function CoverAction({ zip, pages, title, subtitle, author, logoDataUrl }: Props) {
  const [cover, setCover] = useState<Blob | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setCover(null);
    setNote('');
    async function check() {
      const image = await extractEpubCover(zip);
      if (!active) return;
      const info = await inspectEpubCover(image);
      if (!active) return;
      if (!matchesEpubCoverSize(info) || (!info.isJpeg && image.type !== 'image/png')) {
        setNote(`To reuse this cover in Painter, choose a ${EPUB_COVER_PIXELS} JPEG or PNG. You can still open Painter with the page count above.`);
      } else {
        setCover(image);
      }
    }
    void check().catch(() => {
      if (active) setNote('No readable EPUB cover found. You can still open Painter with the page count above.');
    });
    return () => { active = false; };
  }, [zip]);

  async function openPainter() {
    if (!cover || busy) return;
    // Keep the click's user activation. Navigate only after the write commits.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      setNote('Allow Writer to open a new tab, then try again.');
      return;
    }
    setBusy(true);
    setNote('');
    try {
      tab.opener = null;
      const href = await preparePainterLink({
        pages, title, subtitle, author, cover, blurb: await readBlurb(zip), publisherLogo: proofLogo(logoDataUrl),
      });
      if (!tab.closed) tab.location.replace(href);
    } catch {
      tab.close();
      setNote('Could not share this cover. Try again or use the page-count link above.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className='mb-4 text-sm'>
      {cover && <button type='button' className='link link-primary' disabled={busy}
        onClick={() => { void openPainter(); }}>
        {busy ? 'Opening Painter…' : 'Create a paperback cover using your EPUB cover'}
      </button>}
      {note && <p role='status' className='text-base-content/70'>{note}</p>}
    </div>
  );
}
