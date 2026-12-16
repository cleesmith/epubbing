import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Book } from '@/types/book';
import type { BookMetadata } from '@/libs/document';
import BookDetailView from './BookDetailView';
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (text: string) => text }));
vi.mock('@/components/BookCover', () => ({ default: () => null }));
vi.mock('@/utils/book', () => ({ formatTitle: (text: string) => text, formatAuthors: (text: string) => text, formatDate: () => '', formatBytes: () => '', formatLanguage: () => '', formatPublisher: () => '' }));
afterEach(cleanup);
it('offers the 6x9 interior PDF and hides the 5x8 and paperback cover buttons', () => {
  const exportInterior = vi.fn();
  render(<BookDetailView book={{ title: 'A book', author: 'Clee Smith', hash: 'one', format: 'EPUB' } as Book} metadata={{} as BookMetadata} fileSize={null} onDownloadPdf5x8={vi.fn()} onPaperbackCover={vi.fn()} onDownloadPdf={exportInterior} />);
  expect(screen.queryByTitle('Export 5x8 inch PDF (KDP)')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Create 6x9 paperback cover PDF' })).toBeNull();
  fireEvent.click(screen.getByTitle('Export 6x9 inch PDF (KDP)'));
  expect(exportInterior).toHaveBeenCalledOnce();
});

it('shows the export stage and disables the icons only until the export finishes', () => {
  const props = { book: {title:'Book',format:'EPUB'} as Book, metadata: {} as BookMetadata, fileSize: null,
    onDownloadLocal: vi.fn(), onDownloadBookseller: vi.fn(), onCancelExport: vi.fn() };
  const { rerender } = render(<BookDetailView {...props} exporting="authors" exportStatus="Preparing your Authors EPUB…" />);
  expect(screen.getByRole('status').textContent).toBe('Preparing your Authors EPUB…');
  rerender(<BookDetailView {...props} exporting="authors" exportStatus="Packaging your Authors EPUB…" />);
  expect(screen.getByRole('status').textContent).toBe('Packaging your Authors EPUB…');
  const blue = screen.getByRole('button', { name: 'Export Authors EPUB' });
  const green = screen.getByRole('button', { name: 'Export Booksellers EPUB' });
  expect(blue.hasAttribute('disabled')).toBe(true);
  expect(green.hasAttribute('disabled')).toBe(true);
  fireEvent.click(blue);
  expect(props.onDownloadLocal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(props.onCancelExport).toHaveBeenCalledOnce();
  rerender(<BookDetailView {...props} />);
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.click(blue);
  expect(props.onDownloadLocal).toHaveBeenCalledOnce();
  expect(green.hasAttribute('disabled')).toBe(false);
});
