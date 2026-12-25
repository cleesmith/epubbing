import JSZip from 'jszip';
import type { Book } from '@/types/book';
import type { AppService } from '@/types/system';
import { getLocalBookFilename } from '@/utils/book';
import { epubExportStem } from '@/lib/epub-export-name';
import { extractEpubCover } from '@/lib/epub-cover';
import { addPaperbackSetup } from '@/lib/paperback-epub';
import { applyIllustrationChoice, type IllustrationChoice } from '@/lib/bookseller-illustrations';
import { stripEpubForBookseller } from '@/lib/bookseller-strip';

export type EpubVariant = 'authors' | 'booksellers';
export const epubVariantLabel = (variant: EpubVariant) =>
  variant === 'authors' ? 'Authors EPUB' : 'Booksellers EPUB';

// Shared by downloading and checking. Only the temporary export is prepared;
// the library file and its saved settings are never written by this function.
export async function prepareEpubExport(
  service: AppService,
  book: Book,
  variant: EpubVariant,
  options: {
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
    includeIllustrations?: IllustrationChoice;
    offerCover?: boolean;
  } = {},
): Promise<{ blob: Blob; filename: string; cover?: Blob | null }> {
  const { signal, onProgress } = options;
  const label = epubVariantLabel(variant);
  signal?.throwIfAborted();
  onProgress?.(`Reading your book for the ${label}…`);
  const file = await service.openFile(getLocalBookFilename(book), 'Books');
  signal?.throwIfAborted();
  const buffer = await file.arrayBuffer();
  signal?.throwIfAborted();
  const zip = await JSZip.loadAsync(buffer);
  signal?.throwIfAborted();
  onProgress?.(`Preparing your ${label}…`);
  let illustrated = true;
  if (variant === 'authors') {
    await addPaperbackSetup(zip, service, book);
    // Preserve the existing Authors download behavior.
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  } else {
    await stripEpubForBookseller(zip, signal);
    illustrated = await applyIllustrationChoice(zip, options.includeIllustrations, signal);
  }
  signal?.throwIfAborted();
  onProgress?.(`Packaging your ${label}…`);
  signal?.throwIfAborted();
  const stream = zip.generateInternalStream({
    type: 'blob', mimeType: 'application/epub+zip',
    ...(variant === 'authors' ? { compression: 'DEFLATE' as const } : {}),
  });
  // JSZip's generateAsync uses this same stream. Retain it so Cancel can stop
  // compression immediately, even when the current entry is a large picture.
  const blob = await new Promise<Blob>((resolve, reject) => {
    const cancel = () => {
      stream.pause();
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    stream.accumulate(() => {
      // JSZip schedules its initial resume on the next tick.
      if (signal?.aborted) stream.pause();
    }).then(resolve, reject).finally(() => signal?.removeEventListener('abort', cancel));
  });
  signal?.throwIfAborted();
  // Use the same ZIP, after any illustration removal. An absent or unreadable
  // cover must never prevent the EPUB itself from downloading.
  const cover = variant === 'booksellers' && options.offerCover
    ? await extractEpubCover(zip).catch(() => null)
    : undefined;
  signal?.throwIfAborted();
  return {
    blob,
    cover,
    filename: `${epubExportStem(book.title)}${variant === 'booksellers' ? '-booksellers' : ''}${illustrated ? '' : '-no-illustrations'}.epub`,
  };
}
