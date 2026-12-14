// epub-to-pdf.tsx
//
// Client-side epub → PDF using JSZip + book-pdf

import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet, pdf } from 'book-pdf';
import JSZip from 'jszip';
import { containsOnlyNavigation } from './epub-content';
import { subtitleText } from './title-page-fields';
// Font registration handled by book-pdf (EBGaramond is the only font)

export interface PdfOptions extends TitlePageText {
  title: string;
  subtitle?: string;       // printed on its own line under the title
  author: string;
  publisher?: string;      // e.g. "Slip the Trap"
  year?: string;           // e.g. "2026"
  copyrightHtml?: string;  // HTML from the epub's copyright.xhtml, or omit to skip
  includeToc?: boolean;    // default false
  includeChapterHeadings?: boolean; // default true
  includeIllustrations?: boolean; // default true
  sectionPages?: boolean; // 6x9 proof: lay out chapters independently, keeping global page numbers
}

// Passed as hyphenationCallback: every word is a single unbreakable
// syllable, so title page text never gets split with a hyphen
export const noHyphenation = (word: string): string[] => [word];

// ─── 1. Parse the epub's OPF to get spine-ordered XHTML paths ───

export async function getSpineItems(zip: JSZip): Promise<string[]> {
  // Find container.xml → rootfile path
  const containerXml = await zip.file('META-INF/container.xml')?.async('text');
  if (!containerXml) throw new Error('No container.xml found in epub');

  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfilePath =
    containerDoc.querySelector('rootfile')?.getAttribute('full-path') ?? '';

  if (!rootfilePath) throw new Error('No rootfile path in container.xml');

  // Parse the OPF
  const opfText = await zip.file(rootfilePath)?.async('text');
  if (!opfText) throw new Error(`Cannot read OPF at ${rootfilePath}`);

  const opfDoc = parser.parseFromString(opfText, 'application/xml');
  const opfDir = rootfilePath.includes('/')
    ? rootfilePath.substring(0, rootfilePath.lastIndexOf('/') + 1)
    : '';

  // Build manifest id → href map
  const manifest = new Map<string, string>();
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id') ?? '';
    const href = item.getAttribute('href') ?? '';
    manifest.set(id, href);
  });

  // Walk the spine in order
  const spineItems: string[] = [];
  opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
    const idref = ref.getAttribute('idref') ?? '';
    const href = manifest.get(idref);
    if (href) {
      const path = opfDir + href;
      // All PDF sizes share this list. EE's No Matter sections are private
      // author material; leave them in the EPUB, but never send them to print.
      if (!path.startsWith('OEBPS/nomatter/')) spineItems.push(path);
    }
  });

  return spineItems;
}

// ─── 2. Extract chapter HTML bodies and inline images as base64 ───

export interface ChapterData {
  title: string;
  html: string;
  id: string;         // anchor id for TOC links
}

// Paths that are typically front matter in epubs — we skip these
// since we generate our own title/copyright/toc pages
const FRONT_MATTER_PATTERNS = [
  /title[-_]?page/i,
  /cover/i,
  /copyright/i,
  /toc/i,
  /^contents\.x?html/i,
  /table[-_]?of[-_]?contents/i,
  /nav\.x?html/i,
  /frontmatter/i,
  /halftitle/i,
  /dedication/i,
];

function isFrontMatter(path: string): boolean {
  const filename = path.split('/').pop() ?? '';
  return FRONT_MATTER_PATTERNS.some((pat) => pat.test(filename));
}

const illustrationSelector = 'img, picture, svg';
const captionSelector = 'figcaption, .caption, .sticky-caption, .caption-text, .inline-image-caption';

function isContentsBlock(element: Element): boolean {
  return element.matches('[role~="doc-toc"], .contents-page, .toc-contents, nav#toc, div#table-of-contents')
    || !!element.getAttribute('epub:type')?.split(/\s+/).includes('toc');
}

// An imported contents page can have a chapter filename. Only the PDF generator
// should produce a TOC. Remove EPUB navigation without dropping nearby prose.
function removeEpubContents(body: Element): boolean {
  let removed = false;
  for (const element of body.querySelectorAll('nav, section, div, article, [role~="doc-toc"]')) {
    if (isContentsBlock(element)) {
      element.remove();
      removed = true;
    }
  }
  return removed;
}

function parsePrintChapter(xhtml: string): Element | null {
  const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
  const body = doc.querySelector('body');
  if (!body || isContentsBlock(body)) return null;

  const removedContents = removeEpubContents(body);
  const heading = body.querySelector('h1, h2')?.textContent?.trim() ?? '';
  const title = doc.querySelector('title')?.textContent?.trim() ?? '';
  const contentsLabel = /^(?:table\s+of\s+)?contents$/i;
  const text = body.textContent?.trim() ?? '';
  const hasImage = body.querySelector(illustrationSelector);
  if (!hasImage && removedContents && text === heading) return null;
  if (contentsLabel.test(title) || contentsLabel.test(heading)) {
    if ((!hasImage && text === heading) || containsOnlyNavigation(body.innerHTML)) return null;
  }
  if (!removedContents && text.length < 10 && !hasImage) return null;
  return body;
}

// Scan printable chapter markup, stopping at the first picture without decoding it.
export async function hasChapterIllustrations(zip: JSZip, spine: string[], signal?: AbortSignal): Promise<boolean> {
  for (const path of spine) {
    signal?.throwIfAborted();
    if (isFrontMatter(path)) continue;
    const xhtml = await zip.file(path)?.async('text');
    if (!xhtml || !/<(?:img|picture|svg)\b/i.test(xhtml)) continue;
    const body = parsePrintChapter(xhtml);
    if (!body) continue;
    for (const image of body.querySelectorAll('img[src], svg, picture')) {
      if (image.closest('.publisher-logo, .publisher-mark, .title-page, [role~="doc-cover"]')) continue;
      const section = image.closest('section, article, body');
      if (/\b(?:cover|titlepage|copyright-page)\b/.test(section?.getAttribute('epub:type') ?? '')) continue;
      if (image.localName !== 'img' || image.getAttribute('src')?.trim()) return true;
    }
  }
  return false;
}

// Work on the parsed chapter only, before decoding images or laying out pages.
function omitChapterIllustrations(body: Element) {
  for (const image of body.querySelectorAll(illustrationSelector)) {
    if (!body.contains(image)) continue;
    const frame = image.closest('figure, .visual, .sticky-img-wrap, .image-container, .inline-image');
    frame?.querySelectorAll(captionSelector).forEach(caption => caption.remove());

    // Remove empty wrappers (even a linked image), keeping any surrounding prose.
    let block = image;
    while (block.parentElement) {
      // Imported books can place the marked caption just after the image block.
      const caption = block.nextElementSibling;
      if (caption?.matches(captionSelector)) caption.remove();
      const parent = block.parentElement;
      if (parent === body || parent.textContent?.trim() || parent.querySelector('hr')) break;
      block = parent;
    }

    // A blank paragraph or break beside a standalone picture also occupies space.
    if (!block.parentElement?.matches('p, span, a, em, strong')) {
      for (const side of ['previousElementSibling', 'nextElementSibling'] as const) {
        let spacer = block[side];
        while (spacer?.matches('br, p') && !spacer.textContent?.trim() && !spacer.querySelector(`${illustrationSelector}, hr`)) {
          spacer.remove();
          spacer = block[side];
        }
      }
    }
    block.remove();
  }
}

export async function extractChapters(
  zip: JSZip,
  spinePaths: string[],
  checkpoint?: (completed: number, total: number) => Promise<void>,
  includeIllustrations = true,
): Promise<ChapterData[]> {
  const chapters: ChapterData[] = [];

  for (const path of spinePaths) {
    await checkpoint?.(spinePaths.indexOf(path), spinePaths.length);
    // Skip epub's own front matter — we generate ours
    if (isFrontMatter(path)) continue;

    const xhtml = await zip.file(path)?.async('text');
    if (!xhtml) continue;

    const body = parsePrintChapter(xhtml);
    if (!body) continue;

    if (!includeIllustrations && body.querySelector(illustrationSelector)) {
      omitChapterIllustrations(body);
      // An illustration-only section would otherwise create a blank page and TOC entry.
      const heading = body.querySelector('h1[data-ee-chapter-heading="true"]');
      if (body.textContent?.trim() === (heading?.textContent?.trim() ?? '') && !body.querySelector('hr')) continue;
    }

    // Convert relative image srcs to base64 data URIs
    const chapterDir = path.includes('/')
      ? path.substring(0, path.lastIndexOf('/') + 1)
      : '';

    const images = body.querySelectorAll('img');
    for (const img of Array.from(images)) {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:')) continue;

      const imgPath = chapterDir + src;
      const imgFile = zip.file(imgPath);
      if (imgFile) {
        const blob = await imgFile.async('base64');
        const ext = src.split('.').pop()?.toLowerCase() ?? 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
        img.setAttribute('src', `data:${mime};base64,${blob}`);
      }
    }

    // Flatten all <a> links to plain <span> for print compliance
    flattenLinksForPrint(body);

    // Use the separately stored chapter title for the PDF heading and contents.
    const titleEl = body.ownerDocument.querySelector('title') ?? body.querySelector('h1, h2');
    const chapterTitle = titleEl?.textContent?.trim() ?? `Chapter ${chapters.length + 1}`;

    const chapterId = `chapter-${chapters.length + 1}`;

    chapters.push({
      title: chapterTitle,
      html: body.innerHTML,
      id: chapterId,
    });
  }

  return chapters;
}

// ─── 2a. Extract copyright page HTML from the epub ───

export async function extractCopyrightHtml(
  zip: JSZip,
  spinePaths: string[]
): Promise<string | null> {
  for (const path of spinePaths) {
    const filename = path.split('/').pop() ?? '';
    if (!/copyright/i.test(filename)) continue;

    const xhtml = await zip.file(path)?.async('text');
    if (!xhtml) continue;

    const parser = new DOMParser();
    const doc = parser.parseFromString(xhtml, 'application/xhtml+xml');
    const body = doc.querySelector('body');
    if (!body) continue;

    removeEpubContents(body);
    const textContent = body.textContent?.trim() ?? '';
    if (textContent.length < 5) continue;

    // Flatten links for print (same treatment as chapters)
    flattenLinksForPrint(body);

    return body.innerHTML;
  }
  return null;
}

// ─── 2b. Resolve title page text (title, subtitle, publisher) ───

export interface TitlePageText {
  creditLines?: string[];
  logoDataUrl?: string;
  title: string;
  subtitle?: string;
  publisher?: string;
}

export async function resolveTitlePageText(
  zip: JSZip,
  spinePaths: string[],
  known: TitlePageText
): Promise<TitlePageText> {
  let subtitle = known.subtitle?.trim() || undefined;
  let publisher = known.publisher?.trim() || undefined;

  let creditLines: string[] | undefined;
  let logoDataUrl: string | undefined;
  const path = spinePaths.find(p => /title[-_]?page/i.test(p.split('/').pop() ?? ''));
  const xhtml = path && await zip.file(path)?.async('text');
  if (path && xhtml) {
    const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
    subtitle = subtitleText(doc.querySelector('.book-subtitle')) ?? subtitle;
    publisher ??= doc.querySelector('.book-publisher')?.textContent?.trim() || undefined;
    const credits = Array.from(doc.querySelectorAll('.book-author, .book-contributor'))
      .map(node => node.textContent?.trim() || '').filter(Boolean);
    if (credits.length) creditLines = credits;
    const src = doc.querySelector('img.publisher-logo')?.getAttribute('src');
    if (src) {
      const url = new URL(src, 'https://epub.invalid/' + path);
      const jpg = /\.jpe?g$/i.test(url.pathname);
      if (url.origin === 'https://epub.invalid' && (jpg || /\.png$/i.test(url.pathname))) {
        const encoded = await zip.file(decodeURIComponent(url.pathname.slice(1)))?.async('base64');
        if (encoded) logoDataUrl = `data:image/${jpg ? 'jpeg' : 'png'};base64,${encoded}`;
      }
    }
  }
  return { ...separateSubtitle(known.title, subtitle), publisher, creditLines, logoDataUrl };
}

/**
 * Keeps the subtitle off the title line. If the title already ends with
 * the subtitle after a separator ("Main: Sub", "Main - Sub", "Main — Sub"),
 * the subtitle is cut from the title so it prints only once, on its own line.
 * A colon in a title with no known subtitle is left alone.
 */
function separateSubtitle(title: string, subtitle?: string): { title: string; subtitle?: string } {
  const main = title.trim();
  if (!subtitle) return { title: main };
  if (main.toLowerCase() === subtitle.toLowerCase()) return { title: main };

  const escaped = subtitle.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = main.match(new RegExp(`^(.+?)\\s*[:\\-–—]\\s*${escaped}$`, 'i'));
  if (match?.[1]?.trim()) {
    return { title: match[1].trim(), subtitle };
  }
  return { title: main, subtitle };
}

// ─── 2c. Remove the chapter's opening heading ───

/**
 * Drops the first h1/h2 (the one extractChapters uses as the chapter title),
 * but only when nothing comes before it — a mid-chapter subheading stays.
 */
export function stripChapterHeading(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  const heading = root?.querySelector('h1, h2');
  if (!root || !heading) return html;

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node && node !== heading; node = walker.nextNode()) {
    const precedesWithContent =
      node.nodeType === Node.TEXT_NODE
        ? (node.textContent ?? '').trim() !== ''
        : (node as Element).tagName.toLowerCase() === 'img';
    if (precedesWithContent) return html;
  }

  heading.remove();
  return root.innerHTML;
}

// ─── 2d. Strip hyperlinks for print compliance ───

function flattenLinksForPrint(container: Element): void {
  const anchors = Array.from(container.querySelectorAll('a'));
  for (const a of anchors) {
    const href = a.getAttribute('href') ?? '';
    const text = a.textContent ?? '';
    const span = a.ownerDocument.createElement('span');
    if (href && !href.startsWith('#')) {
      span.textContent = `${text} (${href})`;
    } else {
      span.textContent = text;
    }
    a.replaceWith(span);
  }
}

// ─── 3. book-pdf styles ───

const PAGE_W = 432;  // 6" × 72
const PAGE_H = 648;  // 9" × 72
const PAD_X = 63;    // 0.875" — matches Vellum
const PAD_Y = 50;

const styles = StyleSheet.create({
  page: {
    paddingTop: PAD_Y,
    paddingBottom: PAD_Y,
    paddingLeft: PAD_X,
    paddingRight: PAD_X,
    fontFamily: 'EBGaramond',
    fontSize: 11,
    lineHeight: 1.4,
  },
  header: {
    position: 'absolute',
    top: 25,
    left: 63,
    right: 63,
    textAlign: 'center',
    color: 'grey',
    fontSize: 9,
  },
  pageNumber: {
    position: 'absolute',
    fontSize: 12,
    top: 618,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: 'grey',
  },
  // Title page
  bookTitle: {
    fontSize: 28,
    fontFamily: 'EBGaramond',
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 1.6,
  },
  bookSubtitle: {
    fontSize: 18,
    fontStyle: 'italic',
    textAlign: 'center',
    lineHeight: 1.4,
    marginTop: 12,
  },
  bookAuthor: {
    fontSize: 16,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  bookPublisher: {
    fontSize: 11,
    textAlign: 'center',
  },
  // Copyright page
  copyrightPage: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 60,
  },
  copyrightText: {
    fontSize: 9,
    lineHeight: 1.6,
    marginBottom: 4,
  },
  // TOC page
  tocPage: {
    paddingTop: 80,
  },
  tocHeading: {
    fontSize: 18,
    fontFamily: 'EBGaramond',
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 30,
  },
  tocItem: {
    fontSize: 11,
    marginBottom: 8,
  },
  // Content styles
  paragraph: {
    marginBottom: 10,
    textAlign: 'left',
  },
  h1: {
    fontSize: 18,
    fontFamily: 'EBGaramond',
    fontWeight: 'bold',
    marginTop: 20,
    marginBottom: 12,
  },
  h2: {
    fontSize: 15,
    fontFamily: 'EBGaramond',
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 10,
  },
  h3: {
    fontSize: 13,
    fontFamily: 'EBGaramond',
    fontWeight: 'bold',
    marginTop: 12,
    marginBottom: 8,
  },
  image: {
    width: PAGE_W - 2 * PAD_X,      // full text-block width
    maxHeight: PAGE_H - 2 * PAD_Y,  // never taller than the text block
    objectFit: 'contain',           // scale proportionally, never distort
    marginVertical: 15,
    alignSelf: 'center' as const,
  },
  sceneBreak: {
    textAlign: 'center',
    marginVertical: 15,
  },
  listItem: {
    marginBottom: 4,
    paddingLeft: 15,
  },
  blockquote: {
    paddingLeft: 20,
    fontStyle: 'italic',
    marginBottom: 10,
  },
});

// ─── 4. HTML-to-book-pdf converter ───

export let elementKeyCounter = 0;

export function resetElementKeyCounter() {
  elementKeyCounter = 0;
}

function nextKey(): string {
  return `el-${elementKeyCounter++}`;
}

/**
 * Converts an HTML string (from epub chapter content) into an array of
 * book-pdf elements. This is the core bridge between DOM-parsed epub
 * content and the book-pdf component tree.
 *
 * Key constraint: book-pdf's <Text> can nest other <Text> for inline
 * styling, but cannot contain <View> or <Image>. Block elements and
 * images must be at <View> level.
 */
function convertHtmlToElements(html: string): React.ReactNode[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstChild;
  if (!root) return [];
  return convertChildren(root);
}

function convertChildren(node: Node): React.ReactNode[] {
  const results: React.ReactNode[] = [];
  const children = Array.from(node.childNodes);
  for (const child of children) {
    const converted = convertNode(child);
    if (converted !== null) {
      results.push(converted);
    }
  }
  return results;
}

function convertNode(node: Node): React.ReactNode {
  // Text node
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (text.trim() === '') return null;
    return <Text key={nextKey()} style={styles.paragraph}>{text}</Text>;
  }

  // Element node
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  switch (tag) {
    case 'p': {
      const inlineContent = collectInlineContent(el);
      if (inlineContent.length === 0) return null;
      return <Text key={nextKey()} style={styles.paragraph}>{inlineContent}</Text>;
    }

    case 'h1':
      // The PDF prints EE's separate chapter title above the body when requested.
      if (el.getAttribute('data-ee-chapter-heading') === 'true') return null;
      return <Text key={nextKey()} style={styles.h1}>{el.textContent ?? ''}</Text>;

    case 'h2':
      return <Text key={nextKey()} style={styles.h2}>{el.textContent ?? ''}</Text>;

    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return <Text key={nextKey()} style={styles.h3}>{el.textContent ?? ''}</Text>;

    case 'img': {
      const src = el.getAttribute('src');
      if (!src) return null;
      // eslint-disable-next-line jsx-a11y/alt-text
      return <Image key={nextKey()} style={styles.image} src={src} />;
    }

    case 'hr':
      return (
        <View key={nextKey()} style={styles.sceneBreak}>
          <Text>* * *</Text>
        </View>
      );

    case 'br':
      return <Text key={nextKey()}>{'\n'}</Text>;

    case 'ul':
    case 'ol': {
      const items: React.ReactNode[] = [];
      let listIndex = 0;
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() === 'li') {
          listIndex++;
          const prefix = tag === 'ol' ? `${listIndex}. ` : '\u2022 ';
          items.push(
            <Text key={nextKey()} style={styles.listItem}>
              {prefix}{li.textContent ?? ''}
            </Text>
          );
        }
      }
      return <View key={nextKey()}>{items}</View>;
    }

    case 'blockquote': {
      const inlineContent = collectInlineContent(el);
      return (
        <View key={nextKey()} style={styles.blockquote}>
          <Text>{inlineContent}</Text>
        </View>
      );
    }

    case 'div':
    case 'section':
    case 'article':
    case 'aside':
    case 'figure':
    case 'figcaption':
    case 'nav':
    case 'main':
    case 'header':
    case 'footer': {
      // Block-level containers: recursively convert children
      const children = convertChildren(el);
      if (children.length === 0) return null;
      return <View key={nextKey()}>{children}</View>;
    }

    case 'em':
    case 'i':
      return <Text key={nextKey()} style={{ fontStyle: 'italic' }}>{el.textContent ?? ''}</Text>;

    case 'strong':
    case 'b':
      return <Text key={nextKey()} style={{ fontFamily: 'EBGaramond', fontWeight: 'bold' }}>{el.textContent ?? ''}</Text>;

    case 'span':
    case 'small':
    case 'sup':
    case 'sub':
    case 'u':
    case 'a':
      return <Text key={nextKey()}>{el.textContent ?? ''}</Text>;

    default: {
      // Unknown element: render children as fallback
      const children = convertChildren(el);
      if (children.length === 0) return null;
      if (children.length === 1) return children[0];
      return <View key={nextKey()}>{children}</View>;
    }
  }
}

/**
 * Collects inline content from an element, preserving bold/italic
 * as nested <Text> elements (which book-pdf supports for inline styling).
 */
function collectInlineContent(el: Element): React.ReactNode[] {
  const results: React.ReactNode[] = [];

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent ?? '';
      if (text) results.push(text);
      continue;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const childEl = child as Element;
    const childTag = childEl.tagName.toLowerCase();

    switch (childTag) {
      case 'em':
      case 'i':
        results.push(
          <Text key={nextKey()} style={{ fontStyle: 'italic' }}>{childEl.textContent ?? ''}</Text>
        );
        break;
      case 'strong':
      case 'b':
        results.push(
          <Text key={nextKey()} style={{ fontFamily: 'EBGaramond', fontWeight: 'bold' }}>{childEl.textContent ?? ''}</Text>
        );
        break;
      case 'br':
        results.push('\n');
        break;
      case 'img': {
        // Images can't be nested inside <Text>, so we skip them in inline context.
        // They'll be handled at block level if the parent is a block container.
        break;
      }
      default:
        // For any other inline-ish element, just grab text content
        results.push(childEl.textContent ?? '');
        break;
    }
  }

  return results;
}

/** Share the same title, byline and imprint placement across the print sizes. */
export function renderPdfTitlePage(
  options: PdfOptions,
  type: Pick<typeof styles, 'bookTitle' | 'bookSubtitle' | 'bookAuthor' | 'bookPublisher'>,
  printableHeight: number,
) {
  const [author, ...contributors] = options.creditLines?.length ? options.creditLines : [options.author];
  const contributorSize = Math.round(type.bookAuthor.fontSize * 0.9 * 2) / 2;
  return (
    <View style={{ minHeight: printableHeight, justifyContent: 'space-between', paddingTop: 18, paddingBottom: 8 }}>
      <View>
        <Text style={type.bookTitle} hyphenationCallback={noHyphenation}>{options.title}</Text>
        {options.subtitle && <Text style={type.bookSubtitle} hyphenationCallback={noHyphenation}>{options.subtitle}</Text>}
      </View>
      <View style={{ marginVertical: 14 }}>
        <Text style={type.bookAuthor} hyphenationCallback={noHyphenation}>{author}</Text>
        {contributors.map((line, i) => (
          <Text key={i} style={[type.bookAuthor, {
            fontSize: contributorSize,
            marginTop: i === 0 ? contributorSize * 3 : contributorSize * 0.6,
          }]} hyphenationCallback={noHyphenation}>{line}</Text>
        ))}
      </View>
      <View wrap={false}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF image primitive */}
        {options.logoDataUrl && <Image src={options.logoDataUrl} style={{ alignSelf: 'center', width: 72, height: 72, objectFit: 'contain' }} />}
        {options.publisher && (
          <Text style={[type.bookPublisher, { marginTop: options.logoDataUrl ? 4 : 0 }]} hyphenationCallback={noHyphenation}>{options.publisher}</Text>
        )}
      </View>
    </View>
  );
}

// ─── 5. BookDocument component ───

export const BookDocument: React.FC<{
  chapters: ChapterData[];
  options: PdfOptions;
  onRender?: (result: { _INTERNAL__LAYOUT__DATA_: { children: unknown[] } }) => void;
}> = ({ chapters, options, onRender }) => {
  const includeToc = options.includeToc === true;
  const includeChapterHeadings = options.includeChapterHeadings !== false;

  const content = (
      <Page size={[PAGE_W, PAGE_H]} style={styles.page}>
        {/* Running header: hidden on first few pages */}
        <Text style={styles.header} fixed hyphenationCallback={noHyphenation} render={({ pageNumber }: { pageNumber: number }) => {
          if (pageNumber <= 3) return '';
          return pageNumber % 2 === 0 ? options.author : options.title;
        }} />

        {/* Title Page — title, subtitle, author, publisher are never hyphenated */}
        {renderPdfTitlePage(options, styles, PAGE_H - 2 * PAD_Y)}

        {/* Copyright Page — only if the epub has one */}
        {options.copyrightHtml && (
          <View break style={styles.copyrightPage}>
            {convertHtmlToElements(options.copyrightHtml)}
          </View>
        )}

        {/* Table of Contents */}
        {includeToc && (
          <View break style={styles.tocPage}>
            <Text style={styles.tocHeading}>Contents</Text>
            {chapters.map((ch, i) => (
              <Text key={i} style={styles.tocItem}>{ch.title}</Text>
            ))}
          </View>
        )}

        {/* Chapters — each starts on a new page */}
        {chapters.map((ch) => (
          <View break key={ch.id}>
            {includeChapterHeadings && <Text style={styles.h1}>{ch.title}</Text>}
            {convertHtmlToElements(includeChapterHeadings ? ch.html : stripChapterHeading(ch.html))}
          </View>
        ))}

        {/* Page numbers: hidden on page 1 */}
        <Text style={styles.pageNumber} fixed render={({ pageNumber }: { pageNumber: number }) => {
          if (pageNumber === 1) return '';
          return String(pageNumber);
        }} />
      </Page>
  );

  if (!options.sectionPages) return <Document onRender={onRender}>{content}</Document>;

  // These View sections already began on new pages. Making them independent
  // input pages avoids repeatedly laying out all remaining chapters on each split.
  const children = React.Children.toArray(content.props.children).filter(React.isValidElement);
  const header = children[0];
  const footer = children[children.length - 1];
  return (
    <Document title={options.title} author={options.author} onRender={onRender}>
      {children.slice(1, -1).map((section, index) => (
        <Page key={index} size={[PAGE_W, PAGE_H]} style={styles.page}>
          {header}
          {React.cloneElement(section as React.ReactElement<{ break?: boolean }>, { break: false })}
          {footer}
        </Page>
      ))}
    </Document>
  );
};

// ─── 6. Public API: the one function your icon calls ───

export async function generatePdfFromEpub(
  epubData: ArrayBuffer,
  options: PdfOptions
): Promise<void> {
  // Reset key counter for each generation
  resetElementKeyCounter();

  const zip = await JSZip.loadAsync(epubData);
  const spinePaths = await getSpineItems(zip);
  options = { ...options, ...await resolveTitlePageText(zip, spinePaths, options) };
  const chapters = await extractChapters(zip, spinePaths, undefined, options.includeIllustrations);

  if (chapters.length === 0) {
    throw new Error('No chapter content found in epub');
  }

  // Generate PDF blob entirely client-side
  const blob = await pdf(<BookDocument chapters={chapters} options={options} />).toBlob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
}
