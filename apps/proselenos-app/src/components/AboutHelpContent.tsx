import type { ReactNode } from 'react';

function HelpSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='space-y-2'>
      <h3 className='text-lg font-semibold'>{title}</h3>
      {children}
    </section>
  );
}

// Library About and its welcome window share this guide. Both About pages
// also use the same backup and offline instructions.
export default function AboutHelpContent({ page }: { page: 'authors' | 'library' }) {
  return (
    <div className='w-full space-y-6 text-left text-sm leading-relaxed'>
      {page === 'authors' ? (
        <>
          <HelpSection title='Start your book in Authors'>
            <p>Your ebook is your manuscript. Writer opens in Authors, where you write, edit, and organize your book in EPUB form.</p>
            <p>Use File to choose:</p>
            <ul className='list-disc space-y-1 pl-5'>
              <li><strong>New EPUB</strong> — start a new ebook.</li>
              <li><strong>Import EPUB from your device</strong> — open an .epub file from your device.</li>
              <li><strong>Edit EPUB from Library</strong> — work on a book already in your Writer Library.</li>
              <li><strong>Import DOCX as EPUB</strong> — bring in a Word document.</li>
              <li><strong>Import manuscript.txt as EPUB</strong> — bring in a plain-text manuscript.</li>
            </ul>
          </HelpSection>

          <HelpSection title='Write, organize, and save'>
            <p>Select the Title Page or a section in the sidebar to edit it. Use the sidebar to add and arrange sections.</p>
            <p>The full editor provides formatting and images. Writing mode gives you distraction-free writing for the current chapter or section; press Escape to return. Sections with attached audio use the full editor.</p>
            <p>Reopen Authors to return to the top of the last chapter or section you selected in your working copy.</p>
            <p>Use <strong>Paperback back cover blurb</strong> for optional back cover text. Aim for 200 words or fewer. Your paragraphs save as you type. Choose <strong>Save EPUB to Library</strong> to include them in the Authors EPUB for Painter. Readers never see the field, and the Booksellers EPUB and interior PDF leave it out.</p>
            <p>On the Title Page, press Return in Subtitle to start a new line in the book. Use + Add contributor to credit another author or illustrator. Choose logo adds a PNG or JPEG above the publisher name.</p>
            <p>Enter the title and author. If the book has no cover, Writer creates one when you pause typing. Watch the message below Author and the cover in the sidebar. Changing the title or author updates this automatic cover. Writer leaves imported covers and covers you save yourself alone.</p>
            <p>Edits save automatically in this browser as you type, in the full editor and Writing mode. Title Page fields and chapter or section headings save while you are still typing—no Return, Tab, or separate Save button needed.</p>
            <p>If browser storage cannot save an edit, keep this tab open and use Retry saving when the problem is resolved. Automatic saving is local to this browser; export ZIP backups regularly.</p>
            <p>Click the chapter title above the editor to change it. Writer includes that heading in both EPUB editions, so you do not need to repeat it inside the chapter text.</p>
            <p>Scenecraft adds presentation and audio for the enhanced reader and web-ready export. Listen using the orange icon in Library or the exported web-ready book.</p>
            <p>No Matter sections are for your author notes. They remain in the Authors EPUB and enhanced reader, and are left out of the Booksellers EPUB and paperback PDFs.</p>
          </HelpSection>

          <HelpSection title='Save and read in your Library'>
            <p>Click <strong>Save EPUB to Library</strong> to save your latest edits and a fresh copy in your Writer Library. After a brief confirmation, the Booksellers EPUB opens at the chapter or section you were editing, even if it is empty. No Matter author notes are excluded; from those notes, the book opens at its title page instead.</p>
            <p>Authors stays open while you read. An existing Library tab is reused, or one opens if needed. This does not send your book to a bookseller.</p>
            <p><strong>Menu → Library</strong> leaves Authors without making a new Library copy. It closes the Authors tab when Library is already open, or takes this tab to Library otherwise. Authors finishes pending automatic saves before leaving. If you switch to an older Library tab yourself, use its reload arrow to see the latest saved books.</p>
            <p>In Library, use Ebook Plus to export a Booksellers EPUB, an editable Authors EPUB or a paperback interior PDF.</p>
            <p>For a 6×9 paperback, PDF Options starts with chapter headings on and the table of contents off.</p>
            <p>For books with chapter pictures, the Booksellers EPUB and 6×9 PDF exports each offer <strong>Include Illustrations</strong>. Uncheck it to omit pictures and attached captions from that export. The publisher logo stays. Your editable Authors EPUB keeps every illustration.</p>
            <p>For a 6×9 cover, generate the interior PDF first. If it has 24–830 pages, the proof window offers a link to Painter with the page count filled in. To start with your artwork too, choose <strong>Create a paperback cover using your EPUB cover</strong> for a 1838 × 2775 px JPEG or PNG. Painter fills in <strong>Front subtitle</strong> from the saved Title Page, including your line breaks. Clear it if the artwork already shows it. Your saved <strong>Publisher logo</strong> goes with it. Painter fits a 192 × 160 px copy at the foot of the spine when there’s room. Uncheck <strong>Spine image</strong> to leave it off.</p>
            <p>Authors Menu also offers Cover, TXT, DOCX, and X-Ray. TXT and DOCX export your writing in those formats; X-Ray lets you look inside the EPUB.</p>
            <p>Choose <strong>Menu → Cover</strong> to generate a JPEG at 1838 × 2775 px and 300 DPI. To use your own finished cover, click the cover in the sidebar and choose a JPEG measuring exactly 1838 × 2775 px. The upload can have any DPI or no DPI tag. This requirement applies only to finished covers.</p>
            <p>When you open an EPUB with a different cover size, Writer keeps the original. You can continue writing right away, dismiss the notice with <strong>Keep Current Cover</strong>, or choose <strong>Replace Cover</strong> to select a new image.</p>
            <p>After you export the Booksellers EPUB in Ebook Plus, choose <strong>Export Cover (.jpg)</strong> below the preview to save a separate front cover at its original pixel dimensions and 300 DPI. The cover stays in the EPUB.</p>
          </HelpSection>
        </>
      ) : (
        <>
          <HelpSection title='From Authors to Library'>
            <p>Library is where you read, review, and export the books you save from Authors.</p>
            <p>To start or load a book, click Authors and use File. When you are ready to review your writing, click <strong>Save EPUB to Library</strong>. It saves your latest edits and a fresh Library copy, then opens the Booksellers EPUB at your current section, including an empty one. No Matter author notes are excluded; from those notes, the book opens at its title page instead.</p>
            <p>This keeps Authors open and reuses or opens a Library tab. <strong>Menu → Library</strong> leaves Authors without making a new Library copy. To publish for sale, export your EPUB or PDF from Ebook Plus and submit it to your chosen bookseller.</p>
            <p>If you switch to an older Library tab yourself and do not see the latest saved books, click the reload arrow.</p>
          </HelpSection>

          <HelpSection title='Read your book'>
            <ul className='list-disc space-y-1 pl-5'>
              <li><strong>Book cover</strong> — read the Booksellers EPUB.</li>
              <li><strong>Blue book icon</strong> — read the Authors EPUB, including author notes.</li>
              <li><strong>Orange icon</strong> — open the enhanced reader with Scenecraft presentation and audio, where included.</li>
              <li><strong>Plus</strong> — open Ebook Plus for exports and other book tools. Its Help button explains each icon.</li>
            </ul>
          </HelpSection>

          <HelpSection title='Export and check your book'>
            <p>In Ebook Plus, the green export arrow saves the Booksellers EPUB for uploading to a bookseller. The blue book icon exports the Authors EPUB with all your pictures and author notes. Both EPUB icons turn gray during export. The status below them shows what Writer is doing. Choose Cancel to stop the export.</p>
            <p>For illustrated books, the green arrow offers <strong>Include Illustrations</strong>, checked by default. Uncheck it to export a Booksellers EPUB without chapter pictures, captions or their image files. The cover and publisher logo stay.</p>
            <p>Need a cover? Enter a title and author on the Title Page in Authors, then choose <strong>Save EPUB to Library</strong>. If there’s no cover, Writer creates one for both EPUB editions. You can still export a book without a cover.</p>
            <p>After export, Writer shows the cover’s original pixel dimensions. If they differ from 1838 × 2775 px, you can keep the original size or replace the cover later in Authors. Choose <strong>Export Cover (.jpg)</strong> to download a JPEG at the original size and 300 DPI, or <strong>Close</strong> to keep just the EPUB. Clicking outside the popup leaves it open. Both editions keep the embedded cover.</p>
            <p>Check EPUB checks the standard Booksellers edition with illustrations and shows errors and warnings. You can export a readable text report. It does not repair your book or keep the results after you close the checker.</p>
            <p>X-ray shows the files inside the Authors EPUB. The web export saves an enhanced-reading version as a ZIP, including Scenecraft presentation and audio. Listen using the orange icon in Library or the exported web-ready book.</p>
            <p>For a 6×9 paperback, <strong>Include Table of Contents</strong> starts unchecked and <strong>Include Chapter Headings</strong> starts checked each time you open PDF Options.</p>
            <p><strong>Include Illustrations</strong> appears only for books with chapter pictures. It starts checked. Uncheck it to omit those pictures and their captions. Writer reflows the text and counts the pages again. The publisher logo stays on the title page. PDF options do not affect EPUB exports.</p>
            <p>For a 6×9 PDF with 24–830 pages, choose <strong>Open in Painter to create a paperback book cover</strong> in the proof window. Painter opens in a new tab with that proof’s page count. Use the proof for the edition you plan to print.</p>
            <p>Choose <strong>Create a paperback cover using your EPUB cover</strong> to bring the 1838 × 2775 px front image, title, author and page count into Painter. Check the paper stock and change the suggested back and spine color if you like. Painter adds spine text from 80 print pages. Your EPUB and PDF stay unchanged.</p>
            <p>Painter copies the subtitle and its line breaks from the proof’s title page into <strong>Front subtitle</strong>. Edit it or clear it if the image already includes it. Any subtitle you keep gets its own editable layer.</p>
            <p>The artwork link sends the publisher logo from this proof’s title page even with illustrations off. Painter fits a 192 × 160 px copy at the foot of the spine and scales it down on narrower spines. Uncheck <strong>Spine image</strong> to omit it. If there’s no room, Painter disables the option.</p>
            <p>The artwork link also sends the optional blurb saved in this book’s Authors EPUB. Painter fits it above the barcode on the editable <strong>Back text</strong> layer. You can shorten or clear the copy in Painter without changing Writer.</p>
            <p>This works offline once both apps are ready in the same browser on the same site. Each click replaces any pending cover. Painter clears the transfer when it reads it.</p>
            <p>No Matter author notes are excluded from the Booksellers EPUB and paperback PDFs.</p>
          </HelpSection>

          <HelpSection title='Arrange your Library'>
            <p>Search finds books by their details. The three-dot view menu changes the shelf layout and sorting. Menu → Settings opens your Library preferences.</p>
            <p>The sun/moon button changes the shared light/dark setting for Library and Authors. An already-open tab may need a reload to show the change.</p>
          </HelpSection>
        </>
      )}

      <HelpSection title='Your work stays in this browser'>
        <p>Writer is free, with no account, no cloud storage, and no tracking. Your writing and Library are stored in this browser on this device. Exports give you copies to keep or move elsewhere.</p>
        {page === 'authors' && <p>The sun/moon button changes the shared light/dark setting for Authors and Library. An already-open tab may need a reload to show the change.</p>}
      </HelpSection>

      <HelpSection title='Keep a ZIP backup'>
        <p>Keep this tab open during export. Progress shows the files and data written, with an option to cancel. Your browser may ask where to save first or use its usual file export. The same ZIP works with Import Data in Chrome, Safari, Edge, and other Chromium browsers.</p>
        <p>Click the stoplight in either Authors or Library. You can also use Library Menu → Storage: Export &amp; Import. Export All Data exports a ZIP of your saved Authors work, Library, and settings.</p>
        <ul className='list-disc space-y-1 pl-5'>
          <li><strong>Green</strong> — no changes waiting for a backup.</li>
          <li><strong>Yellow</strong> — changes need a new ZIP backup.</li>
          <li><strong>Red</strong> — changes still need a backup after two intervening calendar days. Changes after a Monday export stay yellow through Wednesday and turn red on Thursday. The last export date appears beside the light.</li>
        </ul>
        <p>If you have not exported a ZIP yet, the reminder counts from your first change. Reading alone does not turn the light yellow.</p>
        <p>Import Data asks you to confirm replacement immediately after you select a ZIP. It then shows two steps with file counts and sizes: checking the backup, then restoring it. Library &amp; Authors are reset only after the backup passes verification. When import finishes, choose OK to refresh the page and see your restored data. Export your current work first if you want to keep it.</p>
      </HelpSection>

      <HelpSection title='Work online or offline'>
        <p>On your first visit while online, Writer makes one attempt to prepare the app in this browser. The progress popup shows the files saved and verified. Its completion message stays visible until you choose OK. If preparation is interrupted, you can continue writing online; Writer does not restart preparation on later visits.</p>
        <p>The initial setup attempt is remembered in this browser. A different browser or cleared app storage needs its own initial setup.</p>
        <p>Menu → Update App - xxxx in Authors or Library checks the published version only when you choose it. If you already have the newest version, You’re up-to-date! stays visible until you choose OK, without processing the application files again. If a different version is available, Writer updates the app and prepares its offline files as usual. Choose OK on completion to reopen the updated app. A connection problem simply reports that the check could not finish; you can keep using Writer and try later.</p>
        <p>Once Writer is set up in this browser, opening a bookmark or reconnecting does not run Update App or repeat preparation. Updates are your choice; you may keep using your installed release. The number beside Update App identifies the version currently open. Other Writer tabs may need a reload after an update you choose. Bookmark this page to return in this same browser.</p>
      </HelpSection>
    </div>
  );
}
