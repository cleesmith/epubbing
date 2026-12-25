import { coverDpi } from './cover-density';

export const EPUB_COVER_WIDTH = 1838;
export const EPUB_COVER_HEIGHT = 2775;
export const EPUB_COVER_DPI = 300;
export const EPUB_COVER_PIXELS = `${EPUB_COVER_WIDTH} × ${EPUB_COVER_HEIGHT} px`;
export const EPUB_COVER_SIZE = `${EPUB_COVER_PIXELS} at ${EPUB_COVER_DPI} DPI`;

export interface EpubCoverImageInfo {
  width: number;
  height: number;
  isJpeg: boolean;
  dpi: number | null;
}

export function matchesEpubCoverSize(info: EpubCoverImageInfo): boolean {
  return info.width === EPUB_COVER_WIDTH && info.height === EPUB_COVER_HEIGHT;
}

export function describeCover({ width, height, dpi }: EpubCoverImageInfo): string {
  return `${width} × ${height} px` + (dpi === null ? '' : ` at ${dpi} DPI`);
}

export async function inspectEpubCover(image: Blob): Promise<EpubCoverImageInfo> {
  const bytes = await image.arrayBuffer();
  const signature = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  const isJpeg = signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
  const url = URL.createObjectURL(image);
  try {
    const decoded = new Image();
    decoded.src = url;
    await decoded.decode();
    if (!decoded.naturalWidth || !decoded.naturalHeight) throw new Error('The image has no dimensions.');
    return { width: decoded.naturalWidth, height: decoded.naturalHeight, isJpeg, dpi: coverDpi(bytes) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
