import type JSZip from 'jszip';

// The export dialog returns null on Cancel. Reading and checking never prompt.
export type IllustrationChoice = boolean | (() => Promise<boolean | null>);

const artwork = 'picture, img, svg, object[type^="image/"]';
const captions = 'figcaption, .caption, .sticky-caption, .caption-text, .inline-image-caption';
const imageFile = /\.(?:png|jpe?g|gif|svg|webp|avif|bmp|tiff?)$/i;
const frontPage = /(?:^|\/)(?:cover|title-?page|copyright)\.x?html$/i;

function localPath(from: string, href: string | null) {
  if (!href || /^(?:[a-z]+:|#)/i.test(href)) return '';
  try {
    const url = new URL(href, 'https://epub.invalid/' + from);
    return url.origin === 'https://epub.invalid' ? decodeURIComponent(url.pathname.slice(1)) : '';
  } catch {
    return '';
  }
}

function chapterPictures(body: Element, path: string) {
  if (frontPage.test(path)) return [];
  return Array.from(body.querySelectorAll(artwork)).filter(image => {
    if (image.closest('.publisher-logo, .publisher-mark, .title-page, [role~="doc-cover"]')) return false;
    const types = image.closest('[epub\\:type]')?.getAttribute('epub:type') || '';
    return !/(^|\s)(cover|titlepage|copyright-page)(\s|$)/.test(types);
  });
}

function removePicture(image: Element, body: Element) {
  if (!body.contains(image)) return; // The entire <picture> or SVG was already removed.
  const frame = image.closest('figure, .visual, .sticky-img-wrap, .image-container, .inline-image');
  frame?.querySelectorAll(captions).forEach(caption => caption.remove());

  // Remove empty image wrappers without taking any surrounding story text or audio.
  let block = image;
  while (block.parentElement) {
    const next = block.nextElementSibling;
    if (next?.matches(captions)) next.remove();
    const parent = block.parentElement;
    if (parent === body || !parent.matches('p, div, a, span, figure, label, strong, em') ||
        parent.textContent?.trim() || parent.querySelector('audio, video, hr, table') ||
        Array.from(parent.querySelectorAll(artwork)).some(node => !block.contains(node))) break;
    block = parent;
  }
  if (!block.parentElement?.matches('p, span, em, strong, a')) {
    for (const side of ['previousElementSibling', 'nextElementSibling'] as const) {
      let spacer = block[side];
      while (spacer?.matches('br, p') && !spacer.textContent?.trim() &&
             !spacer.querySelector(artwork + ', audio, video, hr') && !spacer.id) {
        spacer.remove();
        spacer = block[side];
      }
    }
  }
  block.remove();
}

// Operate only on the disposable Booksellers copy after No Matter and Scenecraft
// have been stripped. No image data needs to be decompressed to make the choice.
export async function applyIllustrationChoice(
  zip: JSZip, choice: IllustrationChoice = true, signal?: AbortSignal,
): Promise<boolean> {
  if (choice === true) return true;
  const pages = Object.keys(zip.files).filter(path => /\.x?html$/i.test(path));
  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const keep = new Set<string>();
  const removedSvg = new Set<string>();
  const links: string[] = [];
  let decided = choice === false;

  for (const path of pages) {
    signal?.throwIfAborted();
    const xml = await zip.file(path)!.async('string');
    signal?.throwIfAborted();
    if (/<a\b[^>]*\bhref\s*=/i.test(xml)) links.push(path);
    if (!/<(?:img|picture|svg|object)\b/i.test(xml)) continue;
    const doc = parser.parseFromString(xml, 'application/xhtml+xml');
    const body = doc.querySelector('body');
    if (!body || doc.querySelector('parsererror')) {
      throw new Error('Unable to check illustrations in ' + path + '.');
    }
    const pictures = chapterPictures(body, path);
    if (pictures.length && !decided && typeof choice === 'function') {
      const include = await choice();
      if (include === null) throw new DOMException('Export cancelled', 'AbortError');
      if (include) return true;
      decided = true;
    }
    const hadSvg = body.querySelector('svg');
    for (const picture of pictures) removePicture(picture, body);
    if (hadSvg && !body.querySelector('svg')) removedSvg.add(path);
    if (pictures.length) zip.file(path, serializer.serializeToString(doc));

    // A picture may be shared with the cover or imprint. Keep the file if
    // the remaining markup still uses it, even under a different relative URL.
    for (const node of body.querySelectorAll('img, image, source, object')) {
      for (const attr of ['src', 'href', 'xlink:href', 'data']) {
        keep.add(localPath(path, node.getAttribute(attr)));
      }
      for (const src of node.getAttribute('srcset')?.split(',') ?? []) {
        keep.add(localPath(path, src.trim().split(/\s+/)[0] ?? ''));
      }
    }
  }
  if (!decided) return true; // No chapter illustrations. Export normally.

  const opfPath = Object.keys(zip.files).find(path => /\.opf$/i.test(path));
  if (!opfPath) throw new Error('The EPUB package document is missing.');
  const opf = parser.parseFromString(await zip.file(opfPath)!.async('string'), 'application/xml');
  if (!opf.querySelector('manifest') || opf.querySelector('parsererror')) {
    throw new Error('Could not read the EPUB manifest.');
  }
  const items = Array.from(opf.querySelectorAll('manifest > item'));
  const coverId = opf.querySelector('meta[name="cover"]')?.getAttribute('content');
  const assets = new Set(Object.keys(zip.files).filter(path => imageFile.test(path)));
  for (const item of items) {
    const path = localPath(opfPath, item.getAttribute('href'));
    if (item.matches('[properties~="cover-image"]') || (coverId && item.id === coverId)) keep.add(path);
    if (path && item.getAttribute('media-type')?.startsWith('image/')) assets.add(path);
  }
  for (const path of keep) assets.delete(path);

  const removed = new Set<string>();
  for (const item of items) {
    const path = localPath(opfPath, item.getAttribute('href'));
    if (removedSvg.has(path)) {
      const props = (item.getAttribute('properties') || '').split(/\s+/).filter(p => p && p !== 'svg');
      if (props.length) item.setAttribute('properties', props.join(' '));
      else item.removeAttribute('properties');
    }
    if (!assets.has(path)) continue;
    removed.add(item.id);
    item.remove();
  }
  for (const ref of opf.querySelectorAll('metadata [refines], spine itemref')) {
    const id = ref.getAttribute('idref') || ref.getAttribute('refines')?.slice(1);
    if (id && removed.has(id)) ref.remove();
  }
  zip.file(opfPath, serializer.serializeToString(opf));
  for (const path of assets) zip.remove(path);
  // EPUBCheck warns about an empty images folder when the book has a text cover.
  const folders = new Set(Array.from(assets, path => path.slice(0, path.lastIndexOf('/') + 1)));
  for (const folder of folders) {
    if (folder && zip.files[folder]?.dir &&
        !Object.keys(zip.files).some(name => name !== folder && name.startsWith(folder))) {
      zip.remove(folder);
    }
  }

  // Preserve the words of links that used to open a full-size illustration.
  for (const path of links) {
    signal?.throwIfAborted();
    const doc = parser.parseFromString(await zip.file(path)!.async('string'), 'application/xhtml+xml');
    let changed = false;
    for (const link of doc.querySelectorAll('a[href]')) {
      if (assets.has(localPath(path, link.getAttribute('href')))) {
        link.removeAttribute('href');
        changed = true;
      }
    }
    if (changed) zip.file(path, serializer.serializeToString(doc));
  }
  return false;
}
