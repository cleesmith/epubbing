import React from 'react';
import JSZip from 'jszip';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Book } from '@/types/book';
import PdfOptionsDialog from './PdfOptionsDialog';

vi.mock('book-pdf', () => ({ StyleSheet: { create: (style: unknown) => style } }));
vi.mock('@/utils/book', () => ({ getLocalBookFilename: () => 'book.epub' }));
const openFile = vi.fn();
const envConfig = { getAppService: async () => ({ openFile }) };
vi.mock('@/context/EnvContext', () => ({ useEnv: () => ({ envConfig }) }));

async function bookOptions(illustrated: boolean) {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfile full-path="OEBPS/book.opf"/></container>');
  const ids = ['cover', 'title-page', 'nomatter/notes', 'section-001'];
  const items = ids.map(id => `<item id="${id}" href="${id}.xhtml"/>`).join('');
  const spine = ids.map(id => `<itemref idref="${id}"/>`).join('');
  zip.file('OEBPS/book.opf', `<package><manifest>${items}</manifest><spine>${spine}</spine></package>`);
  zip.file('OEBPS/cover.xhtml', '<html><body><img src="front.jpg"/></body></html>');
  zip.file('OEBPS/title-page.xhtml', '<html><body><img class="publisher-logo" src="logo.png"/></body></html>');
  zip.file('OEBPS/nomatter/notes.xhtml', '<html><body><img src="notes.png"/></body></html>');
  zip.file('OEBPS/section-001.xhtml', `<html><body><p>The opening paragraph.</p>${illustrated ? '<img src="art.jpg"/>' : ''}</body></html>`);
  openFile.mockResolvedValue({ arrayBuffer: () => zip.generateAsync({ type: 'arraybuffer' }) });
  return { book: { hash: 'one' } as Book, formatLabel: '6x9 inch PDF (KDP)', onCancel: vi.fn(), onCreate: vi.fn() };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('starts with headings and chapter pictures checked and contents unchecked on each export', async () => {
  const props = await bookOptions(true);
  const { rerender } = render(<PdfOptionsDialog {...props} isOpen />);
  const defaults = async () => {
    const pictures = await screen.findByLabelText<HTMLInputElement>('Include Illustrations');
    expect(pictures.checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Include Table of Contents').checked).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('Include Chapter Headings').checked).toBe(true);
  };
  await defaults();
  for (const checkbox of screen.getAllByRole('checkbox')) fireEvent.click(checkbox);
  fireEvent.click(screen.getByText('Create PDF'));
  expect(props.onCreate).toHaveBeenCalledWith(expect.objectContaining({
    includeToc: true, includeChapterHeadings: false, includeIllustrations: false,
  }));
  rerender(<PdfOptionsDialog {...props} isOpen={false} />);
  rerender(<PdfOptionsDialog {...props} isOpen />);
  await defaults();
});

it('hides the illustration option when only the cover, publisher logo and private notes have images', async () => {
  const props = await bookOptions(false);
  render(<PdfOptionsDialog {...props} isOpen />);
  const create = screen.getByRole<HTMLButtonElement>('button', { name: 'Create PDF' });
  await waitFor(() => expect(create.disabled).toBe(false));
  expect(screen.queryByLabelText('Include Illustrations')).toBeNull();
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  fireEvent.click(create);
  expect(props.onCreate).toHaveBeenCalledWith(expect.objectContaining({
    includeToc: false, includeChapterHeadings: true, includeIllustrations: false,
  }));
  expect(openFile).toHaveBeenCalledOnce();
});
