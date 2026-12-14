'use client';

import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { useEnv } from '@/context/EnvContext';
import { getSpineItems, hasChapterIllustrations } from '@/lib/epub-to-pdf';
import type { Book } from '@/types/book';
import { getLocalBookFilename } from '@/utils/book';

export interface PdfContentOptions {
  source: { zip: JSZip; spine: string[] };
  includeToc: boolean;
  includeChapterHeadings: boolean;
  includeIllustrations: boolean;
}

interface PdfOptionsDialogProps {
  book: Book;
  isOpen: boolean;
  formatLabel: string;   // e.g. "6x9 inch PDF (KDP)"
  onCancel: () => void;
  onCreate: (options: PdfContentOptions) => void;
}

// Mount a fresh set of options for each export, including the very first render.
const PdfOptionsDialog: React.FC<PdfOptionsDialogProps> = ({ isOpen, ...props }) =>
  isOpen ? <PdfOptionsForm {...props} /> : null;

function PdfOptionsForm({
  book,
  formatLabel,
  onCancel,
  onCreate,
}: Omit<PdfOptionsDialogProps, 'isOpen'>) {
  const { envConfig } = useEnv();
  const [source, setSource] = useState<PdfContentOptions['source'] | null>(null);
  const [hasIllustrations, setHasIllustrations] = useState(false);
  const [error, setError] = useState('');
  const [includeToc, setIncludeToc] = useState(false);
  const [includeChapterHeadings, setIncludeChapterHeadings] = useState(true);
  const [includeIllustrations, setIncludeIllustrations] = useState(true);

  // Inspect the same EPUB snapshot the proof will use, opening the book only once.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function prepare() {
      const service = await envConfig.getAppService();
      const file = await service.openFile(getLocalBookFilename(book), 'Books');
      signal.throwIfAborted();
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      signal.throwIfAborted();
      const spine = await getSpineItems(zip);
      const illustrated = await hasChapterIllustrations(zip, spine, signal);
      if (signal.aborted) return;
      setHasIllustrations(illustrated);
      setSource({ zip, spine });
    }
    void prepare().catch(() => {
      if (!signal.aborted) setError('Could not read this EPUB. Close PDF Options and try again.');
    });
    return () => controller.abort();
  }, [book, envConfig]);

  // Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div className='fixed inset-0 z-[60] flex items-center justify-center bg-black/50'>
      <div className='bg-base-100 w-full max-w-sm rounded-lg p-6 shadow-xl'>
        <h3 className='text-base-content text-lg font-semibold'>PDF Options</h3>
        <p className='text-base-content/60 mb-5 text-sm'>{formatLabel}</p>

        <label className='mb-3 flex cursor-pointer items-center gap-3'>
          <input
            type='checkbox'
            className='checkbox checkbox-sm'
            checked={includeToc}
            onChange={(e) => setIncludeToc(e.target.checked)}
          />
          <span className='text-base-content text-sm'>Include Table of Contents</span>
        </label>

        <label className='mb-3 flex cursor-pointer items-center gap-3'>
          <input
            type='checkbox'
            className='checkbox checkbox-sm'
            checked={includeChapterHeadings}
            onChange={(e) => setIncludeChapterHeadings(e.target.checked)}
          />
          <span className='text-base-content text-sm'>Include Chapter Headings</span>
        </label>

        {!source && !error && <p role='status' className='text-sm'>Checking for illustrations…</p>}
        {error && <p role='alert' className='text-error text-sm'>{error}</p>}
        {hasIllustrations && (
          <label className='flex cursor-pointer items-center gap-3'>
            <input
              type='checkbox'
              className='checkbox checkbox-sm'
              checked={includeIllustrations}
              onChange={(e) => setIncludeIllustrations(e.target.checked)}
            />
            <span className='text-base-content text-sm'>Include Illustrations</span>
          </label>
        )}

        <div className='mt-6 flex justify-end gap-2'>
          <button className='btn btn-ghost btn-sm' onClick={onCancel}>
            Cancel
          </button>
          <button
            className='btn btn-primary btn-sm'
            disabled={!source}
            onClick={() => source && onCreate({
              source, includeToc, includeChapterHeadings, includeIllustrations: hasIllustrations && includeIllustrations,
            })}
          >
            Create PDF
          </button>
        </div>
      </div>
    </div>
  );
}

export default PdfOptionsDialog;
