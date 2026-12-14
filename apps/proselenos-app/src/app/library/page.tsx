// apps/proselenos-app/src/app/library/page.tsx

'use client';

import clsx from 'clsx';
import { getCurrentWebview } from '@/utils/desktop-stubs';
// import { parseOpenWithFiles } from '@/utils/desktop-stubs'; // Library imports paused.
import * as React from 'react';
import { useState, useRef, useEffect, Suspense, useCallback } from 'react';
import { ReadonlyURLSearchParams, useRouter, useSearchParams } from 'next/navigation';
import { OverlayScrollbarsComponent, OverlayScrollbarsComponentRef } from 'overlayscrollbars-react';
import 'overlayscrollbars/overlayscrollbars.css';

import { Book } from '@/types/book';
import { AppService, DeleteAction } from '@/types/system';
import { navigateToReader } from '@/utils/nav';
import { formatAuthors, formatTitle, getPrimaryLanguage } from '@/utils/book';
// import { listFormater } from '@/utils/book'; // Library imports paused.
import { eventDispatcher } from '@/utils/event';
// import { getFilename } from '@/utils/path'; // Library imports paused.
import { isWebAppPlatform } from '@/services/environment';

import { useEnv } from '@/context/EnvContext';
import { useThemeStore } from '@/store/themeStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useLibraryStore } from '@/store/libraryStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/hooks/useTheme';
import { useUICSS } from '@/hooks/useUICSS';
import { useScreenWakeLock } from '@/hooks/useScreenWakeLock';
// import { SelectedFile, useFileSelector } from '@/hooks/useFileSelector'; // Library imports paused.

import { BookMetadata } from '@/libs/document';
import { AboutWindow } from '@/components/AboutWindow';
import { StorageWindow, setStorageDialogVisible } from '@/components/StorageWindow';
import { BookDetailModal } from '@/components/metadata';
// import { useDragDropImport } from './hooks/useDragDropImport'; // Library imports paused.
import { useLibraryRefresh } from './hooks/useLibraryRefresh';
import { Toast } from '@/components/Toast';
import WelcomeModal from '@/components/WelcomeModal';
import { getTheme } from '@/app/shared/theme';
import Spinner from '@/components/Spinner';
import LibraryHeader from './components/LibraryHeader';
import Bookshelf from './components/Bookshelf';
import ReaderModal from './components/ReaderModal';
import useShortcuts from '@/hooks/useShortcuts';
// import DropIndicator from '@/components/DropIndicator'; // Library imports paused.
import SettingsDialog from '@/components/settings/SettingsDialog';
import { LIBRARY_TAB_NAME } from '@/utils/library-tab';
import { readPublishedReview } from '@/utils/published-review';
import { prepareBooksellerReader } from '@/services/booksellerReader';

const LibraryPageWithSearchParams = () => {
  const searchParams = useSearchParams();
  return <LibraryPageContent searchParams={searchParams} />;
};

const LibraryPageContent = ({ searchParams }: { searchParams: ReadonlyURLSearchParams | null }) => {
  const router = useRouter();
  const { envConfig, appService } = useEnv();
  const {
    ready: libraryLoaded,
    refresh: handleRefreshLibrary,
    cancel: cancelLibraryRefresh,
  } = useLibraryRefresh(envConfig);
  const {
    library: libraryBooks,
    isSyncing,
    syncProgress,
    updateBook,
    setLibrary,
    // getGroupName, // Used only by the retained Library import code.
    refreshGroups,
  } = useLibraryStore();
  // The Booksellers reading copy is hidden from the shelf, so it cannot make
  // Library count as nonempty after the last real book has been deleted.
  const hasLibraryBooks = libraryBooks.some(
    book => !book.deletedAt && book.hash !== '__bookseller_temp__',
  );
  const _ = useTranslation();
  // Library importing is paused; restore these commented hooks with the import controls.
  // const { selectFiles } = useFileSelector(appService, _);
  const { safeAreaInsets: insets, isRoundedWindow, themeMode } = useThemeStore();
  const { settings, setSettings, saveSettings } = useSettingsStore();
  const { isSettingsDialogOpen, setSettingsDialogOpen } = useSettingsStore();
  const [loading, setLoading] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [isSelectAll, setIsSelectAll] = useState(false);
  const [isSelectNone, setIsSelectNone] = useState(false);
  const [showDetailsBook, setShowDetailsBook] = useState<Book | null>(null);
  const [pendingNavigationBookIds, setPendingNavigationBookIds] = useState<string[] | null>(null);
  const [readerBookHash, setReaderBookHash] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const isInitiating = useRef(false);
  const reviewStarted = useRef(false);
  const pageMounted = useRef(false);


  const viewSettings = settings.globalViewSettings;

  // Theme for WelcomeModal
  const isDarkMode = themeMode === 'dark' || (themeMode === 'auto' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = getTheme(isDarkMode);
  const osRef = useRef<OverlayScrollbarsComponentRef>(null);
  const containerRef: React.MutableRefObject<HTMLDivElement | null> = useRef(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useTheme({ systemUIVisible: true, appThemeColor: 'base-200' });
  useUICSS();


  // const { isDragging } = useDragDropImport();
  useScreenWakeLock(settings.screenWakeLock);

  useShortcuts({
    onToggleFullscreen: async () => {
      // No Desktop - web-only app
    },
    onCloseWindow: async () => {
      // No Desktop - web-only app
    },
    onQuitApp: async () => {
      // No Desktop - web-only app
    },
    onOpenFontLayoutSettings: () => {
      setSettingsDialogOpen(true);
    },
    // Library importing is paused. Keep the shortcut code for restoring later.
    // onOpenBooks: () => {
    //   handleImportBooks();
    // },
  });

  // Also clears the Authors name when leaving Authors; future review reuses this Library tab.
  useEffect(() => {
    window.name = LIBRARY_TAB_NAME;
    pageMounted.current = true;
    return () => { pageMounted.current = false; };
  }, []);

  // One request per explicit Save EPUB to Library navigation. No polling or background tab watcher.
  useEffect(() => {
    if (!libraryLoaded || !appService || reviewStarted.current) return;
    const request = readPublishedReview(window.location.hash);
    if (!request) return;
    reviewStarted.current = true;
    const book = useLibraryStore.getState().library.find(book => book.hash === request.bookHash && !book.deletedAt);
    if (!book) {
      eventDispatcher.dispatch('toast', { message: 'The saved book is not in Library.', type: 'error' });
      return;
    }
    setLoading(true);
    void prepareBooksellerReader(appService, book, request.href)
      .then(hash => {
        if (!pageMounted.current) return;
        setReaderBookHash(hash);
        // A later Reload should return to the ordinary Library, not repeat this request.
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      })
      .catch(error => {
        console.error('Could not open the published Booksellers EPUB:', error);
        if (pageMounted.current) eventDispatcher.dispatch('toast', {
          message: 'Your book is saved. Please click its cover to open it.', type: 'error',
        });
      })
      .finally(() => { if (pageMounted.current) setLoading(false); });
  }, [libraryLoaded, appService]);

  // Prefetch other routes for offline support
  useEffect(() => {
    router.prefetch('/reader');
    router.prefetch('/authors');
  }, [router]);

  useEffect(() => {
    if (appService?.hasWindow) {
      const currentWebview = getCurrentWebview();
      const unlisten = currentWebview.listen('close-reader-window', async () => {
        handleRefreshLibrary();
      });
      return () => {
        unlisten.then((fn) => fn());
      };
    }
    return;
  }, [appService, handleRefreshLibrary]);

  /* Library importing is paused. Retain the file-event handler and subscription.
  const handleImportBookFiles = useCallback(async (event: CustomEvent) => {
    const selectedFiles: SelectedFile[] = event.detail.files;
    const groupId: string = event.detail.groupId || '';
    if (selectedFiles.length === 0) return;
    await importBooks(selectedFiles, groupId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    eventDispatcher.on('import-book-files', handleImportBookFiles);
    return () => {
      eventDispatcher.off('import-book-files', handleImportBookFiles);
    };
  }, [handleImportBookFiles]);
  */

  useEffect(() => {
    refreshGroups();
    if (!hasLibraryBooks) {
      handleSetSelectMode(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryBooks, hasLibraryBooks]);

  /* Library importing is paused. Retain the legacy Open With importer.
  const processOpenWithFiles = useCallback(
    async (appService: AppService, openWithFiles: string[], libraryBooks: Book[]) => {
      const settings = await appService.loadSettings();
      const bookIds: string[] = [];
      for (const file of openWithFiles) {
        console.log('Open with book:', file);
        try {
          const temp = appService.isMobile ? false : !settings.autoImportBooksOnOpen;
          const book = await appService.importBook(file, libraryBooks, true, true, false, temp);
          if (book) {
            bookIds.push(book.hash);
          }
        } catch (error) {
          console.log('Failed to import book:', file, error);
        }
      }
      setLibrary(libraryBooks);
      appService.saveLibraryBooks(libraryBooks);

      console.log('Opening books:', bookIds);
      if (bookIds.length > 0) {
        setPendingNavigationBookIds(bookIds);
        return true;
      }
      return false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  */

  const handleOpenLastBooks = async (
    appService: AppService,
    lastBookIds: string[],
    libraryBooks: Book[],
  ) => {
    if (lastBookIds.length === 0) return false;
    const bookIds: string[] = [];
    for (const bookId of lastBookIds) {
      const book = libraryBooks.find((b) => b.hash === bookId);
      if (book && (await appService.isBookAvailable(book))) {
        bookIds.push(book.hash);
      }
    }
    console.log('Opening last books:', bookIds);
    if (bookIds.length > 0) {
      setPendingNavigationBookIds(bookIds);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (pendingNavigationBookIds) {
      const bookIds = pendingNavigationBookIds;
      setPendingNavigationBookIds(null);
      if (bookIds.length > 0) {
        navigateToReader(router, bookIds);
      }
    }
  }, [pendingNavigationBookIds, appService, router]);

  useEffect(() => {
    if (isInitiating.current) return;
    isInitiating.current = true;
    let active = true;

    const loadingTimeout = setTimeout(() => setLoading(true), 300);
    const initLibrary = async () => {
      const snapshot = await handleRefreshLibrary();
      if (!active || !snapshot) return;
      const { appService, settings, library } = snapshot;
      let opened = false;
      // Library importing is paused:
      // opened = await handleOpenWithBooks(appService, library);
      if (active && !opened && settings.openLastBooks && !readPublishedReview(window.location.hash)) {
        opened = await handleOpenLastBooks(appService, settings.lastOpenBooks, library);
      }
    };

    /* Library importing is paused. Retain the Open With startup hookup.
    const handleOpenWithBooks = async (appService: AppService, library: Book[]) => {
      const openWithFiles = (await parseOpenWithFiles()) || [];

      if (openWithFiles.length > 0) {
        return await processOpenWithFiles(appService, openWithFiles, library);
      }
      return false;
    };
    */

    void initLibrary()
      .catch(error => console.error('Could not initialize Library:', error))
      .finally(() => {
        clearTimeout(loadingTimeout);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(loadingTimeout);
      cancelLibraryRefresh();
      isInitiating.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  /* Library importing is paused. Authors publishes through publishManuscript instead.
     Keep this implementation for restoring direct Library imports later.
  const importBooks = async (files: SelectedFile[], groupId?: string) => {
    setLoading(true);
    const { library } = useLibraryStore.getState();
    const failedImports: Array<{ filename: string; errorMessage: string }> = [];
    const errorMap: [string, string][] = [
      ['No chapters detected', _('No chapters detected')],
      ['Failed to parse EPUB', _('Failed to parse the EPUB file')],
      ['Unsupported format', _('This book format is not supported')],
      ['Failed to open file', _('Failed to open the book file')],
      ['Invalid or empty book file', _('The book file is empty')],
      ['Unsupported or corrupted book file', _('The book file is corrupted')],
      ['QuotaExceeded', _('Not enough storage space on device')],
    ];

    const processFile = async (selectedFile: SelectedFile) => {
      const file = selectedFile.file || selectedFile.path;
      if (!file) return;
      try {
        const book = await appService?.importBook(
          file,
          library,
          true,
          true,
          false,
          false,
          selectedFile.importSource,
        );
        if (book && groupId) {
          book.groupId = groupId;
          book.groupName = getGroupName(groupId);
          await updateBook(envConfig, book);
        }
      } catch (error) {
        const filename = typeof file === 'string' ? file : file.name;
        const baseFilename = getFilename(filename);
        const errorMessage =
          error instanceof Error
            ? errorMap.find(([str]) => error.message.includes(str))?.[1] || error.message
            : '';
        failedImports.push({ filename: baseFilename, errorMessage });
        console.error('Failed to import book:', filename, error);
      }
    };

    const concurrency = 4;
    for (let i = 0; i < files.length; i += concurrency) {
      const batch = files.slice(i, i + concurrency);
      await Promise.all(batch.map(processFile));
    }

    if (failedImports.length > 0) {
      const filenames = failedImports.map((f) => f.filename);
      const errorMessage = failedImports.find((f) => f.errorMessage)?.errorMessage || '';

      eventDispatcher.dispatch('toast', {
        message:
          _('Failed to import book(s): {{filenames}}', {
            filenames: listFormater(false).format(filenames),
          }) + (errorMessage ? `\n${errorMessage}` : ''),
        type: 'error',
      });
    }

    setLibrary([...library]);
    appService?.saveLibraryBooks(library);
    setLoading(false);
  };

  */

  const handleBookDownload = useCallback(
    async (_book: Book, _redownload = false) => {
      // Your Library disabled
      eventDispatcher.dispatch('toast', {
        type: 'info',
        message: _('Your Library is disabled'),
      });
      return false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appService],
  );

  const handleBookDelete = (deleteAction: DeleteAction) => {
    return async (book: Book, _syncBooks = true) => {
      const deletionMessages = {
        both: _('Book deleted: {{title}}', { title: book.title }),
        cloud: _('Deleted Your Library backup of the book: {{title}}', { title: book.title }),
        local: _('Deleted local copy of the book: {{title}}', { title: book.title }),
      };
      const deletionFailMessages = {
        both: _('Failed to delete book: {{title}}', { title: book.title }),
        cloud: _('Failed to delete Your Library backup of the book: {{title}}', { title: book.title }),
        local: _('Failed to delete local copy of the book: {{title}}', { title: book.title }),
      };
      try {
        await appService?.deleteBook(book, deleteAction);

        // Hard-delete: always remove book from library entirely
        const updatedLibrary = libraryBooks.filter((b) => b.hash !== book.hash);
        setLibrary(updatedLibrary);
        await appService?.saveLibraryBooks(updatedLibrary);

        eventDispatcher.dispatch('toast', {
          type: 'info',
          timeout: 2000,
          message: deletionMessages[deleteAction],
        });
        return true;
      } catch {
        eventDispatcher.dispatch('toast', {
          message: deletionFailMessages[deleteAction],
          type: 'error',
        });
        return false;
      }
    };
  };

  const handleUpdateMetadata = async (book: Book, metadata: BookMetadata) => {
    book.metadata = metadata;
    book.title = formatTitle(metadata.title);
    book.author = formatAuthors(metadata.author);
    book.primaryLanguage = getPrimaryLanguage(metadata.language);
    book.updatedAt = Date.now();
    if (metadata.coverImageBlobUrl || metadata.coverImageUrl || metadata.coverImageFile) {
      book.coverImageUrl = metadata.coverImageBlobUrl || metadata.coverImageUrl;
      try {
        await appService?.updateCoverImage(
          book,
          metadata.coverImageBlobUrl || metadata.coverImageUrl,
          metadata.coverImageFile,
        );
      } catch (error) {
        console.warn('Failed to update cover image:', error);
      }
    }
    if (isWebAppPlatform()) {
      // Clear HTTP cover image URL if cover is updated with a local file
      if (metadata.coverImageBlobUrl) {
        metadata.coverImageUrl = undefined;
      }
    } else {
      metadata.coverImageUrl = undefined;
    }
    metadata.coverImageBlobUrl = undefined;
    metadata.coverImageFile = undefined;
    await updateBook(envConfig, book);
  };

  const handleStorageClick = () => {
    setStorageDialogVisible(true);
  };

  /* Library importing is paused. Retain the EPUB file chooser.
  const handleImportBooks = () => {
    setIsSelectMode(false);
    selectFiles({ type: 'books', accept: '.epub', extensions: ['epub'], multiple: true }).then((result) => {
      if (result.error) {
        eventDispatcher.dispatch('toast', { message: result.error, type: 'error' });
        return;
      }
      if (result.files.length === 0) return;
      // Some system file choosers allow overriding the extension filter.
      // Reject that selection before importing anything.
      if (result.files.some((f) => !/\.epub$/i.test(f.file?.name || f.path || ''))) {
        eventDispatcher.dispatch('toast', { message: _('Please select .epub files only.'), type: 'warning' });
        return;
      }
      const groupId = searchParams?.get('group') || '';
      // Set import source for each file (use path for desktop, filename for web)
      const filesWithSource = result.files.map((f) => ({
        ...f,
        importSource: f.path || f.file?.name,
      }));
      importBooks(filesWithSource, groupId);
    });
  };

  */

  // A dropped book must not navigate this tab away from EE. File inputs in
  // settings or backup dialogs can still accept their own files normally.
  const preventFileNavigation = (event: React.DragEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('input[type="file"]')) return;
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  };

  const handleSetSelectMode = (selectMode: boolean) => {
    if (selectMode) return; // disabled: multi-select mode
    setIsSelectMode(selectMode);
    setIsSelectAll(false);
    setIsSelectNone(false);
  };

  const handleSelectAll = () => {
    setIsSelectAll(true);
    setIsSelectNone(false);
  };

  const handleDeselectAll = () => {
    setIsSelectNone(true);
    setIsSelectAll(false);
  };

  const handleShowDetailsBook = (book: Book) => {
    setShowDetailsBook(book);
  };

  const handleOpenReader = useCallback((bookHash: string) => {
    setReaderBookHash(bookHash);
  }, []);

  const handleReadEpubFromModal = useCallback((book: Book) => {
    setShowDetailsBook(null);
    handleOpenReader(book.hash);
  }, [handleOpenReader]);

  const handleCloseReader = useCallback(() => {
    setReaderBookHash(null);
    // Refresh library in case book progress changed
    handleRefreshLibrary();
  }, [handleRefreshLibrary]);

  if (!appService || !insets) {
    return <div className={clsx('h-[100vh]', !appService?.isLinuxApp && 'bg-base-200')} />;
  }

  const showBookshelf = libraryLoaded;

  return (
    <div
      ref={pageRef}
      aria-label='Your Library'
      onDragOver={preventFileNavigation}
      onDrop={preventFileNavigation}
      className={clsx(
        'library-page text-base-content flex h-[100vh] select-none flex-col overflow-hidden',
        viewSettings?.isEink ? 'bg-base-100' : 'bg-base-200',
        appService?.hasRoundedWindow && isRoundedWindow && 'window-border rounded-window',
      )}
    >
      <div
        className='top-0 z-40 w-full'
        role='banner'
        tabIndex={-1}
        aria-label={_('Library Header')}
      >
        {/* Library imports paused: restore onImportBooks={handleImportBooks} below if needed. */}
        <LibraryHeader
          isSelectMode={isSelectMode}
          isSelectAll={isSelectAll}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onToggleSelectMode={() => handleSetSelectMode(!isSelectMode)}
          onSelectAll={handleSelectAll}
          onDeselectAll={handleDeselectAll}
          onStorageClick={handleStorageClick}
        />
      </div>
      {(loading || isSyncing) && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <Spinner loading />
        </div>
      )}
      {showBookshelf &&
        (hasLibraryBooks ? (
          <OverlayScrollbarsComponent
            defer
            aria-label=''
            ref={osRef}
            className='flex-grow'
            options={{ scrollbars: { autoHide: 'scroll' } }}
            events={{
              initialized: (instance) => {
                const { content } = instance.elements();
                if (content) {
                  containerRef.current = content as HTMLDivElement;
                }
              },
            }}
          >
            <div
              // Library imports paused: className={clsx('scroll-container drop-zone flex-grow', isDragging && 'drag-over')}
              className='scroll-container flex-grow'
              style={{
                paddingTop: '0px',
                paddingRight: `${insets.right}px`,
                paddingBottom: `${insets.bottom}px`,
                paddingLeft: `${insets.left}px`,
              }}
            >
              <progress
                className={clsx(
                  'progress progress-success absolute left-0 right-0 top-[2px] z-30 h-1 transition-opacity duration-200',
                  isSyncing ? 'opacity-100' : 'opacity-0',
                )}
                value={syncProgress * 100}
                max='100'
              ></progress>
              {/* Library imports paused: <DropIndicator /> */}
              <Bookshelf
                libraryBooks={libraryBooks}
                isSelectMode={isSelectMode}
                isSelectAll={isSelectAll}
                isSelectNone={isSelectNone}
                searchQuery={searchQuery}
                handleBookDownload={handleBookDownload}
                handleBookDelete={handleBookDelete('local')}
                handleSetSelectMode={handleSetSelectMode}
                handleShowDetailsBook={handleShowDetailsBook}
                onOpenReader={handleOpenReader}
              />
            </div>
          </OverlayScrollbarsComponent>
        ) : (
          // Library imports paused: the empty shelf no longer acts as a drop-zone.
          <div className='hero h-screen items-center justify-center'>
            {/* <DropIndicator /> */}
            <div className='hero-content text-neutral-content text-center'>
              <div className='max-w-md'>
                <h1 className='mb-5 text-5xl font-bold'>{_('Your Library')}</h1>
                <p className='mb-5'>
                  {_(
                    'Open or write your book in Authors, then click Save EPUB to Library to read, review, and export it here.',
                  )}
                </p>
              </div>
            </div>
          </div>
        ))}
      {showDetailsBook && (
        <BookDetailModal
          isOpen={!!showDetailsBook}
          book={showDetailsBook}
          onClose={() => setShowDetailsBook(null)}
          handleBookDelete={handleBookDelete('local')}
          handleBookMetadataUpdate={handleUpdateMetadata}
          onReadEpub={handleReadEpubFromModal}
        />
      )}
      <AboutWindow />
      <StorageWindow />
      {isSettingsDialogOpen && <SettingsDialog bookKey={''} />}
      {settings.hideWelcomeModal === false && (
        <WelcomeModal
          isDarkMode={isDarkMode}
          theme={theme}
          onHideForever={() => {
            const newSettings = { ...settings, hideWelcomeModal: true };
            setSettings(newSettings);
            saveSettings(envConfig, newSettings);
          }}
        />
      )}
      <Toast />
      <ReaderModal
        bookHash={readerBookHash}
        onClose={handleCloseReader}
      />
    </div>
  );
};

const LibraryPage = () => {
  return (
    <Suspense fallback={<div className='h-[100vh]' />}>
      <LibraryPageWithSearchParams />
    </Suspense>
  );
};

export default LibraryPage;
