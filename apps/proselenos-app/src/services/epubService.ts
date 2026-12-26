// services/epubService.ts
// Client-side epub parsing service
//
// XHTML-Native: Returns raw XHTML from EPUB, no conversion during import.
// PlateJS conversion happens only when editor loads a section.

import JSZip from 'jszip';
import { subtitleText, type Contributor } from '@/lib/title-page-fields';
import { extractEpubBody, containsOnlyNavigation, rewriteResourceReferences } from '@/lib/epub-content';
import { ElementType, normalizeElementType } from '@/app/authors/elementTypes';
import type { SceneCraftConfig } from '@/services/manuscriptStorage';

// XHTML-Native: Section now stores raw XHTML as single source of truth
export interface ParsedSection {
  sourceHref?: string;
  id: string;
  title: string;
  href: string;
  xhtml: string;             // Raw XHTML from EPUB (single source of truth)
  type?: ElementType;
  sceneCraftConfig?: SceneCraftConfig;  // SceneCraft immersive scene config
}

export interface ParsedEpub {
  title: string;
  author: string;
  language: string;
  publisher?: string;
  subtitle?: string;
  contributors?: Contributor[];
  publisherLogo?: string;
  paperbackBlurb?: string;
  rights?: string;
  coverImage: Blob | null;
  sections: ParsedSection[];
  images?: Array<{filename: string, blob: Blob}>;  // Inline images (not cover), optional for backwards compatibility
  audios?: Array<{filename: string, blob: Blob}>;  // Audio files (ambient, dialogue clips)
}

/**
 * Infer section type from title for formatting support.
 * Only structural/metadata sections are non-chapters.
 * Note: 'cover' is no longer a section type - cover is handled via Menu > Cover
 */
function inferSectionType(title: string): ElementType {
  const lowerTitle = title.toLowerCase();

  // Only truly structural/metadata sections are non-chapters
  // (these don't need markdown formatting)
  if (lowerTitle === 'cover') return 'cover';
  if (lowerTitle === 'title page') return 'title-page';
  if (lowerTitle === 'copyright' || lowerTitle === 'copyright page') return 'copyright';
  if (lowerTitle === 'table of contents' || lowerTitle === 'contents') return 'table-of-contents';
  if (lowerTitle.includes('about the author')) return 'about-the-author';
  if (lowerTitle.includes('also by')) return 'also-by';

  // Everything else is author-written content that should support formatting:
  // - Chapters, Prologue, Epilogue, Introduction, Preface, Afterword,
  //   Acknowledgments, Dedication, etc.
  return 'chapter';
}

/**
 * Parse an epub file and extract its content as plain text sections.
 */
export async function parseEpub(file: File): Promise<ParsedEpub> {
  // Load the zip
  const zip = await JSZip.loadAsync(file);

  // Step 1: Find the rootfile path from container.xml
  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  if (!containerXml) {
    throw new Error('Invalid epub: missing META-INF/container.xml');
  }

  const rootfilePath = parseRootfilePath(containerXml);
  if (!rootfilePath) {
    throw new Error('Invalid epub: could not find rootfile path');
  }

  // Get the base directory (e.g., "OEBPS/" from "OEBPS/content.opf")
  const baseDir = rootfilePath.substring(0, rootfilePath.lastIndexOf('/') + 1);

  // Step 2: Parse content.opf
  const contentOpf = await zip.file(rootfilePath)?.async('string');
  if (!contentOpf) {
    throw new Error(`Invalid epub: missing ${rootfilePath}`);
  }

  const { title, author, contributors, language, publisher, rights, subtitle: opfSubtitle, manifest, spine, coverImageId } = parseContentOpf(contentOpf);

  // Extract SceneCraft meta.json if present (embedded by generateEPUB)
  let sceneCraftMeta: { paperbackBlurb?: unknown; sections: Array<{ id: string; title: string; type?: string; sceneCraftConfig?: SceneCraftConfig }> } | null = null;
  const metaJsonFile = zip.file('OEBPS/meta.json');
  if (metaJsonFile) {
    try {
      const metaStr = await metaJsonFile.async('string');
      sceneCraftMeta = JSON.parse(metaStr);
    } catch {
      console.warn('Failed to parse OEBPS/meta.json');
    }
  }

  // Step 3: Extract cover image if present
  let coverImage: Blob | null = null;
  if (coverImageId) {
    const coverItem = manifest.get(coverImageId);
    if (coverItem) {
      const coverPath = baseDir + coverItem.href;
      const coverData = await zip.file(coverPath)?.async('blob');
      if (coverData) {
        // Create blob with correct media type
        coverImage = new Blob([coverData], { type: coverItem.mediaType });
      }
    }
  }

  // Step 3b: Extract inline images (all images except cover)
  const images: Array<{filename: string, blob: Blob}> = [];
  for (const [id, item] of manifest) {
    // Skip if not an image or if it's the cover
    if (!item.mediaType.startsWith('image/')) continue;
    if (id === coverImageId) continue;

    try {
      const imagePath = baseDir + item.href;
      const imageData = await zip.file(imagePath)?.async('blob');
      if (imageData) {
        // Extract just the filename from the href
        const filename = item.href.split('/').pop() || item.href;
        const blob = new Blob([imageData], { type: item.mediaType });
        images.push({ filename, blob });
      }
    } catch {
      // Skip images that fail to load
      console.warn(`Failed to extract image: ${item.href}`);
    }
  }

  // Step 3c: Extract audio files (ambient, dialogue clips)
  const audios: Array<{filename: string, blob: Blob}> = [];
  for (const [, item] of manifest) {
    if (!item.mediaType.startsWith('audio/')) continue;
    try {
      const audioPath = baseDir + item.href;
      const audioData = await zip.file(audioPath)?.async('blob');
      if (audioData) {
        const filename = item.href.split('/').pop() || item.href;
        const blob = new Blob([audioData], { type: item.mediaType });
        audios.push({ filename, blob });
      }
    } catch {
      console.warn(`Failed to extract audio: ${item.href}`);
    }
  }

  // Step 4: Find and parse TOC to get section titles
  // Look for TOC.xhtml, nav.xhtml, or toc.ncx
  const tocTitles = await parseToc(zip, baseDir, manifest);

  // Step 5: For each spine item, read the HTML and extract XHTML body
  // XHTML-Native: Keep raw XHTML, no conversion during import
  const sections: ParsedSection[] = [];

  // Notes/appendices can be linked XHTML resources outside the reading spine.
  // Keep them as No Matter rather than dropping their text and link targets.
  const spineIds = new Set(spine.map(item => item.idref));
  const contentItems = [...spine, ...Array.from(manifest.values())
    .filter(item => item.mediaType === 'application/xhtml+xml' && !spineIds.has(item.id) && !item.properties.split(/\s+/).includes('nav'))
    .map(item => ({ idref: item.id, linear: false }))];
  for (const spineItem of contentItems) {
    const manifestItem = manifest.get(spineItem.idref);
    if (!manifestItem) throw new Error(`Cannot load this EPUB: section "${spineItem.idref}" is missing from its manifest.`);

    const href = manifestItem.href;
    const fullPath = baseDir + href;

    // Read the HTML file
    const html = await (zip.file(fullPath) || zip.file(decodeURIComponent(fullPath)))?.async('string');
    if (html === undefined) throw new Error(`Cannot load the complete EPUB: "${href}" is missing.`);

    // XHTML-Native: Extract body content, keep as raw XHTML
    const xhtml = extractEpubBody(html);

    // Get title from TOC, or fall back to HTML <title> or generate one
    let sectionTitle = tocTitles.get(href) || '';
    if (!sectionTitle) {
      // Try to get from HTML <title>
      sectionTitle = extractHtmlTitle(html) || `Section ${sections.length + 1}`;
    }

    // If linear="no", this is No Matter content (non-linear in reading flow)
    // Otherwise, prefer type from meta.json (round-trip fidelity), fall back to inferSectionType
    let sectionType: ElementType;
    if (spineItem.linear === false) {
      sectionType = 'no-matter';
    } else {
      const metaMatch = sceneCraftMeta?.sections.find(
        m => m.id === spineItem.idref || m.title === sectionTitle
      );
      sectionType = metaMatch?.type
        ? normalizeElementType(metaMatch.type)
        : inferSectionType(sectionTitle);
    }
    // A TOC link may point into a document that also holds a title, credits,
    // or prose. Keep that entire document when Authors filters navigation.
    if (sectionType === 'table-of-contents' && !containsOnlyNavigation(xhtml)) sectionType = 'chapter';

    // Match SceneCraft config from meta.json by section id or title
    let sectionSceneCraft: SceneCraftConfig | undefined;
    if (sceneCraftMeta) {
      const match = sceneCraftMeta.sections.find(
        m => m.id === spineItem.idref || m.title === sectionTitle
      );
      if (match) {
        sectionSceneCraft = match.sceneCraftConfig;
        // Strip deprecated fields from old meta.json data
        if (sectionSceneCraft) {
          const raw = sectionSceneCraft as unknown as Record<string, unknown>;
          delete raw.voiceMode;
          delete raw.narrationFilename;
          delete raw.narrationVolume;
        }
      }
    }

    sections.push({
      id: spineItem.idref,
      title: sectionTitle,
      href: href,
      sourceHref: href,
      xhtml, // Keep all source headings, IDs, text, and inline spacing.
      type: sectionType,
      sceneCraftConfig: sectionSceneCraft,
    });
  }

  // Some EPUBs display the cover through an SVG/HTML document in the spine.
  // EE's separate cover.jpg cannot replace a reference to the original asset.
  const sourceCover = coverImageId ? manifest.get(coverImageId) : undefined;
  if (sourceCover && coverImage) {
    const originalName = decodeURIComponent(sourceCover.href.split('/').pop() || 'cover.jpg');
    let filename = `imported-${originalName}`;
    let suffix = 2;
    while (images.some(image => image.filename === filename)) filename = `imported-${suffix++}-${originalName}`;
    const resources = new Map([[sourceCover.href, `images/${filename}`]]);
    let referenced = false;
    for (const section of sections) {
      if (section.type === 'cover') continue; // Writer regenerates its own cover page.
      const updated = rewriteResourceReferences(section.xhtml, section.href, resources);
      if (updated !== section.xhtml) { section.xhtml = updated; referenced = true; }
    }
    if (referenced) images.push({ filename, blob: coverImage });
  }

  // Enforce first 2 sections: Title Page, Copyright (in that order)
  // These sections cannot be deleted or moved by the user
  // Note: Cover is handled via Menu > Cover, not as a section - filter out any cover sections
  const year = new Date().getFullYear();

  // Helper to find a section by id or title
  const findSection = (id: string, titleKeyword: string) =>
    sections.find(s => s.id === id || s.title.toLowerCase() === titleKeyword);

  // Extract existing protected sections (if any)
  const existingTitlePage = findSection('title-page', 'title page');
  const existingCopyright = findSection('copyright', 'copyright');

  // Remove existing protected sections and cover sections from their current positions
  // Cover sections are filtered out entirely - cover is handled via Menu > Cover
  const otherSections = sections.filter(s =>
    s !== existingTitlePage && s !== existingCopyright && s.type !== 'cover'
  );

  // Create Title Page section (use existing or create new)
  const titlePageSection: ParsedSection = existingTitlePage || {
    id: 'title-page',
    title: 'Title Page',
    href: 'title-page.xhtml',
    xhtml: `<h1>${escapeHtmlForParsedSection(title || 'Untitled')}</h1>\n<p>by ${escapeHtmlForParsedSection(author || 'Anonymous')}</p>`,
    type: 'title-page',
  };
  if (!titlePageSection.type) titlePageSection.type = 'title-page';

  // Create Copyright section (use existing or create new)
  const copyrightSection: ParsedSection = existingCopyright || {
    id: 'copyright',
    title: 'Copyright',
    href: 'copyright.xhtml',
    xhtml: `<p>Copyright © ${year} by ${escapeHtmlForParsedSection(author || 'Anonymous')}</p>\n<p>All rights reserved.</p>\n<p>No part of this book may be reproduced in any form or by any electronic or mechanical means, including information storage and retrieval systems, without written permission from the author, except for the use of brief quotations in a book review.</p>`,
    type: 'copyright',
  };
  if (!copyrightSection.type) copyrightSection.type = 'copyright';

  // Rebuild sections array with protected sections first (no cover section)
  const orderedSections = [titlePageSection, copyrightSection, ...otherSections];

  const page = new DOMParser().parseFromString(titlePageSection.xhtml, 'text/html');
  const subtitle = subtitleText(page.querySelector('.book-subtitle')) || opfSubtitle || undefined;
  const logoSrc = page.querySelector('img.publisher-logo')?.getAttribute('src');
  const publisherLogo = logoSrc && images.find(image =>
    'images/' + encodeURIComponent(image.filename) === logoSrc || 'images/' + image.filename === logoSrc)?.filename;

  return {
    title: title || 'Untitled',
    author: author || '',
    language: language || 'en',
    publisher: publisher || undefined,
    subtitle,
    contributors,
    publisherLogo: publisherLogo || undefined,
    paperbackBlurb: typeof sceneCraftMeta?.paperbackBlurb === 'string' ? sceneCraftMeta.paperbackBlurb : undefined,
    rights: rights || undefined,
    coverImage,
    sections: orderedSections,
    images,
    audios,
  };
}

/**
 * Parse the rootfile path from container.xml
 */
function parseRootfilePath(containerXml: string): string | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(containerXml, 'text/xml');

  // Find <rootfile> element
  const rootfile = doc.querySelector('rootfile');
  if (rootfile) {
    return rootfile.getAttribute('full-path');
  }

  return null;
}

/**
 * Parse content.opf to extract metadata, manifest, and spine
 */
function parseContentOpf(opfContent: string): {
  title: string;
  subtitle: string;
  contributors: Contributor[];
  author: string;
  language: string;
  publisher: string;
  rights: string;
  manifest: Map<string, { id: string; href: string; mediaType: string; properties: string }>;
  spine: { idref: string; linear: boolean }[];
  coverImageId: string | null;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(opfContent, 'text/xml');

  // Dublin Core prefixes are arbitrary (dc:, dcterms:, etc.); use the namespace
  // and local name, while retaining support for older unqualified metadata.
  const metadataEl = doc.getElementsByTagNameNS('*', 'metadata')[0];
  const metadataElements = Array.from(metadataEl?.children || []);
  const dcElements = (name: string) => {
    const matching = metadataElements.filter(el => el.localName === name);
    const qualified = matching.filter(el => el.namespaceURI === 'http://purl.org/dc/elements/1.1/');
    return qualified.length ? qualified : matching;
  };
  const text = (el: Element | undefined) => el?.textContent?.trim() || '';
  const titleType = (el: Element) => {
    const id = el.getAttribute('id');
    if (!id) return '';
    return text(metadataElements.find(meta =>
      meta.localName === 'meta' &&
      meta.getAttribute('property') === 'title-type' &&
      meta.getAttribute('refines') === `#${id}`,
    ));
  };
  const titles = dcElements('title');
  const mainTitle = titles.find(el => titleType(el) === 'main') ||
    titles.find(el => titleType(el) !== 'subtitle') || titles[0];
  const title = text(mainTitle);
  const subtitle = text(titles.find(el => titleType(el) === 'subtitle'));
  const creators = dcElements('creator');
  const rolesOf = (el: Element) => [
    el.getAttribute('opf:role'),
    ...metadataElements.filter(meta => el.id && meta.getAttribute('refines') === '#' + el.id &&
      meta.getAttribute('property') === 'role').map(text),
  ];
  const primary = creators.find(el => rolesOf(el).includes('aut')) ||
    creators.find(el => !rolesOf(el).includes('ill')) || creators[0];
  const author = text(primary);
  const people = new Set([...creators, ...dcElements('contributor')]);
  const contributors: Contributor[] = [];
  for (const person of metadataElements) {
    if (person === primary || !people.has(person) || !text(person)) continue;
    const roles = rolesOf(person);
    if (roles.includes('ill')) contributors.push({ role: 'illustrator', name: text(person) });
    else if (roles.includes('aut') || (creators.includes(person) && !roles.some(Boolean))) {
      contributors.push({ role: 'author', name: text(person) });
    }
  }
  const language = text(dcElements('language')[0]) || 'en';
  const publisher = text(dcElements('publisher')[0]);
  const rights = dcElements('rights').map(text).filter(Boolean).join('\n');

  // Extract manifest (including properties for cover-image detection)
  const manifest = new Map<string, { id: string; href: string; mediaType: string; properties: string }>();
  let coverImageId: string | null = null;

  const manifestItems = doc.querySelectorAll('manifest > item');
  manifestItems.forEach((item) => {
    const id = item.getAttribute('id') || '';
    const href = item.getAttribute('href') || '';
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    if (id && href) {
      manifest.set(id, { id, href, mediaType, properties });
      // Check for cover-image property (EPUB 3)
      if (properties.includes('cover-image')) {
        coverImageId = id;
      }
    }
  });

  // If no cover-image property found, look for EPUB 2 style meta cover
  if (!coverImageId) {
    const coverMeta = doc.querySelector('metadata > meta[name="cover"]');
    if (coverMeta) {
      coverImageId = coverMeta.getAttribute('content') || null;
    }
  }

  // Extract spine
  const spine: { idref: string; linear: boolean }[] = [];
  const spineItems = doc.querySelectorAll('spine > itemref');
  spineItems.forEach((item) => {
    const idref = item.getAttribute('idref') || '';
    const linear = item.getAttribute('linear') !== 'no';
    if (idref) {
      spine.push({ idref, linear });
    }
  });

  return { title, subtitle, author, contributors, language, publisher, rights, manifest, spine, coverImageId };
}

/**
 * Parse TOC to get section titles mapped to hrefs
 */
async function parseToc(
  zip: JSZip,
  baseDir: string,
  manifest: Map<string, { id: string; href: string; mediaType: string; properties: string }>
): Promise<Map<string, string>> {
  const tocTitles = new Map<string, string>();

  // Look for TOC file in manifest
  // Common IDs: "ncx", "toc", "nav", or files named "toc.ncx", "TOC.xhtml", "nav.xhtml"
  let tocHref: string | null = null;
  let tocType: 'ncx' | 'xhtml' = 'xhtml';

  // First, try to find nav/toc xhtml
  for (const [id, item] of manifest) {
    const lowerHref = item.href.toLowerCase();
    const lowerId = id.toLowerCase();
    if (
      lowerHref.includes('toc') && lowerHref.endsWith('.xhtml') ||
      lowerHref.includes('toc') && lowerHref.endsWith('.html') ||
      lowerHref.includes('nav') && lowerHref.endsWith('.xhtml') ||
      lowerId === 'toc' || lowerId === 'nav'
    ) {
      tocHref = item.href;
      tocType = 'xhtml';
      break;
    }
  }

  // If not found, try toc.ncx
  if (!tocHref) {
    for (const [id, item] of manifest) {
      if (item.href.toLowerCase().endsWith('.ncx') || id.toLowerCase() === 'ncx') {
        tocHref = item.href;
        tocType = 'ncx';
        break;
      }
    }
  }

  if (!tocHref) {
    return tocTitles;
  }

  const tocContent = await zip.file(baseDir + tocHref)?.async('string');
  if (!tocContent) {
    return tocTitles;
  }

  if (tocType === 'xhtml') {
    // Parse XHTML TOC
    const parser = new DOMParser();
    const doc = parser.parseFromString(tocContent, 'text/html');

    // Find the toc nav element (not landmarks or other navs)
    const tocNav = doc.querySelector('nav[epub\\:type="toc"], nav[role="doc-toc"]');
    // Get links from toc nav only, fallback to all links if no toc nav found
    const links = tocNav ? tocNav.querySelectorAll('a[href]') : doc.querySelectorAll('a[href]');
    links.forEach((link) => {
      let href = link.getAttribute('href') || '';
      const title = link.textContent?.trim() || '';

      // Remove fragment identifier (#...)
      if (href.includes('#')) {
        href = href.split('#')[0] ?? '';
      }

      // Handle relative paths (../Text/001.html -> Text/001.html)
      if (href.startsWith('../')) {
        href = href.substring(3);
      }

      if (href && title && !tocTitles.has(href)) {
        tocTitles.set(href, title);
      }
    });
  } else {
    // Parse NCX TOC
    const parser = new DOMParser();
    const doc = parser.parseFromString(tocContent, 'text/xml');

    const navPoints = doc.querySelectorAll('navPoint');
    navPoints.forEach((navPoint) => {
      const textEl = navPoint.querySelector('navLabel > text');
      const contentEl = navPoint.querySelector('content');

      const title = textEl?.textContent?.trim() || '';
      let href = contentEl?.getAttribute('src') || '';

      // Remove fragment identifier
      if (href.includes('#')) {
        href = href.split('#')[0] ?? '';
      }

      if (href && title && !tocTitles.has(href)) {
        tocTitles.set(href, title);
      }
    });
  }

  return tocTitles;
}

/**
 * Extract the <title> from an HTML document
 */
function extractHtmlTitle(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return doc.querySelector('title')?.textContent?.trim() || '';
}

/**
 * Escape HTML for use in ParsedSection XHTML
 */
function escapeHtmlForParsedSection(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
