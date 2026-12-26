import { useEffect, useState } from 'react';
import Dialog from '@/components/Dialog';
import {
  describeCover, EPUB_COVER_DPI, EPUB_COVER_PIXELS, inspectEpubCover, matchesEpubCoverSize,
} from '@/lib/epub-cover-size';
import { epubExportStem } from '@/lib/epub-export-name';
import { stampJpegDpi } from '@/lib/cover-density';
import { imageToCoverJpeg } from '@/lib/makeCoverSvg';

interface Props {
  cover: Blob | null;
  title: string;
  onClose: () => void;
}

export default function BooksellerCoverDialog({ cover, title, onClose }: Props) {
  const [preview, setPreview] = useState<{ url: string; size: string; showReminder: boolean } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cover) return;
    let active = true;
    let url: string | undefined;
    async function prepare(image: Blob) {
      const source = await inspectEpubCover(image);
      // Keep the original image data whenever a density stamp is enough.
      let jpeg = source.isJpeg
        ? stampJpegDpi(await image.arrayBuffer(), EPUB_COVER_DPI)
        : await imageToCoverJpeg(image);
      let info = await inspectEpubCover(jpeg);
      if (info.dpi !== EPUB_COVER_DPI && source.isJpeg) {
        // A conflicting EXIF resolution needs a fresh JPEG.
        jpeg = await imageToCoverJpeg(image);
        info = await inspectEpubCover(jpeg);
      }
      if (!info.isJpeg || info.width !== source.width || info.height !== source.height || info.dpi !== EPUB_COVER_DPI) {
        throw new Error('Unexpected cover dimensions or DPI.');
      }
      if (!active) return;
      url = URL.createObjectURL(jpeg);
      setPreview({
        url, size: describeCover(info),
        showReminder: !matchesEpubCoverSize(source),
      });
    }
    void prepare(cover).catch(() => {
      if (active) setError('Writer could not prepare a separate JPEG for this cover.');
    });
    return () => {
      active = false;
      // Keep the URL alive long enough for the browser to start the download.
      const released = url;
      if (released) window.setTimeout(() => URL.revokeObjectURL(released), 1000);
    };
  }, [cover]);

  return (
    <Dialog
      title='Booksellers EPUB exported'
      isOpen
      requireExplicitClose
      onClose={onClose}
      boxClassName='sm:h-auto sm:max-h-[90%] sm:max-w-[480px]'
      contentClassName='!px-6 !py-4'
    >
      <div className='flex flex-col items-center gap-4 text-center'>
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.url} alt={`Cover of ${title}`} className='max-w-full object-contain'
              style={{ width: 400, maxHeight: 'min(55vh, 600px)' }} />
            <p>{preview.size}</p>
            {preview.showReminder && (
              <div className='space-y-2 text-sm leading-relaxed'>
                <p>Writer recommends {EPUB_COVER_PIXELS}.</p>
                <p>You can export this cover at its original size or replace it later in Authors.</p>
              </div>
            )}
          </>
        ) : (
          <p role='status'>{!cover ? 'This EPUB has no cover image. To add one, fill in Title and Author in Authors and choose Save EPUB to Library.' : error || 'Preparing cover preview…'}</p>
        )}
        <div className='flex flex-wrap justify-center gap-3'>
          {preview && (
            <a className='btn btn-primary' href={preview.url} download={`${epubExportStem(title)}-cover.jpg`}
              onClick={() => window.setTimeout(onClose, 0)}>
              Export Cover (.jpg)
            </a>
          )}
          <button type='button' className='btn btn-ghost' onClick={onClose}>Close</button>
        </div>
      </div>
    </Dialog>
  );
}
