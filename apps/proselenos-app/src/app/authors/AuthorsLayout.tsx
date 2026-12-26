// app/authors/AuthorsLayout.tsx

'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useAutomaticCover } from './useAutomaticCover';
import { useAuthorsAutosave } from './useAuthorsAutosave';
import { createSavedTitlePage } from '@/lib/title-page-fields';
import { EPUB_COVER_PIXELS, inspectEpubCover, matchesEpubCoverSize } from '@/lib/epub-cover-size';
import { ThemeConfig } from '../shared/theme';
import { showAlert, showConfirm } from '../shared/alerts';
import AuthorsHeader from './AuthorsHeader';
import ChapterSidebar from './ChapterSidebar';
import EpubCoverUploadModal from './EpubCoverUploadModal';
import EditorPanel, { EditorPanelRef } from './EditorPanel';
import { ElementType, getDefaultTitle, PROTECTED_SECTION_IDS, PROTECTED_SECTION_COUNT, getSectionNumber, isFloatingType } from './elementTypes';

// Treat 'section', undefined, and floating types as 'chapter' for boundary checks
// This ensures items that render in the Chapters area behave as chapters
// Matches sidebar behavior where floating types (section 0) go to Chapters
function getEffectiveSectionNumber(type: ElementType | undefined): number {
  if (!type || type === 'section') return 4; // Treat as chapter
  const num = getSectionNumber(type);
  return num === 0 ? 4 : num; // Floating types also go to Chapters
}

// Reorder sections array to match visual grouping (Required, Front Matter, Introductory, Chapters, Back Matter)
// This ensures array neighbors match visual neighbors for move up/down
function reorderSectionsByVisualGroup<T extends { type?: ElementType }>(sections: T[]): T[] {
  const required = sections.slice(0, PROTECTED_SECTION_COUNT);
  const rest = sections.slice(PROTECTED_SECTION_COUNT);

  const groups = new Map<number, T[]>();
  for (const s of rest) {
    // Extra imported front pages must not disappear because their type is
    // normally reserved for the first two protected sections.
    const num = Math.max(2, getEffectiveSectionNumber(s.type));
    if (!groups.has(num)) groups.set(num, []);
    groups.get(num)!.push(s);
  }

  // Return in visual order: Required, Front Matter (2), Introductory (3), Chapters (4), Back Matter (5), No Matter (6)
  return [
    ...required,
    ...(groups.get(2) || []),
    ...(groups.get(3) || []),
    ...(groups.get(4) || []),
    ...(groups.get(5) || []),
    ...(groups.get(6) || []),
  ];
}
import TitlePagePanel, { BookMetadata } from './TitlePagePanel';
import { parseEpub, ParsedEpub } from '@/services/epubService';
import { parseDocx } from '@/services/docxService';
import { parseManuscriptFile, exportManuscriptText } from '@/services/manuscriptTextService';
import { parsePdf } from '@/lib/pdfToPages';
import { countWords } from '@/services/htmlExtractor';
import {
  loadFullWorkingCopy,
  rememberWorkingSection,
  startingWorkingSection,
  saveFullWorkingCopy,
  saveImportedImages,
  replaceTextWorkingCopy,
  deleteSection,
  saveWorkingCopyMeta,
  saveSectionEdits,
  saveSectionOrder,
  updateWorkingCopyImageIds,
  loadWorkingCopyMeta,
  clearWorkingCopy,
  saveSection,
  saveManuscriptCover,
  AUTO_COVER_ID,
  loadManuscriptMeta,
  saveManuscriptMeta,
  WorkingCopyMeta,
  saveManuscriptImage,
  getPublisherLogo,
  deleteManuscriptImage,
  getAllManuscriptImages,
  saveManuscriptAudio,
  deleteManuscriptAudio,
  getAllManuscriptAudios,
  getManuscriptAudio,
  SceneCraftConfig,
} from '@/services/manuscriptStorage';
import { generateEpubFromWorkingCopy } from '@/lib/epub-generator';
import { exportWorkspaceToDocx } from '@/lib/workspace-to-docx';
import { exportWorkspaceToFountain } from '@/lib/fountain-generator';
import { xhtmlToPlainText } from '@/lib/plateXhtml';
import environmentConfig from '@/services/environment';
import { publishManuscript } from '@/services/publishManuscript';
import { reserveLibraryReview } from '@/utils/library-tab';
import { publishedReviewFragment } from '@/utils/published-review';

// Helper to escape HTML for XHTML storage
function escapeHtmlForLayout(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface AuthorsLayoutProps {
  theme: ThemeConfig;
  isDarkMode: boolean;
  onThemeToggle: () => void;
  onAboutClick: () => void;
  onStorageClick: () => void;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  onCoverClick: () => void;
  onXrayClick?: () => void;
  onLoadFromLibraryClick: () => void;
  // Working Copy refresh props
  refreshKey?: number;
}

export default function AuthorsLayout({
  theme,
  isDarkMode,
  onThemeToggle,
  onAboutClick,
  onStorageClick,
  sidebarVisible,
  onToggleSidebar,
  onCoverClick,
  onXrayClick,
  onLoadFromLibraryClick,
  // Working Copy refresh props
  refreshKey,
}: AuthorsLayoutProps) {
  // Epub state
  const [epub, updateEpub] = useState<ParsedEpub | null>(null);
  const epubRef = useRef<ParsedEpub | null>(null);
  const setEpub = useCallback((next: ParsedEpub | null | ((current: ParsedEpub | null) => ParsedEpub | null)) => {
    epubRef.current = typeof next === 'function' ? next(epubRef.current) : next;
    updateEpub(epubRef.current);
  }, []);
  const [editorGeneration, setEditorGeneration] = useState(0);
  const [coverNotice, setCoverNotice] = useState('');
  const replaceEpub = useCallback(async (next: ParsedEpub, { checkCover = false } = {}) => {
    const metadata = await loadWorkingCopyMeta();
    setBookMeta(metadata);
    setEpub(next);
    setSelectedSectionId(startingWorkingSection(next.sections));
    setEditorGeneration(generation => generation + 1);
    setCoverNotice('');
    // Only check a newly opened EPUB. Never delay editing or interrupt a restored session.
    const cover = next.coverImage;
    if (checkCover && cover) {
      void inspectEpubCover(cover).then(info => {
        if (epubRef.current?.coverImage === cover && !matchesEpubCoverSize(info)) {
          setCoverNotice(`Your EPUB keeps its original ${info.width} × ${info.height} px cover.`);
        }
      }).catch(() => {
        if (epubRef.current?.coverImage === cover) {
          setCoverNotice('Writer kept the original cover but could not read its dimensions.');
        }
      });
    }
  }, [setEpub]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const selectWorkingSection = useCallback((sectionId: string | null) => {
    setSelectedSectionId(sectionId);
    rememberWorkingSection(sectionId);
  }, []);
  const [bookMeta, setBookMeta] = useState<WorkingCopyMeta | null>(null);
  const publishingRef = useRef(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showCoverUpload, setShowCoverUpload] = useState(false);
  const [writingMode, setWritingMode] = useState(false);

  // A newly selected/reloaded chapter always opens with the full controls.
  useEffect(() => {
    setWritingMode(false);
  }, [selectedSectionId, refreshKey]);

  const { autosave, pending: hasUnsavedChanges, error: autosaveError } = useAuthorsAutosave();
  const ensureSaved = useCallback(async () => {
    try { await autosave.flush(); return true; }
    catch { return false; } // Keep the editor open; the persistent inline message explains why.
  }, [autosave]);
  const applyAutomaticCover = useCallback((image: Blob) => {
    setBookMeta(current => current ? { ...current, coverImageId: AUTO_COVER_ID } : current);
    setEpub(current => current ? { ...current, coverImage: image } : current);
  }, [setEpub]);
  const { status: coverStatus, finishCover } = useAutomaticCover(
    epub ? bookMeta : null, !!epub?.coverImage, editorGeneration, ensureSaved, applyAutomaticCover,
  );
  const afterSaved = useCallback(async (action: () => void) => {
    if (await ensureSaved()) action();
  }, [ensureSaved]);
  const selectionRequest = useRef(0);
  const handleSelectSection = useCallback(async (sectionId: string) => {
    const request = ++selectionRequest.current;
    if (!(await ensureSaved()) || request !== selectionRequest.current) return false;
    selectWorkingSection(sectionId);
    return true;
  }, [ensureSaved, selectWorkingSection]);

  // Editor panel ref (used by full-text search to scroll to matches)
  const editorPanelRef = useRef<EditorPanelRef>(null);

  // Full-text search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ sectionId: string; sectionTitle: string; matchIndex: number; matchText: string; contextBefore: string; contextAfter: string }[]>([]);
  const [currentSearchIndex, setCurrentSearchIndex] = useState(0);
  const [searchActive, setSearchActive] = useState(false);
  const [sectionsWithMatches, setSectionsWithMatches] = useState<Set<string>>(new Set());

  // Inline images state
  const [manuscriptImages, setManuscriptImages] = useState<Array<{filename: string, blob: Blob}>>([]);
  const [imageUrls, setImageUrls] = useState<Array<{filename: string, url: string}>>([]);

  // Audio files state (for Visual Narrative)
  const [manuscriptAudios, setManuscriptAudios] = useState<Array<{filename: string, blob: Blob}>>([]);

  // (wallpaper-chapter system removed — SceneCraft handles immersive backgrounds)

  // Computed values
  // XHTML-Native: Extract plain text from XHTML for word counts
  const selectedSection = epub?.sections.find((s) => s.id === selectedSectionId);
  const wordCounts = useRef(new Map<string, { xhtml: string; words: number }>());
  const sectionCounts = (epub?.sections ?? []).map(section => {
    const cached = wordCounts.current.get(section.id);
    if (cached?.xhtml === section.xhtml) return cached.words;
    const words = countWords(xhtmlToPlainText(section.xhtml || ''));
    wordCounts.current.set(section.id, { xhtml: section.xhtml, words });
    return words;
  });
  const totalWordCount = sectionCounts.reduce((sum, words) => sum + words, 0);
  const sectionWordCount = selectedSectionId ? wordCounts.current.get(selectedSectionId)?.words ?? 0 : 0;

  // Navigation computed values
  const currentSectionIndex = epub?.sections.findIndex((s) => s.id === selectedSectionId) ?? -1;
  const hasPrevSection = currentSectionIndex > 0;
  const hasNextSection = epub ? currentSectionIndex < epub.sections.length - 1 : false;

  // Check if current section is Title Page
  const isTitlePage = selectedSection?.type === 'title-page' || selectedSection?.id === 'title-page';

  // Full-text search: perform search across all sections
  // XHTML-Native: Search in plain text extracted from XHTML
  const performSearch = useCallback((query: string) => {
    if (!epub || !query.trim()) {
      setSearchResults([]);
      setSearchActive(false);
      setSectionsWithMatches(new Set());
      return;
    }

    const results: typeof searchResults = [];
    const matchingSections = new Set<string>();
    const lowerQuery = query.toLowerCase();
    const maxResults = 100;

    for (const section of epub.sections) {
      // Skip protected sections (Cover, Title Page, Copyright)
      if ((PROTECTED_SECTION_IDS as readonly string[]).includes(section.id)) continue;

      // Search in title
      const titleLower = section.title.toLowerCase();
      let titleIndex = titleLower.indexOf(lowerQuery);
      while (titleIndex !== -1 && results.length < maxResults) {
        matchingSections.add(section.id);
        results.push({
          sectionId: section.id,
          sectionTitle: section.title,
          matchIndex: titleIndex,
          matchText: section.title.substring(titleIndex, titleIndex + query.length),
          contextBefore: '[Title] ' + section.title.substring(Math.max(0, titleIndex - 20), titleIndex),
          contextAfter: section.title.substring(titleIndex + query.length, titleIndex + query.length + 20),
        });
        titleIndex = titleLower.indexOf(lowerQuery, titleIndex + 1);
      }

      // XHTML-Native: Search in plain text extracted from XHTML
      const plainContent = xhtmlToPlainText(section.xhtml || '');
      const contentLower = plainContent.toLowerCase();
      let contentIndex = contentLower.indexOf(lowerQuery);
      while (contentIndex !== -1 && results.length < maxResults) {
        matchingSections.add(section.id);
        const contextStart = Math.max(0, contentIndex - 50);
        const contextEnd = Math.min(plainContent.length, contentIndex + query.length + 50);
        results.push({
          sectionId: section.id,
          sectionTitle: section.title,
          matchIndex: contentIndex,
          matchText: plainContent.substring(contentIndex, contentIndex + query.length),
          contextBefore: plainContent.substring(contextStart, contentIndex).replace(/\n/g, ' '),
          contextAfter: plainContent.substring(contentIndex + query.length, contextEnd).replace(/\n/g, ' '),
        });
        contentIndex = contentLower.indexOf(lowerQuery, contentIndex + 1);
      }

      if (results.length >= maxResults) break;
    }

    setSearchResults(results);
    setCurrentSearchIndex(0);
    setSearchActive(results.length > 0);
    setSectionsWithMatches(matchingSections);
  }, [epub]);

  // Search handlers
  const handleSearchSubmit = useCallback(() => {
    performSearch(searchQuery);
  }, [searchQuery, performSearch]);

  const handleSearchClose = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
    setSearchActive(false);
    setCurrentSearchIndex(0);
    setSectionsWithMatches(new Set());
  }, []);

  const handleSearchPrev = useCallback(() => {
    if (currentSearchIndex > 0) {
      setCurrentSearchIndex(currentSearchIndex - 1);
    }
  }, [currentSearchIndex]);

  const handleSearchNext = useCallback(() => {
    if (currentSearchIndex < searchResults.length - 1) {
      setCurrentSearchIndex(currentSearchIndex + 1);
    }
  }, [currentSearchIndex, searchResults.length]);

  const handleSearchNavigate = useCallback(async (result: typeof searchResults[0], index: number) => {
    setCurrentSearchIndex(index);
    if (!(await handleSelectSection(result.sectionId))) return;

    // Use longer delay for section changes, retry if needed
    const attemptScroll = (attempt: number) => {
      if (attempt > 3) return; // Max 3 attempts

      setTimeout(() => {
        if (editorPanelRef.current) {
          const success = editorPanelRef.current.scrollToPassage(result.matchText, result.matchIndex);
          if (!success && attempt < 3) {
            attemptScroll(attempt + 1); // Retry
          }
        }
      }, attempt === 1 ? 150 : 300); // 150ms first, 300ms retries
    };

    attemptScroll(1);
  }, [handleSelectSection]);

  // Auto-navigate to search result when search is performed or index changes
  useEffect(() => {
    if (searchActive && searchResults.length > 0) {
      const result = searchResults[currentSearchIndex];
      if (result) {
        void handleSelectSection(result.sectionId);

        // Use longer delay for section changes, retry if needed
        const attemptScroll = (attempt: number) => {
          if (attempt > 3) return; // Max 3 attempts

          setTimeout(() => {
            if (editorPanelRef.current) {
              const success = editorPanelRef.current.scrollToPassage(result.matchText, result.matchIndex);
              if (!success && attempt < 3) {
                attemptScroll(attempt + 1); // Retry
              }
            }
          }, attempt === 1 ? 150 : 300); // 150ms first, 300ms retries
        };

        attemptScroll(1);
      }
    }
  }, [searchActive, searchResults, currentSearchIndex, handleSelectSection]);

  // Auto-load working copy from IndexedDB on mount
  // XHTML-Native: Sections now contain xhtml instead of content/plateValue
  useEffect(() => {
    const loadData = async () => {
      const saved = await loadFullWorkingCopy();
      if (saved) {
        // Convert FullWorkingCopy to ParsedEpub format for UI
        // XHTML-Native: Use xhtml field directly
        // Filter out cover sections - cover is now handled via Menu > Cover, not as a section
        const epub: ParsedEpub = {
          title: saved.title,
          author: saved.author,
          language: saved.language,
          coverImage: saved.coverImage,
          sections: reorderSectionsByVisualGroup(
            saved.sections
              .filter((s) => s.type !== 'cover')
              .map((s) => ({
                id: s.id,
                sourceHref: s.sourceHref,
                title: s.title,
                href: `${s.id}.xhtml`,
                xhtml: s.xhtml,
                type: s.type,

                sceneCraftConfig: s.sceneCraftConfig,
              }))
          ),
        };
        await replaceEpub(epub);
      } else {
        // No existing book - auto-create a new blank manuscript
        // First 2 sections (Title Page, Copyright) are protected - cannot be deleted or moved
        // Note: Cover is handled via Menu > Cover, not as a section
        setEpub(null);
        setBookMeta(null);
        await clearWorkingCopy();
        const year = new Date().getFullYear();
        // XHTML-Native: Use xhtml for content
        const blank = {
          title: 'Untitled',
          author: 'Anonymous',
          language: 'en',
          coverImage: null,
          sections: [
            { id: 'title-page', title: 'Title Page', xhtml: '<h1>Untitled</h1>\n<p>by Anonymous</p>', type: 'title-page' as const },
            { id: 'copyright', title: 'Copyright', xhtml: `<p>Copyright © ${year} by Anonymous</p>\n<p>All rights reserved.</p>\n<p>No part of this book may be reproduced in any form or by any electronic or mechanical means, including information storage and retrieval systems, without written permission from the author, except for the use of brief quotations in a book review.</p>`, type: 'copyright' as const },
            { id: 'chapter-1', title: 'Chapter 1', xhtml: '<p></p>', type: 'chapter' as const },
          ],
        };
        await saveFullWorkingCopy(blank, { initialBlank: true });
        // Reload from IndexedDB to get normalized IDs
        const newSaved = await loadFullWorkingCopy();
        if (newSaved) {
          const newEpub: ParsedEpub = {
            title: newSaved.title,
            author: newSaved.author,
            language: newSaved.language,
            coverImage: newSaved.coverImage,
            sections: newSaved.sections.map((s) => ({
              id: s.id,
              sourceHref: s.sourceHref,
              title: s.title,
              href: `${s.id}.xhtml`,
              xhtml: s.xhtml,
              type: s.type,

              sceneCraftConfig: s.sceneCraftConfig,
            })),
          };
          await replaceEpub(newEpub);
        }

        return;
      }
      // Also load full metadata for Title Page form

    };
    loadData();
  }, [replaceEpub, setEpub]);

  // Reload Working Copy when refreshKey changes (e.g., after Chapter Writer adds a chapter)
  // XHTML-Native: Use xhtml field
  useEffect(() => {
    if (refreshKey === undefined || refreshKey === 0) return;

    const reloadData = async () => {
      if (!(await ensureSaved())) return;
      setEpub(null);
      setBookMeta(null);
      const saved = await loadFullWorkingCopy();
      if (saved) {
        // Filter out cover sections - cover is handled via Menu > Cover, not as a section
        const newEpub: ParsedEpub = {
          title: saved.title,
          author: saved.author,
          language: saved.language,
          coverImage: saved.coverImage,
          sections: reorderSectionsByVisualGroup(
            saved.sections
              .filter((s) => s.type !== 'cover')
              .map((s) => ({
                id: s.id,
                sourceHref: s.sourceHref,
                title: s.title,
                href: `${s.id}.xhtml`,
                xhtml: s.xhtml,
                type: s.type,

                sceneCraftConfig: s.sceneCraftConfig,
              }))
          ),
        };
        await replaceEpub(newEpub, { checkCover: true });
      }
      // Also reload metadata

    };
    reloadData();
  }, [refreshKey, ensureSaved, replaceEpub, setEpub]);

  // Reload media only for a newly opened workspace, never while typing metadata.
  useEffect(() => {
    const loadImages = async () => {
      const images = await getAllManuscriptImages();
      setManuscriptImages(images);

      // Create object URLs for display (revoke old ones first)
      imageUrls.forEach(img => URL.revokeObjectURL(img.url));
      const urls = images.map(img => ({
        filename: img.filename,
        url: URL.createObjectURL(img.blob)
      }));
      setImageUrls(urls);
    };
    loadImages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorGeneration]);

  // Audio uploads update their own list; text edits do not reload audio blobs.
  useEffect(() => {
    const loadAudios = async () => {
      const audios = await getAllManuscriptAudios();
      setManuscriptAudios(audios);
    };
    loadAudios();
  }, [editorGeneration]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      imageUrls.forEach(img => URL.revokeObjectURL(img.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Image upload handler
  const handleImageUpload = useCallback(async (file: File) => {
    // Generate unique filename if needed
    let filename = file.name;
    const existingNames = manuscriptImages.map(i => i.filename);
    if (existingNames.includes(filename)) {
      const ext = filename.split('.').pop();
      const base = filename.slice(0, -(ext?.length || 0) - 1);
      let counter = 1;
      while (existingNames.includes(`${base}-${counter}.${ext}`)) {
        counter++;
      }
      filename = `${base}-${counter}.${ext}`;
    }

    // Save to IndexedDB
    await saveManuscriptImage(filename, file);

    await updateWorkingCopyImageIds(filename);
    const savedMeta = await loadWorkingCopyMeta();
    setBookMeta(current => current && savedMeta ? { ...current, imageIds: savedMeta.imageIds, libraryBookHash: savedMeta.libraryBookHash } : current);

    // Reload images to update UI
    const images = await getAllManuscriptImages();
    setManuscriptImages(images);
    imageUrls.forEach(img => URL.revokeObjectURL(img.url));
    const urls = images.map(img => ({
      filename: img.filename,
      url: URL.createObjectURL(img.blob)
    }));
    setImageUrls(urls);
  }, [manuscriptImages, imageUrls]);

  // Image delete handler
  const handleImageDelete = useCallback(async (filename: string) => {
    // Delete from IndexedDB
    await deleteManuscriptImage(filename);

    await updateWorkingCopyImageIds(filename, true);
    const savedMeta = await loadWorkingCopyMeta();
    setBookMeta(current => current && savedMeta ? { ...current, imageIds: savedMeta.imageIds, libraryBookHash: savedMeta.libraryBookHash } : current);

    // Reload images
    const images = await getAllManuscriptImages();
    setManuscriptImages(images);
    imageUrls.forEach(img => URL.revokeObjectURL(img.url));
    const urls = images.map(img => ({
      filename: img.filename,
      url: URL.createObjectURL(img.blob)
    }));
    setImageUrls(urls);
  }, [imageUrls]);

  // Audio upload handler
  const handleAudioUpload = useCallback(async (file: File) => {
    const filename = file.name;
    await saveManuscriptAudio(filename, file);
    const audios = await getAllManuscriptAudios();
    setManuscriptAudios(audios);
  }, []);

  // Audio delete handler
  const handleAudioDelete = useCallback(async (filename: string) => {
    await deleteManuscriptAudio(filename);
    const audios = await getAllManuscriptAudios();
    setManuscriptAudios(audios);
  }, []);

  // SceneCraft handlers
  const getAudioUrl = useCallback(async (filename: string): Promise<string | null> => {
    const blob = await getManuscriptAudio(filename);
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }, []);

  const getImageUrlForSceneCraft = useCallback((filename: string): string | null => {
    const img = imageUrls.find(i => i.filename === filename);
    return img?.url ?? null;
  }, [imageUrls]);

  const handleSceneCraftConfigChange = useCallback(async (config: SceneCraftConfig) => {
    if (!selectedSectionId || !(await ensureSaved())) return;
    await saveSectionEdits(selectedSectionId, { sceneCraftConfig: config });
    setEpub(current => current ? { ...current, sections: current.sections.map(section =>
      section.id === selectedSectionId ? { ...section, sceneCraftConfig: config } : section
    ) } : current);
  }, [selectedSectionId, ensureSaved, setEpub]);

  // (wallpaper handler removed — SceneCraft handles immersive backgrounds)

  // Handle opening an epub file
  // XHTML-Native: Uses xhtml field from parsed sections
  const handleOpenEpub = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.epub';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        try {
          const parsed = await parseEpub(file);
          // Clear any existing working copy first
          if (!(await ensureSaved())) return;
          setEpub(null);
          setBookMeta(null);
          await clearWorkingCopy();

          // Save extracted inline images to IndexedDB
          const imageIds = await saveImportedImages(parsed);

          // Save extracted audio files to IndexedDB
          if (parsed.audios && parsed.audios.length > 0) {
            for (const aud of parsed.audios) {
              await saveManuscriptAudio(aud.filename, aud.blob);
            }
          }

          // Save to IndexedDB with normalization (section-001, section-002, etc.)
          // Filter out table-of-contents - it gets auto-generated on "Save EPUB to Library"
          // XHTML-Native: Use xhtml field directly from parsed sections
          await saveFullWorkingCopy({
            title: parsed.title,
            author: parsed.author,
            language: parsed.language,
            subtitle: parsed.subtitle,
            contributors: parsed.contributors,
            publisherLogo: parsed.publisherLogo,
            paperbackBlurb: parsed.paperbackBlurb,
            publisher: parsed.publisher,
            rights: parsed.rights,
            coverImage: parsed.coverImage,
            sections: parsed.sections
              .filter((s) => s.type !== 'table-of-contents')
              .map((s) => ({
                id: s.id,
                sourceHref: s.sourceHref,
                title: s.title,
                xhtml: s.xhtml,
                type: s.type,
                sceneCraftConfig: s.sceneCraftConfig,
              })),
          });

          // Update metadata with imageIds
          const existingMeta = await loadWorkingCopyMeta();
          if (existingMeta) {
            await saveWorkingCopyMeta({ ...existingMeta, imageIds });
          }

          // Reload from IndexedDB to get normalized IDs
          // Filter out cover sections - cover is handled via Menu > Cover, not as a section
          const saved = await loadFullWorkingCopy();
          if (saved) {
            const epub: ParsedEpub = {
              title: saved.title,
              author: saved.author,
              language: saved.language,
              coverImage: saved.coverImage,
              sections: saved.sections
                .filter((s) => s.type !== 'cover')
                .map((s) => ({
                  id: s.id,
                  sourceHref: s.sourceHref,
                  title: s.title,
                  href: `${s.id}.xhtml`,
                  xhtml: s.xhtml,
                  type: s.type,
  
                  sceneCraftConfig: s.sceneCraftConfig,
                })),
              images: parsed.images, // Pass through for immediate access
            };
            await replaceEpub(epub, { checkCover: true });
          }
          // Load metadata for Title Page form

        } catch (error) {
          console.error('Error parsing epub:', error);
          alert('Error parsing epub file. Please try a different file.');
        }
      }
    };
    input.click();
  };

  // Handle opening a docx file
  // XHTML-Native: DOCX content is plain text, convert to XHTML paragraphs
  const handleOpenDocx = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.docx';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        try {
          const parsed = await parseDocx(file);
          // Clear any existing working copy first
          if (!(await ensureSaved())) return;
          setEpub(null);
          setBookMeta(null);
          await clearWorkingCopy();
          // Save to IndexedDB
          // Filter out table-of-contents - it gets auto-generated on "Save EPUB to Library"
          // XHTML-Native: Convert plain text content to XHTML paragraphs
          await saveFullWorkingCopy({
            title: parsed.title,
            author: parsed.author,
            language: parsed.language,
            coverImage: parsed.coverImage,
            sections: parsed.sections
              .filter((s) => s.type !== 'table-of-contents')
              .map((s) => ({
                id: s.id,
                title: s.title,
                // Convert plain text to XHTML paragraphs
                xhtml: s.content
                  .split(/\n\s*\n/)
                  .filter((p: string) => p.trim())
                  .map((p: string) => `<p>${escapeHtmlForLayout(p.replace(/\n/g, ' ').trim())}</p>`)
                  .join('\n') || '<p></p>',
              })),
          });
          // Reload from IndexedDB to get normalized IDs
          // Filter out cover sections - cover is handled via Menu > Cover, not as a section
          const saved = await loadFullWorkingCopy();
          if (saved) {
            const loadedEpub: ParsedEpub = {
              title: saved.title,
              author: saved.author,
              language: saved.language,
              coverImage: saved.coverImage,
              sections: saved.sections
                .filter((s) => s.type !== 'cover')
                .map((s) => ({
                  id: s.id,
                  sourceHref: s.sourceHref,
                  title: s.title,
                  href: `${s.id}.xhtml`,
                  xhtml: s.xhtml,
                  type: s.type,
  
                  sceneCraftConfig: s.sceneCraftConfig,
                })),
            };
            await replaceEpub(loadedEpub);
          }
          // Load metadata for Title Page form

          showAlert(`Loaded "${parsed.title}" with ${parsed.sections.length} sections`, 'success', undefined, isDarkMode);
        } catch (error) {
          console.error('Error parsing docx:', error);
          showAlert('Error parsing DOCX file. Please try a different file.', 'error', undefined, isDarkMode);
        }
      }
    };
    input.click();
  };

  const handleOpenManuscript = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        // Validate the complete file before offering to replace anything.
        const parsed = await parseManuscriptFile(file);
        const chapterCount = parsed.sections.filter(section => section.type === 'chapter').length;
        const confirmed = await showConfirm(
          `Import ${chapterCount} ${chapterCount === 1 ? 'chapter' : 'chapters'} from this manuscript? This replaces the current Authors working copy, including unsaved edits. Books already in your Library stay there.`,
          isDarkMode,
          'Import manuscript.txt as EPUB',
          'Import manuscript',
        );
        if (!confirmed) return;

        // Commit all chapters together; a storage failure leaves the old copy intact.
        if (!(await ensureSaved())) return;
        setEpub(null);
        setBookMeta(null);
        const saved = await replaceTextWorkingCopy({
          title: parsed.title,
          author: parsed.author,
          language: parsed.language,
          sections: parsed.sections.map(section => ({ ...section, type: section.type || 'chapter' })),
        });
        await replaceEpub({
          ...saved,
          sections: saved.sections.map(section => ({ ...section, href: `${section.id}.xhtml` })),
        });
        setBookMeta({
          title: saved.title,
          author: saved.author,
          language: saved.language,
          coverImageId: null,
          sectionIds: saved.sections.map(section => section.id),
        });
        setWritingMode(false);
        handleSearchClose();
        showAlert(`Loaded ${chapterCount} ${chapterCount === 1 ? 'chapter' : 'chapters'} from the manuscript.`, 'success', undefined, isDarkMode);
      } catch (error) {
        console.error('Error loading manuscript:', error);
        showAlert(error instanceof Error ? error.message : 'Could not load the manuscript. Please try again.', 'error', undefined, isDarkMode);
      }
    };
    input.click();
  };

  const handleOpenPdf = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        try {
          const parsed = await parsePdf(file);
          if (!(await ensureSaved())) return;
          setEpub(null);
          setBookMeta(null);
          await clearWorkingCopy();
          await saveFullWorkingCopy({
            title: parsed.title,
            author: parsed.author,
            language: parsed.language,
            coverImage: parsed.coverImage,
            sections: parsed.sections.map((s) => ({
              id: s.id,
              title: s.title,
              xhtml: s.content
                .split(/\n\s*\n/)
                .filter((p: string) => p.trim())
                .map((p: string) => `<p>${escapeHtmlForLayout(p.replace(/\n/g, ' ').trim())}</p>`)
                .join('\n') || '<p></p>',
            })),
          });
          const saved = await loadFullWorkingCopy();
          if (saved) {
            const loadedEpub: ParsedEpub = {
              title: saved.title,
              author: saved.author,
              language: saved.language,
              coverImage: saved.coverImage,
              sections: saved.sections
                .filter((s) => s.type !== 'cover')
                .map((s) => ({
                  id: s.id,
                  sourceHref: s.sourceHref,
                  title: s.title,
                  href: `${s.id}.xhtml`,
                  xhtml: s.xhtml,
                  type: s.type,

                  sceneCraftConfig: s.sceneCraftConfig,
                })),
            };
            await replaceEpub(loadedEpub);
          }

          showAlert(`Loaded "${parsed.title}" with ${parsed.sections.length} sections`, 'success', undefined, isDarkMode);
        } catch (error) {
          console.error('Error parsing pdf:', error);
          const message = error instanceof Error ? error.message : 'Error parsing PDF file. Please try a different file.';
          showAlert(message, 'error', undefined, isDarkMode);
        }
      }
    };
    input.click();
  };

  // Handle opening a Fountain screenplay file
  // Parses .fountain tokens, splits on scene_heading, converts to XHTML sections
  // Preserves token types via data-fountain attributes for round-trip export
  const handleOpenFountain = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.fountain';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        try {
          const text = await file.text();
          const { Fountain } = await import('fountain-js');
          const fountain = new Fountain();
          const result = fountain.parse(text, true);
          const tokens = result.tokens || [];

          // Strip any HTML tags that fountain-js may inject into token text
          const stripHtml = (s: string): string => s.replace(/<[^>]*>/g, '');

          // Extract title and author from title page tokens, and capture ALL title page fields
          // fountain-js splits "Title: Foo" into token.type="title", token.text="Foo"
          let title = file.name.replace(/\.fountain$/i, '');
          let author = '';
          const fountainTitlePage: Record<string, string> = {};
          for (const token of tokens) {
            if (token.is_title && token.text) {
              const cleanText = stripHtml(token.text).trim();
              if (token.type === 'title') {
                title = cleanText;
                fountainTitlePage['Title'] = cleanText;
              } else if (token.type === 'author' || token.type === 'authors') {
                author = cleanText;
                fountainTitlePage['Author'] = cleanText;
              } else if (token.type === 'credit') {
                fountainTitlePage['Credit'] = cleanText;
              } else if (token.type === 'source') {
                fountainTitlePage['Source'] = cleanText;
              } else if (token.type === 'notes') {
                fountainTitlePage['Notes'] = cleanText;
              } else if (token.type === 'draft_date') {
                fountainTitlePage['Draft date'] = cleanText;
              } else if (token.type === 'contact') {
                fountainTitlePage['Contact'] = cleanText;
              } else if (token.type === 'copyright') {
                fountainTitlePage['Copyright'] = cleanText;
              } else if (token.type === 'revision') {
                fountainTitlePage['Revision'] = cleanText;
              } else if (token.type) {
                // Catch any other title page fields
                const key = token.type.charAt(0).toUpperCase() + token.type.slice(1).replace(/_/g, ' ');
                fountainTitlePage[key] = cleanText;
              }
            }
          }

          // Types to skip entirely (grouping markers with no text content)
          const skipTypes = new Set(['spaces']);

          // Paragraph type: carries fountain type info through to XHTML generation
          interface FountainParagraph {
            text: string;
            fountainType: string;
            depth?: number;
            dual?: string;  // 'left' or 'right' for dual dialogue
          }

          // Detect natural Fountain scene headings (INT/EXT/EST/I./E. patterns)
          // Forced headings (prefixed with . in source) need the . restored for round-trip
          const isNaturalSceneHeading = /^(?:(?:int|i)\.?\/(?:ext|e)|int|ext|est)[. ]/i;

          // Split tokens into chapters on scene_heading boundaries
          const chapters: { title: string; paragraphs: FountainParagraph[] }[] = [];
          let currentChapter: { title: string; paragraphs: FountainParagraph[] } | null = null;

          // Track dual dialogue state
          let inDualDialogue = false;
          let dualSide: 'left' | 'right' = 'left';

          for (const token of tokens) {
            if (token.is_title) continue; // Skip title page tokens
            if (skipTypes.has(token.type)) continue;

            // Track dual dialogue grouping
            if (token.type === 'dual_dialogue_begin') {
              inDualDialogue = true;
              dualSide = 'left';
              continue;
            }
            if (token.type === 'dual_dialogue_end') {
              inDualDialogue = false;
              continue;
            }
            // dialogue_begin/dialogue_end: track which side of dual dialogue
            if (token.type === 'dialogue_begin') {
              if (inDualDialogue && dualSide === 'left') {
                // After first dialogue block ends, next one is right
              }
              continue;
            }
            if (token.type === 'dialogue_end') {
              if (inDualDialogue) {
                dualSide = 'right';
              }
              continue;
            }

            if (token.type === 'scene_heading') {
              // Start a new chapter
              const headingText = stripHtml(token.text || 'Untitled Scene');
              currentChapter = { title: headingText, paragraphs: [] };
              chapters.push(currentChapter);
              // Restore . prefix for forced scene headings so they round-trip correctly
              const prefix = isNaturalSceneHeading.test(headingText) ? '' : '.';
              currentChapter.paragraphs.push({
                text: prefix + headingText,
                fountainType: 'scene_heading',
              });
            } else if (token.text !== undefined && token.text !== null) {
              const cleaned = stripHtml(token.text).trim();
              if (!cleaned) continue;
              if (!currentChapter) {
                // Content before first scene heading → "Preamble"
                currentChapter = { title: 'Preamble', paragraphs: [] };
                chapters.push(currentChapter);
              }

              // Build paragraph with fountain type info
              const para: FountainParagraph = {
                text: cleaned,
                fountainType: token.type || 'action',
              };

              // Carry section depth if available
              if (token.type === 'section' && token.depth) {
                para.depth = token.depth;
              }

              // Mark dual dialogue characters
              if (inDualDialogue && token.type === 'character') {
                para.dual = dualSide;
              }

              currentChapter.paragraphs.push(para);
            }
          }

          // If no chapters were created (no scene headings at all), make one from all content
          if (chapters.length === 0) {
            const allParas: FountainParagraph[] = [];
            for (const t of tokens) {
              if (t.is_title || skipTypes.has(t.type)) continue;
              if (['dialogue_begin', 'dialogue_end', 'dual_dialogue_begin', 'dual_dialogue_end'].includes(t.type)) continue;
              if (t.text) {
                const cleaned = stripHtml(t.text).trim();
                if (cleaned) {
                  allParas.push({ text: cleaned, fountainType: t.type || 'action' });
                }
              }
            }
            if (allParas.length > 0) {
              chapters.push({ title: 'Chapter 1', paragraphs: allParas });
            }
          }

          // Helper to generate a <p> tag with data-fountain attributes
          const fountainParagraphToXhtml = (para: FountainParagraph): string => {
            let attrs = `data-fountain="${escapeHtmlForLayout(para.fountainType)}"`;
            if (para.depth !== undefined) {
              attrs += ` data-fountain-depth="${para.depth}"`;
            }
            if (para.dual) {
              attrs += ` data-fountain-dual="${para.dual}"`;
            }
            return `<p ${attrs}>${escapeHtmlForLayout(para.text)}</p>`;
          };

          // Use pre-heading content (Preamble) as copyright if present
          let copyrightXhtml: string;
          if (chapters.length > 0 && chapters[0]?.title === 'Preamble') {
            const preamble = chapters.shift()!;
            copyrightXhtml = preamble.paragraphs
              .map(p => fountainParagraphToXhtml(p))
              .join('\n') || '<p></p>';
          } else {
            // No pre-heading content; generate default copyright
            copyrightXhtml = `<p>Copyright &copy; ${new Date().getFullYear()} ${escapeHtmlForLayout(author || title)}</p>\n<p>All rights reserved.</p>`;
          }

          // Build sections array: Title Page + Copyright + content chapters
          const sections = [
            {
              id: 'title-page',
              title: 'Title Page',
              xhtml: `<p>${escapeHtmlForLayout(title)}</p>\n<p>${escapeHtmlForLayout(author)}</p>`,
            },
            {
              id: 'copyright',
              title: 'Copyright',
              xhtml: copyrightXhtml,
            },
            ...chapters.map((ch, i) => ({
              id: `chapter-${i + 1}`,
              title: ch.title,
              xhtml: ch.paragraphs
                .map(p => fountainParagraphToXhtml(p))
                .join('\n') || '<p></p>',
            })),
          ];

          // Clear and save
          if (!(await ensureSaved())) return;
          setEpub(null);
          setBookMeta(null);
          await clearWorkingCopy();
          await saveFullWorkingCopy({
            title,
            author,
            language: 'en',
            coverImage: null,
            sections,
          });

          // Save fountain title page fields to ManuscriptMeta
          if (Object.keys(fountainTitlePage).length > 0) {
            const manuscriptMeta = await loadManuscriptMeta();
            if (manuscriptMeta) {
              manuscriptMeta.fountainTitlePage = fountainTitlePage;
              await saveManuscriptMeta(manuscriptMeta);
            }
          }

          // Reload from IndexedDB to get normalized IDs
          const saved = await loadFullWorkingCopy();
          if (saved) {
            const loadedEpub: ParsedEpub = {
              title: saved.title,
              author: saved.author,
              language: saved.language,
              coverImage: saved.coverImage,
              sections: saved.sections
                .filter((s) => s.type !== 'cover')
                .map((s) => ({
                  id: s.id,
                  sourceHref: s.sourceHref,
                  title: s.title,
                  href: `${s.id}.xhtml`,
                  xhtml: s.xhtml,
                  type: s.type,
  
                  sceneCraftConfig: s.sceneCraftConfig,
                })),
            };
            await replaceEpub(loadedEpub);
          }

          // Load metadata for Title Page form


          showAlert(`Loaded "${title}" with ${chapters.length} scenes from Fountain screenplay`, 'success', undefined, isDarkMode);
        } catch (error) {
          console.error('Error parsing Fountain file:', error);
          showAlert('Error parsing Fountain file. Please try a different file.', 'error', undefined, isDarkMode);
        }
      }
    };
    input.click();
  };

  const applySectionStructure = (sections: ParsedEpub['sections']) => {
    setEpub(current => {
      if (!current) return current;
      const latest = new Map(current.sections.map(section => [section.id, section]));
      return { ...current, sections: sections.map(section => {
        const live = latest.get(section.id);
        return live ? { ...section, title: live.title, xhtml: live.xhtml } : section;
      }) };
    });
  };

  // Handle removing a section/chapter
  const handleRemoveSection = async (sectionId: string) => {
    if (!(await ensureSaved())) return;
    const epub = epubRef.current;
    if (!epub) return;
    // Don't allow deletion of protected sections (Cover, Title Page, Copyright)
    if ((PROTECTED_SECTION_IDS as readonly string[]).includes(sectionId)) return;

    // Find the section to delete
    const sectionToDelete = epub.sections.find(s => s.id === sectionId);
    if (!sectionToDelete) return;

    const idx = epub.sections.findIndex((s) => s.id === sectionId);
    const newSections = epub.sections.filter((s) => s.id !== sectionId);

    await deleteSection(sectionId);
    await saveSectionOrder(newSections.map(section => section.id));
    applySectionStructure(newSections);
    // Select next section, or previous, but never a protected section
    if (newSections.length > PROTECTED_SECTION_COUNT) {
      // There are still non-protected sections — select the next one at same index,
      // or the last non-protected section if we deleted the final one
      const newIdx = Math.min(idx, newSections.length - 1);
      const clampedIdx = Math.max(newIdx, PROTECTED_SECTION_COUNT);
      const nextSection = newSections[clampedIdx];
      selectWorkingSection(nextSection?.id ?? null);
    } else {
      // Only protected sections remain — select nothing
      selectWorkingSection(null);
    }

  };

  // Handle creating a new blank manuscript
  // XHTML-Native: Use xhtml for content
  const handleNew = async () => {
    if (!(await ensureSaved())) return;
    // Clear existing working copy
    setEpub(null);
    setBookMeta(null);
    await clearWorkingCopy();
    const year = new Date().getFullYear();
    // Create blank manuscript with typed sections
    // First 2 sections (Title Page, Copyright) are protected - cannot be deleted or moved
    // Note: Cover is handled via Menu > Cover, not as a section
    // XHTML-Native: Use xhtml for content
    const blank = {
      title: 'Untitled',
      author: 'Anonymous',
      language: 'en',
      coverImage: null,
      sections: [
        { id: 'title-page', title: 'Title Page', xhtml: '<h1>Untitled</h1>\n<p>by Anonymous</p>', type: 'title-page' as const },
        { id: 'copyright', title: 'Copyright', xhtml: `<p>Copyright © ${year} by Anonymous</p>\n<p>All rights reserved.</p>\n<p>No part of this book may be reproduced in any form or by any electronic or mechanical means, including information storage and retrieval systems, without written permission from the author, except for the use of brief quotations in a book review.</p>`, type: 'copyright' as const },
        { id: 'chapter-1', title: 'Chapter 1', xhtml: '<p></p>', type: 'chapter' as const },
      ],
    };
    await saveFullWorkingCopy(blank);
    // Reload from IndexedDB to get normalized IDs
    const saved = await loadFullWorkingCopy();
    if (saved) {
      const newEpub: ParsedEpub = {
        title: saved.title,
        author: saved.author,
        language: saved.language,
        coverImage: saved.coverImage,
        sections: saved.sections.map((s) => ({
          id: s.id,
          sourceHref: s.sourceHref,
          title: s.title,
          href: `${s.id}.xhtml`,
          xhtml: s.xhtml,
          type: s.type,

          sceneCraftConfig: s.sceneCraftConfig,
        })),
      };
      await replaceEpub(newEpub);
    }
    // Load metadata for Title Page form

  };

  // Helper to find the correct insertion index for a section type
  const findSectionInsertIndex = (sections: Array<{ id: string; type?: ElementType }>, targetSection: number): number => {
    // Find the last element of this section, or the correct insertion point
    let lastIndexOfSection = -1;
    let firstIndexAfterSection = sections.length;

    for (let i = PROTECTED_SECTION_COUNT; i < sections.length; i++) {
      const section = sections[i];
      if (!section) continue;
      const sectionType = section.type || 'section';
      const sec = getSectionNumber(sectionType);
      if (sec === targetSection) {
        lastIndexOfSection = i;
      } else if (sec > targetSection && !isFloatingType(sectionType)) {
        firstIndexAfterSection = i;
        break;
      }
    }

    if (lastIndexOfSection >= 0) {
      return lastIndexOfSection + 1; // After last element of section
    }
    return firstIndexAfterSection; // Before first element of next section
  };

  // Handle adding a new element (smart insertion based on element type)
  const handleAddElement = async (elementType: ElementType) => {
    if (!(await ensureSaved())) return;
    const epub = epubRef.current;
    if (!epub) return;

    const meta = await loadWorkingCopyMeta();
    if (!meta) return;

    // Find next section number for ID - check ALL sources to avoid duplicates
    // WorkingCopyMeta.sectionIds can become stale, so also check ManuscriptMeta and in-memory epub
    const numbersFromMeta = meta.sectionIds.map(id => parseInt(id.split('-')[1] || '0') || 0);
    const manuscriptMetaForId = await loadManuscriptMeta();
    const numbersFromManuscript = manuscriptMetaForId
      ? manuscriptMetaForId.sections.map(s => parseInt(s.id.split('-')[1] || '0') || 0)
      : [];
    const numbersFromEpub = epub.sections.map(s => parseInt(s.id.split('-')[1] || '0') || 0);
    const nextNum = Math.max(0, ...numbersFromMeta, ...numbersFromManuscript, ...numbersFromEpub) + 1;
    const newId = `section-${String(nextNum).padStart(3, '0')}`;

    // Get default title for this element type
    const defaultTitle = getDefaultTitle(elementType);

    // Find insert position based on element type
    let insertIndex: number;
    let actualType = elementType;
    const sectionNum = getSectionNumber(elementType);

    if (sectionNum === 0) {
      // Floating type (e.g., 'uncategorized'): insert after current selection
      // and adopt the type of that area so it groups correctly
      const currentIndex = selectedSectionId
        ? epub.sections.findIndex(s => s.id === selectedSectionId)
        : epub.sections.length - 1;
      insertIndex = Math.max(currentIndex + 1, PROTECTED_SECTION_COUNT);

      // Determine which area the current selection is in and adopt that type
      const currentSection = epub.sections[Math.min(currentIndex, epub.sections.length - 1)];
      const currentArea = currentSection ? getEffectiveSectionNumber(currentSection.type) : 4;
      const areaTypeMap: Record<number, ElementType> = {
        2: 'dedication',    // Front Matter
        3: 'introduction',  // Introductory
        4: 'chapter',       // Chapters
        5: 'afterword',     // Back Matter
        6: 'no-matter',     // No Matter
      };
      actualType = areaTypeMap[currentArea] || 'chapter';
    } else {
      // Section-specific type: insert at end of its section
      insertIndex = findSectionInsertIndex(epub.sections, sectionNum);
    }

    // Create new element with appropriate defaults
    // XHTML-Native: Use xhtml for content
    const newSection = {
      id: newId,
      title: defaultTitle,
      href: `${newId}.xhtml`,
      xhtml: '<p></p>',
      type: actualType,
    };

    // Save to IndexedDB
    // XHTML-Native: Use xhtml for content
    await saveSection({ id: newId, title: newSection.title, xhtml: '<p></p>', type: actualType });

    const newSections = [...epubRef.current!.sections];
    newSections.splice(insertIndex, 0, newSection);
    const reorderedSections = reorderSectionsByVisualGroup(newSections);
    await saveSectionOrder(reorderedSections.map(section => section.id));
    applySectionStructure(reorderedSections);
    if (!(await ensureSaved())) return;
    selectWorkingSection(newId);
  };

  // Handle moving a section up (swap with previous)
  const handleMoveUp = async (sectionId: string) => {
    if (!(await ensureSaved())) return;
    const epub = epubRef.current;
    if (!epub) return;
    const idx = epub.sections.findIndex(s => s.id === sectionId);
    if (idx <= 0) return; // Can't move up if first or not found
    // Can't move if in protected zone or would enter protected zone
    if (idx <= PROTECTED_SECTION_COUNT) return;

    const currentSection = epub.sections[idx];
    if (!currentSection) return;
    const targetIdx = idx - 1;

    // Can't move into Required area (indices 0, 1, 2)
    if (targetIdx < PROTECTED_SECTION_COUNT) return;

    // Section boundary check using effective section numbers
    // This treats 'section' and undefined as 'chapter' so they can move together
    const currentEffectiveSection = getEffectiveSectionNumber(currentSection.type);
    const targetSection = epub.sections[targetIdx];
    if (!targetSection) return;
    const targetEffectiveSection = getEffectiveSectionNumber(targetSection.type);

    // Block move if crossing into a different effective section
    if (currentEffectiveSection !== targetEffectiveSection) {
      return; // Can't cross section boundary
    }

    // Swap in sections array using splice (removes and returns element, then inserts)
    const newSections = [...epub.sections];
    const removed = newSections.splice(idx, 1)[0];
    if (!removed) return;
    newSections.splice(idx - 1, 0, removed);

    await saveSectionOrder(newSections.map(section => section.id));
    applySectionStructure(newSections);
  };

  // Handle moving a section down (swap with next)
  const handleMoveDown = async (sectionId: string) => {
    if (!(await ensureSaved())) return;
    const epub = epubRef.current;
    if (!epub) return;
    const idx = epub.sections.findIndex(s => s.id === sectionId);
    if (idx < 0 || idx >= epub.sections.length - 1) return; // Can't move down if last or not found
    // Can't move if in protected zone
    if (idx < PROTECTED_SECTION_COUNT) return;

    const currentSection = epub.sections[idx];
    if (!currentSection) return;
    const targetIdx = idx + 1;

    // Section boundary check using effective section numbers
    // This treats 'section' and undefined as 'chapter' so they can move together
    const currentEffectiveSection = getEffectiveSectionNumber(currentSection.type);
    const targetSection = epub.sections[targetIdx];
    if (!targetSection) return;
    const targetEffectiveSection = getEffectiveSectionNumber(targetSection.type);

    // Block move if crossing into a different effective section
    if (currentEffectiveSection !== targetEffectiveSection) {
      return; // Can't cross section boundary
    }

    // Swap in sections array using splice (removes and returns element, then inserts)
    const newSections = [...epub.sections];
    const removed = newSections.splice(idx, 1)[0];
    if (!removed) return;
    newSections.splice(idx + 1, 0, removed);

    await saveSectionOrder(newSections.map(section => section.id));
    applySectionStructure(newSections);
  };

  // Handle moving a section to a different area (Front Matter, Introductory, Chapters, Back Matter)
  const handleMoveToArea = async (sectionId: string, area: number) => {
    if (!(await ensureSaved())) return;
    const epub = epubRef.current;
    if (!epub) return;
    const idx = epub.sections.findIndex(s => s.id === sectionId);
    if (idx < 0) return;

    // Can't move protected sections (first 3)
    if (idx < PROTECTED_SECTION_COUNT) return;

    // Map area number to type
    const areaTypeMap: Record<number, ElementType> = {
      2: 'dedication',    // Front Matter
      3: 'introduction',  // Introductory
      4: 'chapter',       // Chapters
      5: 'afterword',     // Back Matter
      6: 'no-matter',     // No Matter
    };

    const newType = areaTypeMap[area];
    if (!newType) return;

    // Update section type (keep original title)
    const section = epub.sections[idx];
    if (!section) return;
    const updatedSection = { ...section, type: newType };

    // Update in epub state and reorder to match visual grouping
    const newSections = [...epub.sections];
    newSections[idx] = updatedSection;
    const reorderedSections = reorderSectionsByVisualGroup(newSections);
    await saveSectionEdits(sectionId, { type: newType });
    await saveSectionOrder(reorderedSections.map(section => section.id));
    applySectionStructure(reorderedSections);
  };

  // Preview and check a selected cover before the author saves it.
  const handleCoverClick = () => setShowCoverUpload(true);
  const handleSaveCover = async (file: File) => {
    const extensions: Record<string, string> = {
      'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
      'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp',
    };
    const coverImageId = `cover.${extensions[file.type] || 'jpg'}`;
    await saveManuscriptCover(file, coverImageId);
    setBookMeta(current => current ? { ...current, coverImageId } : current);
    setCoverNotice('');
    setEpub(current => current ? { ...current, coverImage: file } : current);
  };

  const editSection = (fields: { title?: string; xhtml?: string }) => {
    if (!selectedSectionId || !epubRef.current) return;
    autosave.enqueue({ kind: 'section', id: selectedSectionId, fields });
    setEpub(current => current ? { ...current, sections: current.sections.map(section =>
      section.id === selectedSectionId ? { ...section, ...fields } : section
    ) } : current);
  };
  const handleContentChange = (xhtml: string) => editSection({ xhtml });
  const handleTitleChange = (title: string) => editSection({ title });

  const handleBookMetadataChange = (metadata: BookMetadata, logoFile?: Blob) => {
    if (!epubRef.current || !selectedSectionId) return;
    autosave.enqueue({ kind: 'title-page', id: selectedSectionId, fields: metadata, ...(logoFile ? { logoFile } : {}) });
    setBookMeta(current => current ? { ...current, ...metadata } : current);
    const xhtml = createSavedTitlePage(metadata);
    const invalidateCover = bookMeta?.coverImageId === AUTO_COVER_ID &&
      (bookMeta.title !== metadata.title || bookMeta.author !== metadata.author);
    setEpub(current => current ? { ...current, ...metadata,
      ...(invalidateCover ? { coverImage: null } : {}), sections: current.sections.map(section =>
      section.id === selectedSectionId ? { ...section, xhtml } : section
    ) } : current);
  };

  // Handle Save button - generate EPUB and add to library
  const handleSave = async () => {
    // Ignore a second click while this publication is still in progress.
    if (publishingRef.current) return;
    publishingRef.current = true;
    setIsProcessing(true);
    let review: ReturnType<typeof reserveLibraryReview> | null = null;
    const reviewSectionId = selectedSectionId;
    let reviewOpened = false;
    try {
      // Reserve synchronously, while the browser still allows this click to open a tab.
      review = reserveLibraryReview(isDarkMode);
      // 1. Save any pending editor changes first
      await autosave.flush();

      await finishCover();
      // Text typed during the render still takes priority.
      await autosave.flush();

      // 2. Load full working copy (now includes any just-saved changes)
      const workingCopy = await loadFullWorkingCopy();
      if (!workingCopy) {
        showAlert('No manuscript to save. Please create or load a manuscript first.', 'warning', undefined, isDarkMode);
        return;
      }

      // 3. Load metadata
      const meta = await loadWorkingCopyMeta();
      if (!meta) {
        showAlert('Could not load manuscript metadata.', 'error', undefined, isDarkMode);
        return;
      }

      // 4. Load cover image (may be null)
      const coverBlob = workingCopy.coverImage;

      // 5. Use in-memory epub.sections order (the sidebar order) to reorder loaded sections
      // This ensures EPUB matches exactly what the user sees, regardless of meta.json order
      const sectionOrder = epubRef.current!.sections.map(s => s.id);
      const orderedSections = sectionOrder
        .map(id => {
          const section = workingCopy.sections.find(s => s.id === id);
          if (!section) throw new Error('A section could not be read. The book has not been saved to Library.');
          return section;
        });

      // 6. Fetch images fresh from IndexedDB to ensure we have any newly uploaded images
      const freshImages = await getAllManuscriptImages();
      if (meta.publisherLogo && !freshImages.some(img => img.filename === meta.publisherLogo)) {
        const logo = await getPublisherLogo(meta.publisherLogo);
        if (logo) freshImages.push({ filename: meta.publisherLogo, blob: logo });
      }

      // 7. Generate EPUB (include inline images and audio files)
      const freshAudios = await getAllManuscriptAudios();
      const epubData = await generateEpubFromWorkingCopy(
        meta,
        orderedSections,
        coverBlob,
        freshImages,
        freshAudios
      );

      // 6. Create File object
      const safeTitle = (meta.title || 'manuscript').replace(/[^a-zA-Z0-9\s-]/g, '').trim();
      const filename = `${safeTitle}.epub`;
      const blob = new Blob([epubData as BlobPart], { type: 'application/epub+zip' });
      const file = new File([blob], filename, { type: 'application/epub+zip' });

      // 7. Import to e-reader library (replace existing, don't duplicate)
      const appService = await environmentConfig.getAppService();
      const book = await publishManuscript(appService, file, meta.libraryBookHash);
      if (book) {
        const savedMeta = await loadWorkingCopyMeta();
        setBookMeta(current => current && savedMeta ? { ...current, imageIds: savedMeta.imageIds, libraryBookHash: savedMeta.libraryBookHash } : current);

        // Tell Library tab to reload (if open)
        const channel = new BroadcastChannel('everythingebooks-library');
        channel.postMessage('reload');
        channel.close();

        await review.confirmPublished();
        review.open(publishedReviewFragment(book.hash, orderedSections.find(section => section.id === reviewSectionId)));
        reviewOpened = true;
      } else {
        showAlert('EPUB was generated but could not be added to library.', 'error', undefined, isDarkMode);
      }
    } catch (error) {
      console.error('Error saving manuscript:', error);
      showAlert(`Error saving manuscript: ${(error as Error).message}`, 'error', undefined, isDarkMode);
    } finally {
      if (!reviewOpened) review?.cancel();
      publishingRef.current = false;
      setIsProcessing(false);
    }
  };


  const handleTxtExport = async () => {
    try {
      await autosave.flush();
      const workingCopy = await loadFullWorkingCopy();
      if (!workingCopy || !epub) throw new Error('No manuscript is loaded.');
      const savedById = new Map(workingCopy.sections.map(section => [section.id, section]));
      // Match the visible Chapters area, including legacy/floating chapter types.
      const chapters = epub.sections
        .filter(section => getEffectiveSectionNumber(section.type) === 4)
        .map(section => {
          const saved = savedById.get(section.id);
          if (!saved) throw new Error('A chapter could not be read. Please try again.');
          return saved;
        });
      const text = exportManuscriptText(chapters);
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'manuscript.txt';
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Let the browser begin the download before releasing its URL.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showAlert('Exported manuscript.txt!', 'success', undefined, isDarkMode);
    } catch (error) {
      console.error('TXT export failed:', error);
      showAlert(error instanceof Error ? error.message : 'TXT export failed.', 'error', undefined, isDarkMode);
    }
  };

  // Handle DOCX export - download manuscript for Vellum/Atticus import
  const handleDocxExport = async () => {
    // Save pending changes first
    if (!(await ensureSaved())) return;

    try {
      const blob = await exportWorkspaceToDocx();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${epub?.title || 'manuscript'}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showAlert('Exported DOCX!', 'success', undefined, isDarkMode);
    } catch (error) {
      console.error('DOCX export failed:', error);
      showAlert('DOCX export failed', 'error', undefined, isDarkMode);
    }
  };

  // Handle Fountain export - download screenplay format
  const handleFountainExport = async () => {
    // Save pending changes first
    if (!(await ensureSaved())) return;

    try {
      const blob = await exportWorkspaceToFountain();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${epub?.title || 'screenplay'}.fountain`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showAlert('Exported Fountain!\nThe exported .fountain file will need clean up and editing in a proper screenplay editor.', 'success', undefined, isDarkMode);
    } catch (error) {
      console.error('Fountain export failed:', error);
      showAlert('Fountain export failed', 'error', undefined, isDarkMode);
    }
  };

  // Navigate to previous section (reuses handleSelectSection for unsaved changes check)
  const handlePrevSection = () => {
    if (!epub || currentSectionIndex <= 0) return;
    const prevSection = epub.sections[currentSectionIndex - 1];
    if (prevSection) handleSelectSection(prevSection.id);
  };

  // Navigate to next section (reuses handleSelectSection for unsaved changes check)
  const handleNextSection = () => {
    if (!epub || currentSectionIndex >= epub.sections.length - 1) return;
    const nextSection = epub.sections[currentSectionIndex + 1];
    if (nextSection) handleSelectSection(nextSection.id);
  };


  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        backgroundColor: theme.bg,
        color: theme.text,
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      {showCoverUpload && <EpubCoverUploadModal
        theme={theme}
        isDarkMode={isDarkMode}
        currentCover={epub?.coverImage ?? null}
        onSave={handleSaveCover}
        onClose={() => setShowCoverUpload(false)}
      />}
      {/* Header */}
      {!writingMode && <AuthorsHeader
        theme={theme}
        isDarkMode={isDarkMode}
        onThemeToggle={onThemeToggle}
        onAboutClick={onAboutClick}
        onStorageClick={() => { void afterSaved(onStorageClick); }}
        onNewClick={handleNew}
        onOpenClick={handleOpenEpub}
        onOpenDocxClick={handleOpenDocx}
        onOpenPdfClick={handleOpenPdf}
        onOpenManuscriptClick={handleOpenManuscript}
        onOpenFountainClick={handleOpenFountain}
        onLoadFromLibraryClick={() => { void afterSaved(onLoadFromLibraryClick); }}
        onSaveClick={handleSave}
        isProcessing={isProcessing}
        onSearchClose={handleSearchClose}
        onCoverClick={() => { void afterSaved(onCoverClick); }}
        onDocxExportClick={handleDocxExport}
        onTxtExportClick={handleTxtExport}
        onFountainExportClick={handleFountainExport}
        onXrayClick={() => { if (onXrayClick) void afterSaved(onXrayClick); }}
        hasUnsavedChanges={hasUnsavedChanges}
        onBeforeLeave={ensureSaved}
      />}

      {autosaveError && (
        <div role="alert" style={{ padding: '8px 12px', background: '#7f1d1d', color: '#fff', flexShrink: 0 }}>
          Your latest changes have not been saved. Keep this tab open. {autosaveError}{' '}
          <button type="button" onClick={() => { void ensureSaved(); }} style={{ textDecoration: 'underline' }}>Retry saving</button>
        </div>
      )}

      {epub && coverNotice && !writingMode && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
          style={{ background: theme.statusBg, borderBottom: `1px solid ${theme.border}` }}>
          <div role="status" className="space-y-1">
            <p>{coverNotice}</p>
            <p>You can keep writing. Only a replacement cover needs to be {EPUB_COVER_PIXELS}.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm" onClick={() => setCoverNotice('')}>Keep Current Cover</button>
            <button type="button" className="btn btn-sm btn-outline" onClick={handleCoverClick}>Replace Cover</button>
          </div>
        </div>
      )}

      {/* Main content: 2-panel layout */}
      <div
        style={{
          display: 'flex',
          flex: 1,
          overflow: 'hidden',
        }}
      >
        {/* Left sidebar - Chapter navigation (collapsible) */}
        {sidebarVisible && !writingMode && (
          <ChapterSidebar
            theme={theme}
            isDarkMode={isDarkMode}
            bookTitle={epub?.title ?? 'No Book Loaded'}
            authorName={epub?.author ?? ''}
            coverImage={epub?.coverImage ?? null}
            sections={epub?.sections.map((s) => ({ id: s.id, title: s.title, type: s.type })) ?? []}
            selectedSectionId={selectedSectionId}
            totalWordCount={totalWordCount}
            onSelectSection={handleSelectSection}
            onRemoveSection={handleRemoveSection}
            onCoverClick={handleCoverClick}
            onAddElement={handleAddElement}
            onMoveUp={handleMoveUp}
            onMoveDown={handleMoveDown}
            onMoveToArea={handleMoveToArea}
            isLastChapter={(() => {
              if (!selectedSectionId || !epub) return false;
              const selectedIdx = epub.sections.findIndex(s => s.id === selectedSectionId);
              if (selectedIdx < PROTECTED_SECTION_COUNT) return false;
              const selectedSection = epub.sections[selectedIdx];
              // Check if selected is effectively a chapter (section 4)
              if (getEffectiveSectionNumber(selectedSection?.type) !== 4) return false;
              // Count all items in the Chapters area
              const chapterCount = epub.sections.filter((s, index) =>
                index >= PROTECTED_SECTION_COUNT && getEffectiveSectionNumber(s.type) === 4
              ).length;
              return chapterCount <= 1;
            })()}
            existingTypes={epub?.sections.map(s => s.type).filter((t): t is ElementType => !!t) ?? []}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSearchSubmit={handleSearchSubmit}
            onSearchClose={handleSearchClose}
            searchResultCount={searchResults.length}
            sectionsWithMatches={sectionsWithMatches}
          />
        )}

        {/* Right panel - Editor or Title Page Form */}
        {!epub ? (
          <main aria-busy="true" style={{ padding: '16px', color: theme.text }}>Opening manuscript…</main>
        ) : isTitlePage ? (
          <TitlePagePanel
            key={`${editorGeneration}:${selectedSectionId}`}
            theme={theme}
            isDarkMode={isDarkMode}
            onToggleSidebar={onToggleSidebar}
            metadata={{
              title: bookMeta?.title ?? epub?.title ?? '',
              subtitle: bookMeta?.subtitle ?? '',
              contributors: bookMeta?.contributors,
              publisherLogo: bookMeta?.publisherLogo,
              paperbackBlurb: bookMeta?.paperbackBlurb,
              author: bookMeta?.author ?? epub?.author ?? '',
              publisher: bookMeta?.publisher ?? '',
            }}
            coverStatus={coverStatus}
            onChange={handleBookMetadataChange}
          />
        ) : (
          <EditorPanel
            key={`${editorGeneration}:${selectedSectionId}`}
            ref={editorPanelRef}
            writingMode={writingMode}
            onWritingModeChange={setWritingMode}
            theme={theme}
            isDarkMode={isDarkMode}
            onToggleSidebar={onToggleSidebar}
            sectionId={selectedSectionId || undefined}
            sectionTitle={selectedSection?.title ?? ''}
            sectionXhtml={selectedSection?.xhtml ?? '<p></p>'}
            sectionType={selectedSection?.type}
            sectionWordCount={sectionWordCount}
            onContentChange={handleContentChange}
            onTitleChange={handleTitleChange}
            onPrevSection={handlePrevSection}
            onNextSection={handleNextSection}
            hasPrevSection={hasPrevSection}
            hasNextSection={hasNextSection}
            // Search panel props
            searchActive={searchActive}
            searchResults={searchResults}
            currentSearchIndex={currentSearchIndex}
            searchQuery={searchQuery}
            onSearchNavigate={handleSearchNavigate}
            onSearchPrev={handleSearchPrev}
            onSearchNext={handleSearchNext}
            onSearchClose={handleSearchClose}
            // Image picker props
            images={imageUrls}
            onImageUpload={handleImageUpload}
            onImageDelete={handleImageDelete}
            // Audio picker props
            audios={manuscriptAudios.map(a => ({ filename: a.filename, size: a.blob.size }))}
            onAudioUpload={handleAudioUpload}
            onAudioDelete={handleAudioDelete}
            // SceneCraft props
            sceneCraftConfig={selectedSection?.sceneCraftConfig}
            onSceneCraftConfigChange={handleSceneCraftConfigChange}
            getImageUrl={getImageUrlForSceneCraft}
            getAudioUrl={getAudioUrl}
          />
        )}

      </div>
    </div>
  );
}
