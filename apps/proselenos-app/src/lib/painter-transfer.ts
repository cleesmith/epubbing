// Painter shares this dedicated one-record store only on the same origin.
// Never pass the book or the image in the URL.
interface PaperbackTransfer {
  pages: number;
  title: string;
  subtitle?: string;
  author: string;
  cover: Blob;
  publisherLogo?: Blob;
  blurb?: string;
}

export async function preparePainterLink(book: PaperbackTransfer): Promise<string> {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')).join('');
  const url = new URL('/ridgepaint/', window.location.origin);
  url.hash = `paperback?pages=${book.pages}&transfer=${token}`;

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('WriterPainter', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('transfers');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('transfers', 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore('transfers').put({ ...book, token }, 'paperback');
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
  return url.href;
}
