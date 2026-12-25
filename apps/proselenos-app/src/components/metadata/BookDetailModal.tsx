import clsx from 'clsx';
import dynamic from 'next/dynamic';
import React, { useEffect, useRef, useState } from 'react';

import { Book } from '@/types/book';
import { BookMetadata, EXTS } from '@/libs/document';
import { getLocalBookFilename } from '@/utils/book';
import { makeSafeFilename } from '@/utils/misc';
import { useEnv } from '@/context/EnvContext';
import { useThemeStore } from '@/store/themeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useMetadataEdit } from './useMetadataEdit';
import { DeleteAction } from '@/types/system';
import Alert from '@/components/Alert';
import Dialog from '@/components/Dialog';
import Spinner from '@/components/Spinner';
import BooksellerCoverDialog from './BooksellerCoverDialog';
import BookDetailView from './BookDetailView';
import BookDetailEdit from './BookDetailEdit';
import { XrayModal } from '@/components/xray';
import {
  PdfModal,
  Pdf5x8Modal,
  PdfSquareModal,
  PdfOptionsDialog,
  PaperbackCoverModal,
  type PdfContentOptions,
} from '@/components/pdf';
import EbookPlusHelp from './EbookPlusHelp';
import Swal from 'sweetalert2';
import { prepareEpubExport, epubVariantLabel, type EpubVariant } from '@/services/epubExport';
import { downloadBookAsWebReady } from '@/services/webReadyService';

const EpubCheckModal = dynamic(() => import('@/components/epubcheck/EpubCheckModal'), { ssr: false });

async function chooseIllustrations() {
  const { isDarkMode } = useThemeStore.getState();
  const result = await Swal.fire({
    title: 'Booksellers EPUB',
    theme: isDarkMode ? 'dark' : 'light',
    confirmButtonColor: '#3085d6',
    willOpen: popup => {
      // SweetAlert also paints the checkbox row from this variable.
      popup.style.setProperty('--swal2-background', isDarkMode ? '#222' : '#fff');
      popup.style.setProperty('--swal2-color', isDarkMode ? '#fff' : '#333');
    },
    input: 'checkbox',
    inputValue: 1,
    inputPlaceholder: 'Include Illustrations',
    text: 'Uncheck to leave out chapter pictures and their captions. The cover and publisher logo stay.',
    confirmButtonText: 'Export EPUB',
    showCancelButton: true,
    allowOutsideClick: false,
    allowEscapeKey: false,
    keydownListenerCapture: true,
  });
  return result.isConfirmed ? Boolean(result.value) : null;
}

interface BookDetailModalProps {
  book: Book;
  isOpen: boolean;
  onClose: () => void;
  handleBookUpload?: (book: Book) => void;
  handleBookDelete?: (book: Book) => void;
  handleBookMetadataUpdate?: (book: Book, updatedMetadata: BookMetadata) => void;
  onReadEpub?: (book: Book) => void;
}

interface DeleteConfig {
  title: string;
  message: string;
  handler?: (book: Book) => void;
}

const BookDetailModal: React.FC<BookDetailModalProps> = ({
  book,
  isOpen,
  onClose,
  handleBookUpload,
  handleBookDelete,
  handleBookMetadataUpdate,
  onReadEpub,
}) => {
  const _ = useTranslation();
  const { safeAreaInsets } = useThemeStore();
  const [loading, setLoading] = useState(false);
  const [activeDeleteAction, setActiveDeleteAction] = useState<DeleteAction | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [bookMeta, setBookMeta] = useState<BookMetadata | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [showXray, setShowXray] = useState(false);
  const [showEpubCheck, setShowEpubCheck] = useState(false);
  const [showPaperbackCover, setShowPaperbackCover] = useState(false);
  const [showPdfSquare, setShowPdfSquare] = useState(false);
  const [pdfOptionsFor, setPdfOptionsFor] = useState<'6x9' | '5x8' | null>(null);
  const [proof, setProof] = useState<{ format: '6x9' | '5x8'; options: PdfContentOptions } | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [exportedCover, setExportedCover] = useState<Blob | null | undefined>(undefined);
  const [exporting, setExporting] = useState<EpubVariant | null>(null);
  const [exportStatus, setExportStatus] = useState('');
  const activeExport = useRef<AbortController | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const { envConfig } = useEnv();
  const { settings } = useSettingsStore();

  // Initialize metadata edit hook
  const {
    editedMeta,
    fieldSources,
    lockedFields,
    fieldErrors,
    handleFieldChange,
    handleToggleFieldLock,
    handleLockAll,
    handleUnlockAll,
    resetToOriginal,
  } = useMetadataEdit(bookMeta);

  const deleteConfigs: Record<DeleteAction, DeleteConfig> = {
    both: {
      title: _('Confirm Deletion'),
      message: _('Are you sure to delete the selected book?'),
      handler: handleBookDelete,
    },
    cloud: {
      title: _('Confirm Deletion'),
      message: _('Are you sure to delete the selected book?'),
      handler: undefined,
    },
    local: {
      title: _('Confirm Deletion'),
      message: _('Are you sure to delete the selected book?'),
      handler: undefined,
    },
  };

  useEffect(() => {
    const loadingTimeout = setTimeout(() => setLoading(true), 300);
    const fetchBookDetails = async () => {
      const appService = await envConfig.getAppService();
      try {
        const details = book.metadata || (await appService.fetchBookDetails(book, settings));
        // Merge book.importSource into metadata if metadata.importSource is not set
        if (book.importSource && !details.importSource) {
          details.importSource = book.importSource;
        }
        setBookMeta(details);
        const size = await appService.getBookFileSize(book);
        setFileSize(size);
      } finally {
        if (loadingTimeout) clearTimeout(loadingTimeout);
        setLoading(false);
      }
    };
    fetchBookDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book]);

  useEffect(() => () => activeExport.current?.abort(), []);

  const cancelExport = () => {
    activeExport.current?.abort();
    activeExport.current = null;
    setExporting(null);
    setExportStatus('');
  };

  const handleClose = () => {
    cancelExport();
    setExportedCover(undefined);
    setBookMeta(null);
    setEditMode(false);
    setActiveDeleteAction(null);
    setShowXray(false);
    setShowEpubCheck(false);
    setProof(null);
    setShowPdfSquare(false);
    setShowPaperbackCover(false);
    setPdfOptionsFor(null);
    setShowHelp(false);
    setDownloadError('');
    onClose();
  };

  const handleEditMetadata = () => {
    setEditMode(true);
  };

  const handleCancelEdit = () => {
    resetToOriginal();
    setEditMode(false);
  };

  const handleSaveMetadata = () => {
    if (editedMeta && handleBookMetadataUpdate) {
      setBookMeta({ ...editedMeta });
      handleBookMetadataUpdate(book, editedMeta);
      setEditMode(false);
    }
  };

  const handleDeleteAction = (action: DeleteAction) => {
    setActiveDeleteAction(action);
  };

  const confirmDeleteAction = async () => {
    if (!activeDeleteAction) return;

    const config = deleteConfigs[activeDeleteAction];
    handleClose();

    if (config.handler) {
      config.handler(book);
    }
  };

  const cancelDeleteAction = () => {
    setActiveDeleteAction(null);
  };

  const handleDelete = () => handleDeleteAction('both');

  const handleReupload = async () => {
    handleClose();
    if (handleBookUpload) {
      handleBookUpload(book);
    }
  };

  const handleExport = async (variant: EpubVariant) => {
    if (activeExport.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    activeExport.current = controller;
    const label = epubVariantLabel(variant);
    setDownloadError('');
    setExporting(variant);
    setExportStatus(`Preparing your ${label}…`);
    try {
      const appService = await envConfig.getAppService();
      signal.throwIfAborted();
      const { blob, filename, cover } = variant === 'authors' && book.format !== 'EPUB'
        ? {
            cover: undefined,
            blob: await appService.openFile(getLocalBookFilename(book), 'Books'),
            filename: `${makeSafeFilename(book.title)}.${EXTS[book.format]}`,
          }
        : await prepareEpubExport(appService, book, variant, {
            signal,
            includeIllustrations: chooseIllustrations,
            offerCover: variant === 'booksellers',
            onProgress: setExportStatus,
          });
      signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        if (variant === 'booksellers') setExportedCover(cover ?? null);
      } finally {
        // Let the browser pick up the download before releasing the Blob.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
      setDownloadError(`The ${label} could not be exported. ${error instanceof Error ? error.message : 'Please try again.'}`);
    } finally {
      // A cancelled read may finish after a new export has already started.
      if (activeExport.current === controller) {
        activeExport.current = null;
        setExporting(null);
        setExportStatus('');
      }
    }
  };

  const handleDownloadWebReady = async () => {
    const { isDarkMode } = useThemeStore.getState();
    await downloadBookAsWebReady(book, envConfig, isDarkMode);
  };

  // The square format has its own layout and builds directly.
  const handlePdf5x8 = () => {
    setPdfOptionsFor('5x8');
  };

  const handlePdf = () => {
    setPdfOptionsFor('6x9');
  };

  const handleCreatePdf = (options: PdfContentOptions) => {
    if (pdfOptionsFor) setProof({ format: pdfOptionsFor, options });
    setPdfOptionsFor(null);
  };

  const ProofModal = proof?.format === '5x8' ? Pdf5x8Modal : PdfModal;

  const handlePdfSquare = () => {
    setShowPdfSquare(true);
  };

  const handleClosePdfSquare = () => {
    setShowPdfSquare(false);
  };

  const handleXray = () => {
    setShowXray(true);
  };

  const handleReadEpub = () => {
    handleClose();
    onReadEpub?.(book);
  };

  const handleCloseXray = () => {
    setShowXray(false);
  };

  const currentDeleteConfig = activeDeleteAction ? deleteConfigs[activeDeleteAction] : null;

  if (!bookMeta)
    return (
      loading && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <Spinner loading />
        </div>
      )
    );

  return (
    <>
      <div className='fixed inset-0 z-50 flex items-center justify-center'>
        <Dialog
          title={editMode ? _('Edit Ebook Metadata') : _('Ebook Plus')}
          requireExplicitClose
          isOpen={isOpen && !showEpubCheck && exportedCover === undefined}
          onClose={handleClose}
          boxClassName={clsx(
            editMode ? 'sm:min-w-[600px] sm:max-w-[600px]' : 'sm:min-w-[480px] sm:max-w-[480px]',
            'sm:h-auto sm:max-h-[90%]',
          )}
          contentClassName='!px-6 !py-4'
        >
          {downloadError && <p role='alert' className='mb-3 text-sm text-error'>{downloadError}</p>}
          <div className='flex w-full select-text items-start justify-center'>
            {editMode ? (
              <BookDetailEdit
                book={book}
                metadata={editedMeta}
                fieldSources={fieldSources}
                lockedFields={lockedFields}
                fieldErrors={fieldErrors}
                onFieldChange={handleFieldChange}
                onToggleFieldLock={handleToggleFieldLock}
                onLockAll={handleLockAll}
                onUnlockAll={handleUnlockAll}
                onCancel={handleCancelEdit}
                onReset={resetToOriginal}
                onSave={handleSaveMetadata}
              />
            ) : (
              <BookDetailView
                book={book}
                metadata={bookMeta}
                fileSize={fileSize}
                onEdit={handleBookMetadataUpdate ? handleEditMetadata : undefined}
                onDelete={handleBookDelete ? handleDelete : undefined}
                onDownload={undefined}
                onUpload={handleBookUpload ? handleReupload : undefined}
                exporting={exporting}
                exportStatus={exportStatus}
                onCancelExport={cancelExport}
                onDownloadLocal={book.hash === '__bookseller_temp__' ? undefined : () => handleExport('authors')}
                onDownloadBookseller={book.hash === '__bookseller_temp__' ? undefined : () => handleExport('booksellers')}
                onDownloadWebReady={book.hash === '__bookseller_temp__' ? undefined : handleDownloadWebReady}
                onDownloadPdf5x8={book.hash === '__bookseller_temp__' ? undefined : handlePdf5x8}
                onPaperbackCover={book.hash === '__bookseller_temp__' ? undefined : () => setShowPaperbackCover(true)}
                onDownloadPdf={book.hash === '__bookseller_temp__' ? undefined : handlePdf}
                onDownloadPdfSquare={book.hash === '__bookseller_temp__' ? undefined : handlePdfSquare}
                onCheckEpub={book.format === 'EPUB' && book.hash !== '__bookseller_temp__' ? () => setShowEpubCheck(true) : undefined}
                onXray={book.hash === '__bookseller_temp__' ? undefined : handleXray}
                onReadEpub={onReadEpub ? handleReadEpub : undefined}
                onHelp={() => setShowHelp(true)}
              />
            )}
          </div>
        </Dialog>

        {activeDeleteAction && currentDeleteConfig && (
          <div
            className={clsx('fixed bottom-0 left-0 right-0 z-50 flex justify-center')}
            style={{
              paddingBottom: `${(safeAreaInsets?.bottom || 0) + 16}px`,
            }}
          >
            <Alert
              title={currentDeleteConfig.title}
              message={currentDeleteConfig.message}
              onCancel={cancelDeleteAction}
              onConfirm={confirmDeleteAction}
            />
          </div>
        )}
      </div>

      {isOpen && exportedCover !== undefined && (
        <BooksellerCoverDialog cover={exportedCover} title={book.title} onClose={() => setExportedCover(undefined)} />
      )}

      {isOpen && showEpubCheck && (
        <EpubCheckModal key={`${book.hash}:${book.updatedAt}`} book={book} onClose={() => setShowEpubCheck(false)} />
      )}

      <XrayModal
        book={book}
        isOpen={showXray}
        onClose={handleCloseXray}
      />

      <PdfOptionsDialog
        key={`pdf-options:${book.hash}:${book.updatedAt}`}
        book={book}
        isOpen={pdfOptionsFor !== null}
        formatLabel={pdfOptionsFor === '5x8' ? '5x8 inch PDF (KDP)' : '6x9 inch PDF (KDP)'}
        onCancel={() => setPdfOptionsFor(null)}
        onCreate={handleCreatePdf}
      />

      {proof && (
        <ProofModal
          book={book}
          bookMeta={bookMeta}
          isOpen
          onClose={() => setProof(null)}
          {...proof.options}
        />
      )}

      <PaperbackCoverModal
        key={`paperback-cover:${book.hash}`}
        book={book}
        bookMeta={bookMeta}
        isOpen={showPaperbackCover}
        onClose={() => setShowPaperbackCover(false)}
      />

      <PdfSquareModal
        book={book}
        bookMeta={bookMeta}
        isOpen={showPdfSquare}
        onClose={handleClosePdfSquare}
      />

      <EbookPlusHelp
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
      />
    </>
  );
};

export default BookDetailModal;
