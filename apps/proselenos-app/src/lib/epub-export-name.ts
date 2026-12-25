import { makeSafeFilename } from '@/utils/misc';

// Download names only. Keep Library storage keys unchanged.
export function epubExportStem(title: string) {
  return makeSafeFilename(title.trim().replace(/\s+/g, '-')) || 'Untitled';
}
