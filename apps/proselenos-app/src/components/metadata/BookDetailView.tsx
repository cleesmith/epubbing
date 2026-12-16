import React from 'react';
import {
  MdOutlineFactCheck,
  MdOutlineCloudDownload,
  MdOutlineCloudUpload,
  MdOutlineDelete,
  MdOutlineEdit,
  MdOutlineFileDownload,
  MdOutlineLanguage,
  MdOutlinePictureAsPdf,
  MdOutlineAutoStories,
  MdPictureAsPdf,
} from 'react-icons/md';
import { GiBoxUnpacking } from 'react-icons/gi';
// import SimpleShelfIcon from '@/components/SimpleShelfIcon';

import type { EpubVariant } from '@/services/epubExport';
import { Book } from '@/types/book';
import { BookMetadata } from '@/libs/document';
import { useTranslation } from '@/hooks/useTranslation';
import {
  formatAuthors,
  formatDate,
  formatBytes,
  formatLanguage,
  formatPublisher,
  formatTitle,
} from '@/utils/book';
import BookCover from '@/components/BookCover';

interface BookDetailViewProps {
  book: Book;
  metadata: BookMetadata;
  fileSize: number | null;
  onEdit?: () => void;
  onDelete?: () => void;
  onDownload?: () => void;
  onUpload?: () => void;
  exporting?: EpubVariant | null;
  exportStatus?: string;
  onCancelExport?: () => void;
  onDownloadLocal?: () => void;
  onDownloadBookseller?: () => void;
  onDownloadWebReady?: () => void;
  onDownloadPdf5x8?: () => void;
  onPaperbackCover?: () => void;
  onDownloadPdf?: () => void;
  onDownloadPdfSquare?: () => void;
  onCheckEpub?: () => void;
  onXray?: () => void;
  onReadEpub?: () => void;
  onHelp?: () => void;
}

const BookDetailView: React.FC<BookDetailViewProps> = ({
  book,
  metadata,
  fileSize,
  onEdit,
  onDelete,
  onDownload,
  onUpload,
  exporting,
  exportStatus,
  onCancelExport,
  onDownloadLocal,
  onDownloadBookseller,
  onDownloadWebReady,
  // onDownloadPdf5x8, // Restore with the commented button below if wanted.
  // onPaperbackCover,
  onDownloadPdf,
  onDownloadPdfSquare,
  onCheckEpub,
  onXray,
  onHelp,
}) => {
  const _ = useTranslation();
  const actionRowClassName = 'grid grid-cols-[repeat(auto-fill,1.5rem)] gap-2 [&>button]:grid [&>button]:h-6 [&>button]:w-6 [&>button]:place-items-center [&>button>svg]:h-5 [&>button>svg]:w-5';

  return (
    <div className='relative w-full rounded-lg'>
      <div className='mb-6 me-4 grid min-h-32 grid-cols-[auto_minmax(0,1fr)] items-start gap-y-3 sm:flex'>
        <div className='me-4 sm:me-10 aspect-[28/41] h-32 shadow-lg'>
          <BookCover mode='list' book={book} />
        </div>
        <div className='title-author contents sm:flex sm:min-h-32 sm:min-w-0 sm:flex-1 sm:flex-col sm:justify-between'>
          <div className='min-w-0'>
            <p className='text-base-content mb-2 line-clamp-2 text-lg font-bold'>
              {formatTitle(book.title) || _('Untitled')}
            </p>
            <p className='text-neutral-content line-clamp-1'>
              {formatAuthors(book.author, book.primaryLanguage) || _('Unknown')}
            </p>
          </div>
          <div className='col-span-2 flex min-w-0 items-center gap-x-2 bg-base-200/50 rounded-lg px-2 py-2 sm:gap-x-3 sm:px-3'>
            {onHelp && (
              <button
                onClick={onHelp}
                title={_('Icon guide')}
                className='shrink-0 border border-base-300 rounded px-2 py-1 text-[11px] text-neutral-content hover:text-base-content font-medium'
              >
                {_('Help')}
              </button>
            )}
            <div className='w-px shrink-0 self-stretch bg-base-300'></div>
            <div className='flex min-w-0 flex-1 flex-col gap-y-2'>
              <div className={actionRowClassName}>
                {onEdit && (
                  <button onClick={onEdit} title={_('Edit Ebook Metadata')}>
                    <MdOutlineEdit className='fill-base-content hover:fill-blue-500' />
                  </button>
                )}
                {onDelete && (
                  <button onClick={onDelete} title={_('Remove ebook')}>
                    <MdOutlineDelete className='fill-red-500 hover:fill-red-600' />
                  </button>
                )}
                {book.uploadedAt && onDownload && (
                  <button onClick={onDownload} title={_('Download from Private Ebooks')}>
                    <MdOutlineCloudDownload className='fill-base-content' />
                  </button>
                )}
                {book.downloadedAt && onUpload && (
                  <button onClick={onUpload} title={_('Back up to Private Ebooks')}>
                    <MdOutlineCloudUpload className='fill-base-content' />
                  </button>
                )}
                {onDownloadBookseller && (
                  <button
                    onClick={onDownloadBookseller}
                    disabled={!!exporting}
                    aria-busy={exporting === 'booksellers'}
                    className="disabled:cursor-default disabled:opacity-60 disabled:grayscale"
                    title={_('Export Booksellers EPUB')}
                    aria-label={_('Export Booksellers EPUB')}
                  >
                    <MdOutlineFileDownload className='fill-green-500 hover:fill-green-600' />
                  </button>
                )}
                {onDownloadLocal && (
                  <button
                    onClick={onDownloadLocal}
                    disabled={!!exporting}
                    aria-busy={exporting === 'authors'}
                    className="disabled:cursor-default disabled:opacity-60 disabled:grayscale"
                    title={_('Export Authors EPUB')}
                    aria-label={_('Export Authors EPUB')}
                  >
                    <MdOutlineAutoStories className='fill-blue-500 hover:fill-blue-600' />
                  </button>
                )}
                {onCheckEpub && (
                  <button onClick={onCheckEpub} title={_('Check EPUB')} aria-label={_('Check EPUB')}>
                    <MdOutlineFactCheck className='fill-base-content hover:fill-emerald-500' />
                  </button>
                )}
                {onXray && (
                  <button onClick={onXray} title={_('X-ray: view inside Authors epub')} aria-label={_('X-ray: view inside Authors epub')}>
                    <GiBoxUnpacking className='fill-base-content hover:fill-purple-500' />
                  </button>
                )}
              </div>
              <div className={actionRowClassName}>
                {onDownloadWebReady && (
                  <button onClick={onDownloadWebReady} title={_('Export web ready (zip)')}>
                    <MdOutlineLanguage className='fill-base-content hover:fill-teal-500' />
                  </button>
                )}
                {/* 5x8 button hidden by request; generator and handler remain available.
                {onDownloadPdf5x8 && (
                  <button onClick={onDownloadPdf5x8} title={_('Export 5x8 inch PDF (KDP)')}>
                    <MdPictureAsPdf className='fill-base-content hover:fill-red-400' />
                  </button>
                )}
                */}
                {onDownloadPdf && (
                  <button onClick={onDownloadPdf} title={_('Export 6x9 inch PDF (KDP)')}>
                    <MdOutlinePictureAsPdf className='fill-base-content hover:fill-red-500' />
                  </button>
                )}
                {/* The 6×9 proof now links to Painter for cover creation.
                {onPaperbackCover && (
                  <button onClick={onPaperbackCover} title={_('Create 6x9 paperback cover PDF')} aria-label={_('Create 6x9 paperback cover PDF')}>
                    <SimpleShelfIcon className='text-base-content hover:text-amber-600' />
                  </button>
                )}
                */}
                {onDownloadPdfSquare && (
                  <button onClick={onDownloadPdfSquare} title={_('Export 8.5x8.5 inch PDF (KDP square)')}>
                    <MdPictureAsPdf className='fill-base-content hover:fill-red-700' />
                  </button>
                )}
              </div>
            </div>
          </div>
          {exporting && exportStatus && (
            <div className="col-span-2 mt-3 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm font-medium text-base-content">{exportStatus}</p>
              {onCancelExport && (
                <button type="button" className="btn btn-sm btn-outline" onClick={onCancelExport}>
                  {_('Cancel')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className='text-base-content my-4'>
        <div className='mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3'>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Publisher')}</span>
            <p className='text-neutral-content text-sm'>
              {formatPublisher(metadata.publisher || '') || _('Unknown')}
            </p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Published')}</span>
            <p className='text-neutral-content text-sm'>
              {formatDate(metadata.published, true) || _('Unknown')}
            </p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Updated')}</span>
            <p className='text-neutral-content text-sm'>{formatDate(book.updatedAt) || ''}</p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Added')}</span>
            <p className='text-neutral-content text-sm'>{formatDate(book.createdAt) || ''}</p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Language')}</span>
            <p className='text-neutral-content text-sm'>
              {formatLanguage(metadata.language) || _('Unknown')}
            </p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Subjects')}</span>
            <p className='text-neutral-content line-clamp-3 text-sm'>
              {formatAuthors(metadata.subject || '') || _('Unknown')}
            </p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('Format')}</span>
            <p className='text-neutral-content text-sm'>{book.format || _('Unknown')}</p>
          </div>
          <div className='overflow-hidden'>
            <span className='font-bold'>{_('File Size')}</span>
            <p className='text-neutral-content text-sm'>{formatBytes(fileSize) || _('Unknown')}</p>
          </div>
        </div>
        <div className='text-neutral-content text-xs font-mono break-all mb-2'>
          {book.hash}
        </div>
        <div>
          <span className='font-bold'>{_('Description')}</span>
          <p
            className='text-neutral-content prose prose-sm max-w-full text-sm'
            dangerouslySetInnerHTML={{
              __html: metadata.description || _('No description available'),
            }}
          ></p>
        </div>
      </div>
    </div>
  );
};

export default BookDetailView;
