import { expect, it } from 'vitest';
import { coverDpi, stampJpegDpi } from './cover-density';
import { matchesEpubCoverSize } from './epub-cover-size';

const read = (blob: Blob) => new Promise<ArrayBuffer>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as ArrayBuffer);
  reader.onerror = reject;
  reader.readAsArrayBuffer(blob);
});

it('requires exact dimensions for finished covers regardless of input DPI', () => {
  const info = { width: 1838, height: 2775, isJpeg: true, dpi: 300 };
  expect(matchesEpubCoverSize(info)).toBe(true);
  expect(matchesEpubCoverSize({ ...info, dpi: 72 })).toBe(true);
  expect(matchesEpubCoverSize({ ...info, dpi: null })).toBe(true);
  for (const delta of [{ width: 1837 }, { height: 2774 }, { width: 2775, height: 1838 },
    { width: 1536, height: 2752 }, { width: 1707, height: 2560 }]) {
    expect(matchesEpubCoverSize({ ...info, ...delta })).toBe(false);
  }
});

it('adds or updates the JFIF density without changing the image payload', async () => {
  const jpeg = new Uint8Array([255, 216, 255, 219, 0, 2, 255, 217]).buffer;
  expect(coverDpi(jpeg)).toBeNull();
  const first = await read(stampJpegDpi(jpeg, 96));
  expect(coverDpi(first)).toBe(96);
  const stamped = await read(stampJpegDpi(first, 300));
  expect(stamped.byteLength).toBe(first.byteLength);
  expect(coverDpi(stamped)).toBe(300);
  expect(new Uint8Array(stamped, 20)).toEqual(new Uint8Array(jpeg, 2));
  new DataView(stamped).setUint16(16, 72);
  expect(coverDpi(stamped)).toBeNull();
  expect(coverDpi(stamped.slice(0, 15))).toBeNull();
});

it.each([true, false])('reads both axes from EXIF with little-endian = %s', async little => {
  const bytes = new Uint8Array(80);
  bytes.set([255, 216, 255, 225, 0, 74, 69, 120, 105, 102, 0, 0]);
  const tiff = new DataView(bytes.buffer, 12);
  const short = (at: number, value: number) => tiff.setUint16(at, value, little);
  const long = (at: number, value: number) => tiff.setUint32(at, value, little);
  short(0, little ? 0x4949 : 0x4d4d);
  short(2, 42);
  long(4, 8);
  short(8, 3);
  for (const axis of [0, 1]) {
    const at = 10 + axis * 12;
    const offset = 50 + axis * 8;
    short(at, 0x11a + axis);
    short(at + 2, 5);
    long(at + 4, 1);
    long(at + 8, offset);
    long(offset, 300);
    long(offset + 4, 1);
  }
  short(34, 0x128);
  short(36, 3);
  long(38, 1);
  short(42, 2);
  bytes.set([255, 217], 78);
  expect(coverDpi(bytes.buffer)).toBe(300);
  expect(coverDpi(await read(stampJpegDpi(bytes.buffer, 72)))).toBeNull();
  long(58, 96);
  expect(coverDpi(bytes.buffer)).toBeNull();
  long(18, 0xffffffff);
  expect(coverDpi(bytes.buffer)).toBeNull();
});
