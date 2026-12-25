// Browsers expose decoded image dimensions but do not expose print density.
// Read only the main image's metadata, never an embedded thumbnail's.
function exifDpi(tiff: DataView): number | null {
  if (tiff.byteLength < 8) return null;
  const little = tiff.getUint16(0) === 0x4949;
  const short = (at: number) => tiff.getUint16(at, little);
  const long = (at: number) => tiff.getUint32(at, little);
  if ((!little && short(0) !== 0x4d4d) || short(2) !== 42) return null;
  const start = long(4);
  if (start < 8 || start + 2 > tiff.byteLength) return null;
  const end = start + 2 + 12 * short(start);
  if (end > tiff.byteLength) return null;

  let x = 0, y = 0, unit = 2; // TIFF defaults to inches.
  for (let at = start + 2; at < end; at += 12) {
    const tag = short(at);
    if (long(at + 4) !== 1) continue;
    if (tag === 0x128 && short(at + 2) === 3) unit = short(at + 8);
    if ((tag === 0x11a || tag === 0x11b) && short(at + 2) === 5) {
      const offset = long(at + 8);
      if (offset + 8 > tiff.byteLength || !long(offset + 4)) return null;
      const value = long(offset) / long(offset + 4);
      if (tag === 0x11a) x = value;
      else y = value;
    }
  }
  if (!x || x !== y) return null;
  return unit === 2 ? x : unit === 3 ? x * 2.54 : null;
}

export function coverDpi(buffer: ArrayBuffer): number | null {
  const data = new DataView(buffer);
  const size = data.byteLength;
  if (size < 8) return null;
  // PNG stores integral pixels per metre in its pHYs chunk.
  if (data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) {
    for (let at = 8; at + 12 <= size; at += data.getUint32(at) + 12) {
      const type = data.getUint32(at + 4);
      if (type === 0x49444154) break; // IDAT
      if (type !== 0x70485973) continue; // pHYs
      if (data.getUint32(at) !== 9 || at + 21 > size || data.getUint8(at + 16) !== 1) return null;
      const ppm = data.getUint32(at + 8);
      if (!ppm || ppm !== data.getUint32(at + 12)) return null;
      const dpi = ppm * 0.0254;
      return Math.round(Math.round(dpi) / 0.0254) === ppm ? Math.round(dpi) : dpi;
    }
    return null;
  }
  if (data.getUint16(0) !== 0xffd8) return null;
  let dpi: number | null = null;
  let at = 2;
  while (at + 4 <= size && data.getUint8(at) === 0xff) {
    while (at < size && data.getUint8(at) === 0xff) at++;
    if (at + 3 > size) return null;
    const marker = data.getUint8(at++);
    if (marker === 0xda || marker === 0xd9) break; // Start of scan or end of image
    const length = data.getUint16(at);
    if (length < 2 || at + length > size) return null;
    let value: number | null = null;
    if (marker === 0xe0 && length >= 16 && data.getUint32(at + 2) === 0x4a464946 && data.getUint8(at + 6) === 0) {
      const units = data.getUint8(at + 9);
      if (units === 1 || units === 2) {
        const x = data.getUint16(at + 10);
        if (!x || x !== data.getUint16(at + 12)) return null;
        value = units === 1 ? x : Math.round(x * 2.54);
      }
    } else if (marker === 0xe1 && length >= 16 && data.getUint32(at + 2) === 0x45786966 && data.getUint16(at + 6) === 0) {
      value = exifDpi(new DataView(buffer, at + 8, length - 8));
    }
    if (value !== null) {
      if (dpi !== null && value !== dpi) return null;
      dpi = value;
    }
    at += length;
  }
  return dpi;
}

// Use a fresh buffer for each download. Some encoders omit JFIF entirely.
export function stampJpegDpi(buffer: ArrayBuffer, dpi: number): Blob {
  const view = new DataView(buffer);
  if (buffer.byteLength < 4 || view.getUint16(0) !== 0xffd8) throw new Error('Could not encode a JPEG cover.');
  if (buffer.byteLength >= 20 && view.getUint16(2) === 0xffe0 && view.getUint32(6) === 0x4a464946) {
    view.setUint8(13, 1);
    view.setUint16(14, dpi);
    view.setUint16(16, dpi);
    return new Blob([buffer], { type: 'image/jpeg' });
  }
  const header = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1,
    dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
  return new Blob([header, new Uint8Array(buffer, 2)], { type: 'image/jpeg' });
}
