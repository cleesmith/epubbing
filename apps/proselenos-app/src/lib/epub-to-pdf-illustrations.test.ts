import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';
import { extractChapters, hasChapterIllustrations, resolveTitlePageText } from './epub-to-pdf';

vi.mock('book-pdf', () => ({ StyleSheet: { create: (style: unknown) => style } }));

const page = (body: string) => `<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Story</title></head><body>${body}</body></html>`;

it('excludes imported contents pages even with numbered filenames and preserves nearby chapter text', async () => {
  const zip = new JSZip();
  const contents = page(`<section><h1 data-ee-chapter-heading="true">Contents</h1>
    <div role="doc-toc"><h1>Contents</h1><img src="badge.png"/><a href="story.xhtml">Old listing</a>
    <p>Author’s Notes</p></div></section>`);
  zip.file('section-001.xhtml', contents);
  zip.file('section-002.xhtml', page('<h1>Table of Contents</h1><ol><li><a href="story.xhtml">Story</a></li></ol>'));
  zip.file('section-003.xhtml', page(`<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc">
    <a href="story.xhtml">Old listing</a></nav><p>Keep this opening paragraph.</p>`));
  zip.file('story.xhtml', page('<h1>Contents</h1><p>A story with this title stays in print.</p>'));
  const spine = Object.keys(zip.files);
  expect(await hasChapterIllustrations(zip, spine)).toBe(false);
  const chapters = await extractChapters(zip, spine);
  expect(chapters).toHaveLength(2);
  expect(chapters[0]!.html).toContain('Keep this opening paragraph.');
  expect(chapters[0]!.html).not.toContain('Old listing');
  expect(chapters[1]!.html).toContain('A story with this title stays in print.');
  expect(await zip.file('section-001.xhtml')!.async('text')).toBe(contents);
});

it('removes only the chapter artwork, its captions and empty space from the print copy', async () => {
  const zip = new JSZip();
  const source = page(`
    <section><h1 data-ee-chapter-heading="true">Story</h1>
      <p>First paragraph.</p><p><br/></p>
      <figure><img src="pic.png"/><figcaption>First caption</figcaption></figure>
      <p>&#160;</p><p><a href="pic.png"><img src="pic.png"/></a></p>
      <p class="caption-text">Linked picture caption</p>
      <div class="visual wide"><img src="pic.png"/><p class="caption">Wide caption</p></div>
      <div class="sticky-wrap">
        <div class="sticky-img-wrap"><label><img src="pic.png"/></label><p class="sticky-caption">Sticky caption</p></div>
        <div class="sticky-text"><p>Keep this story.</p></div>
      </div>
      <p>Keep <img src="data:image/png;base64,AA=="/><em>these</em> words.</p>
      <hr/><div class="audio-block"><p class="caption">Audio credit</p></div>
    </section>`);
  zip.file('story.xhtml', source);
  zip.file('pic.png', 'picture');
  zip.file('title-page.xhtml', page('<img class="publisher-logo" src="logo.png"/>'));
  zip.file('logo.png', 'logo');
  const readImage = vi.spyOn(zip.file('pic.png')!, 'async');
  const spine = ['title-page.xhtml', 'story.xhtml'];
  const chapters = await extractChapters(zip, spine, undefined, false);
  expect(readImage).not.toHaveBeenCalled();
  const body = new DOMParser().parseFromString(chapters[0]!.html, 'text/html').body;
  expect(body.querySelector('img, figure, br, a, .visual, .sticky-img-wrap')).toBeNull();
  expect(Array.from(body.querySelectorAll('p'), p => p.textContent)).toEqual([
    'First paragraph.', 'Keep this story.', 'Keep these words.', 'Audio credit',
  ]);
  expect(body.querySelector('em')?.textContent).toBe('these');
  expect(body.querySelector('hr')).toBeTruthy();
  const title = await resolveTitlePageText(zip, spine, { title: 'Story' });
  expect(title.logoDataUrl).toBe('data:image/png;base64,' + btoa('logo'));
  expect(await zip.file('story.xhtml')!.async('text')).toBe(source);
  const illustrated = await extractChapters(zip, spine);
  expect(illustrated[0]!.html).toContain('First caption');
  expect(illustrated[0]!.html).toContain('data:image/png;base64,' + btoa('picture'));
});

it('skips illustration-only pages and keeps even a single word beside an illustration', async () => {
  const zip = new JSZip();
  zip.file('plate.xhtml', page('<h1 data-ee-chapter-heading="true">Illustration</h1><figure><img src="a.png"/><figcaption>A portrait</figcaption></figure>'));
  zip.file('end.xhtml', page('<img src="b.png"/><p>Fin.</p>'));
  const chapters = await extractChapters(zip, ['plate.xhtml', 'end.xhtml'], undefined, false);
  expect(chapters).toHaveLength(1);
  expect(chapters[0]!.html).toContain('Fin.');
});
