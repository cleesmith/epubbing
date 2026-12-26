import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generateEpubFromWorkingCopy } from './epub-generator';
import { stripEpubForBookseller } from './bookseller-strip';
import { parseEpub } from '@/services/epubService';
import { getSpineItems, resolveTitlePageText } from './epub-to-pdf';
import { generateWebReadyZip } from './web-ready-generator';
import { subtitleText, titlePageContent } from './title-page-fields';

vi.mock('book-pdf', () => ({ StyleSheet: { create: (s: unknown) => s } }));

const logo = 'red-rabbit.png';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Hl0AAAAASUVORK5CYII=';
const image = new Blob([Uint8Array.from(atob(png), s => s.charCodeAt(0))], { type: 'image/png' });
const fields = {
  title: 'Book & Art', author: 'Scott Bradfield', publisher: 'Red Rabbit Books',
  subtitle: 'First line & more\nSecond <line>',
  contributors: [{ name: 'Clee Smith', role: 'illustrator' as const }, { name: 'A. Writer', role: 'author' as const }],
  publisherLogo: logo, sectionIds: [], language: 'en', coverImageId: null,
};
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xhtml+xml');

describe('Writer title page', () => {
  // jsdom's Blob lacks the browser arrayBuffer method used by the EPUB generator.
  const needsArrayBuffer = !Blob.prototype.arrayBuffer;
  beforeAll(() => {
    if (needsArrayBuffer) Object.defineProperty(Blob.prototype, 'arrayBuffer', {
      configurable: true,
      value(this: Blob) {
        return new Promise<ArrayBuffer>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.onerror = () => reject(reader.error);
          reader.readAsArrayBuffer(this);
        });
      },
    });
  });
  afterAll(() => { if (needsArrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer'); });

  it('round trips a blurb only in Authors metadata, outside every readable file', async () => {
    const paperbackBlurb = 'BackOnly917 & <cats> “Smuffin”\n\nOne more line.\n';
    const zip = await JSZip.loadAsync(await generateEpubFromWorkingCopy(
      { ...fields, paperbackBlurb }, [], null, [{ filename: logo, blob: image }],
    ));
    const meta = 'OEBPS/meta.json';
    const matchingFiles = async () => {
      const matches: string[] = [];
      for (const entry of Object.values(zip.files)) {
        if (!entry.dir && (await entry.async('string')).includes('BackOnly917')) matches.push(entry.name);
      }
      return matches;
    };
    expect(await matchingFiles()).toEqual([meta]);
    const read = async () => parseEpub(await zip.generateAsync({ type: 'uint8array' }) as unknown as File);
    expect((await read()).paperbackBlurb).toBe(paperbackBlurb);
    const proof = await resolveTitlePageText(zip, await getSpineItems(zip), { title: fields.title });
    expect(JSON.stringify(proof)).not.toContain('BackOnly917');
    await stripEpubForBookseller(zip);
    expect(zip.file(meta)).toBeNull();
    expect(await matchingFiles()).toEqual([]);
    expect((await read()).paperbackBlurb).toBeUndefined();
  });

  it.each(['Authors', 'Booksellers'])('round trips the %s edition including literal line breaks and print artwork', async edition => {
    const book = await generateEpubFromWorkingCopy(fields, [], null, [{ filename: logo, blob: image }]);
    const zip = await JSZip.loadAsync(book);
    if (edition === 'Booksellers') await stripEpubForBookseller(zip);
    const markup = xml(await zip.file('OEBPS/title-page.xhtml')!.async('string'));
    expect(markup.querySelector('parsererror')).toBeNull();
    expect(subtitleText(markup.querySelector('.book-subtitle'))).toBe(fields.subtitle);
    expect(markup.querySelectorAll('.book-subtitle br')).toHaveLength(1);
    expect(markup.querySelector('.publisher-logo')?.getAttribute('src')).toBe('images/' + logo);
    const opf = xml(await zip.file('OEBPS/content.opf')!.async('string'));
    expect(opf.getElementById('book-subtitle')?.textContent).toBe('First line & more Second <line>');
    expect(opf.querySelector('meta[refines="#credit-1"]')?.textContent).toBe('ill');
    const restored = await parseEpub(await zip.generateAsync({ type: 'uint8array' }) as unknown as File);
    expect(restored).toMatchObject({ subtitle: fields.subtitle, author: fields.author, contributors: fields.contributors, publisherLogo: logo });
    expect(await zip.file('OEBPS/images/' + logo)!.async('base64')).toBe(png);
    const print = await resolveTitlePageText(zip, await getSpineItems(zip), { title: fields.title, subtitle: 'First line & more Second <line>' });
    expect(print).toMatchObject({ subtitle: fields.subtitle, logoDataUrl: 'data:image/png;base64,' + png,
      creditLines: ['Written by Scott Bradfield', 'Illustrated by Clee Smith', 'Written by A. Writer'] });
    const republished = await JSZip.loadAsync(await generateEpubFromWorkingCopy({ ...fields, ...restored }, restored.sections.map(s => ({
      ...s, type: s.type || 'chapter',
    })), null, restored.images));
    const second = xml(await republished.file('OEBPS/title-page.xhtml')!.async('string'));
    expect(second.querySelectorAll('.publisher-logo')).toHaveLength(1);
    expect(second.querySelectorAll('.book-contributor')).toHaveLength(2);
    expect(subtitleText(second.querySelector('.book-subtitle'))).toBe(fields.subtitle);
  });

  it('keeps the primary author on a separate line when the first contributor is also an author', () => {
    const page = xml('<section>' + titlePageContent({ ...fields, contributors: [
      { name: 'Jo Reed', role: 'author' }, { name: 'Robin Hart', role: 'author' },
      { name: 'Clee Smith', role: 'illustrator' },
    ] }) + '</section>');
    expect(page.querySelector('.book-author')?.textContent).toBe('Written by Scott Bradfield');
    expect(Array.from(page.querySelectorAll('.book-contributor'), node => node.textContent))
      .toEqual(['Written by Jo Reed and Robin Hart', 'Illustrated by Clee Smith']);
  });

  it('preserves an intentional blank subtitle line when reopening an EPUB', () => {
    const subtitle = '\nFirst line\n\nSecond line\n';
    const page = xml('<p><br/>First line<br/><br/>Second line<br/></p>');
    expect(subtitleText(page.documentElement)).toBe(subtitle);
  });

  it('packs the logo and subtitle breaks for web reading and read-aloud', async () => {
    const result = await generateWebReadyZip({ ...fields, sections: [], images: [{ filename: logo, blob: image }] });
    const zip = await JSZip.loadAsync(result);
    for (const name of ['index.html', 'autoplay-via-edge.html']) {
      const path = Object.keys(zip.files).find(p => p.endsWith('/' + name))!;
      const html = new DOMParser().parseFromString(await zip.file(path)!.async('string'), 'text/html');
      expect(subtitleText(html.querySelector('.book-subtitle'))).toBe(fields.subtitle);
      expect(html.querySelector('.book-contributor')?.textContent).toBe('Illustrated by Clee Smith');
      const src = html.querySelector('.publisher-logo')!.getAttribute('src');
      expect(await zip.file(path.slice(0, path.lastIndexOf('/') + 1) + src)!.async('base64')).toBe(png);
    }
  });
});
