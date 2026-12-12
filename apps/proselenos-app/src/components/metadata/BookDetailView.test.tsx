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
