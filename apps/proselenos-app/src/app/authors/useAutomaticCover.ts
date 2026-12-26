import { useLayoutEffect, useRef, useState } from 'react';
import { makeCoverJpegFile } from '@/lib/makeCoverSvg';
import { AUTO_COVER_ID, saveManuscriptCover, type WorkingCopyMeta } from '@/services/manuscriptStorage';

export function useAutomaticCover(
  meta: WorkingCopyMeta | null,
  hasImage: boolean,
  book: number,
  ensureSaved: () => Promise<boolean>,
  onReady: (image: Blob) => void,
) {
  const [status, setStatus] = useState('');
  const pending = useRef<(() => Promise<void>) | null>(null);
  const title = meta?.title ?? '';
  const author = meta?.author ?? '';
  const id = meta?.coverImageId;

  useLayoutEffect(() => {
    if (hasImage && id === AUTO_COVER_ID) {
      const hide = setTimeout(() => setStatus(''), 4000);
      return () => clearTimeout(hide);
    }
    setStatus('');
    if (hasImage || (id && id !== AUTO_COVER_ID) || !title.trim() || !author.trim() ||
        title.trim() === 'Untitled' || author.trim() === 'Anonymous') return;

    let active = true;
    let running: Promise<void> | undefined;
    const render = async () => {
      if (!(await ensureSaved()) || !active) return;
      setStatus(id ? 'Updating your book cover…' : 'Generating your book cover…');
      try {
        const image = await makeCoverJpegFile({ title, author });
        if (!active) return;
        const saved = await saveManuscriptCover(image, AUTO_COVER_ID, undefined, { title, author });
        if (!active) return;
        if (!saved) { setStatus(''); return; }
        setStatus(id ? 'Cover updated.' : 'Cover created. You can customize it anytime using Menu → Cover.');
        onReady(image);
      } catch {
        if (active) setStatus('Writer couldn’t create the cover. You can keep writing or try Menu → Cover.');
      }
    };

    // The timer and Save EPUB to Library share the same render, even on a slow device.
    const start = () => {
      clearTimeout(timer);
      running ??= render().finally(() => { running = undefined; });
      return running;
    };
    const timer = setTimeout(start, 1500);
    pending.current = start;
    return () => {
      active = false;
      clearTimeout(timer);
      pending.current = null;
    };
  }, [title, author, id, hasImage, book, ensureSaved, onReady]);

  const finishCover = async () => {
    // If the author edits the title while the image renders, use the latest text.
    let start = pending.current;
    while (start) {
      await start();
      if (pending.current === start) break;
      start = pending.current;
    }
  };
  return { status, finishCover };
}
