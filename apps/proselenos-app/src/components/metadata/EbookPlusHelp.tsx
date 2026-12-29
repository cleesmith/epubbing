import React from 'react';
import {
  MdOutlineFactCheck,
  MdOutlineEdit,
  MdOutlineDelete,
  MdOutlineFileDownload,
  MdOutlineLanguage,
  MdOutlinePictureAsPdf,
  MdOutlineAutoStories,
  MdPictureAsPdf,
} from 'react-icons/md';
import { GiBoxUnpacking } from 'react-icons/gi';
// import SimpleShelfIcon from '@/components/SimpleShelfIcon';

import Dialog from '@/components/Dialog';
import { useTranslation } from '@/hooks/useTranslation';

interface EbookPlusHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

interface HelpItem {
  icon: React.ReactNode;
  name: string;
  description: string;
}

const ICON_SIZE = 18;

const topRowItems: HelpItem[] = [
  {
    icon: <MdOutlineEdit size={ICON_SIZE} className="fill-blue-500" />,
    name: 'Edit Ebook Metadata',
    description: "Update your book's title, author, publisher, description, and other details.",
  },
  {
    icon: <MdOutlineDelete size={ICON_SIZE} className="fill-red-500" />,
    name: 'Remove ebook',
    description: "Remove the book from your library. You'll be asked to confirm first.",
  },
  {
    icon: <MdOutlineFileDownload size={ICON_SIZE} className="fill-green-500" />,
    name: 'Export Booksellers EPUB',
    description: 'For books with chapter pictures, Include Illustrations starts checked. Uncheck it to omit pictures, attached captions and image files. The cover and publisher logo stay. If your book has no cover, you can still export it. To get an automatic cover, fill in Title and Author in Authors and choose Save EPUB to Library. After export, choose Export Cover (.jpg) to download the front cover at its original pixel dimensions and 300 DPI. If the size differs from 1838 × 2775 px, you can keep it or replace it later in Authors.',
  },
  {
    icon: <MdOutlineAutoStories size={ICON_SIZE} className="fill-blue-500" />,
    name: 'Export Authors EPUB',
    description: 'Save your editable copy with all illustrations, captions and author notes. Both EPUB icons turn gray during export. The status below them shows what Writer is doing. Choose Cancel to stop the export.',
  },
  {
    icon: <MdOutlineFactCheck size={ICON_SIZE} className="fill-emerald-500" />,
    name: 'Check EPUB',
    description: 'Check the standard Booksellers EPUB with illustrations, review errors and warnings, and export a text report. Results are cleared when you close the checker. Works offline after Update App.',
  },
  {
    icon: <GiBoxUnpacking size={ICON_SIZE} className="fill-purple-500" />,
    name: 'X-ray: view inside Authors epub',
    description: 'Peek inside your Authors EPUB to see all the files — chapters, images, stylesheets, and more.',
  },
];

const bottomRowItems: HelpItem[] = [
  {
    icon: <MdOutlineLanguage size={ICON_SIZE} className="fill-teal-500" />,
    name: 'Export web ready (zip)',
    description: 'Export your book formatted for web reading, with Scenecraft styling and audio.',
  },
  /* 5x8 option hidden; retained in case it is restored.
  {
    icon: <MdPictureAsPdf size={ICON_SIZE} className="fill-red-400" />,
    name: 'Export 5x8 inch PDF (KDP)',
    description: 'Generate a 5×8 inch print PDF for Amazon KDP. The most popular small paperback size. You can choose to include a Table of Contents and chapter headings.',
  },
  */
  {
    icon: <MdOutlinePictureAsPdf size={ICON_SIZE} className="fill-red-500" />,
    name: 'Export 6x9 inch PDF (KDP)',
    description: 'Create a 6×9 PDF with embedded EB Garamond fonts. Chapter headings start on and the table of contents starts off. Include Illustrations appears checked only for books with chapter pictures. Uncheck it to omit pictures and captions while keeping the publisher logo. Painter uses the finished proof’s page count (24–830 pages). Choose Create a paperback cover using your EPUB cover to also send the 1838 × 2775 px JPEG or PNG, title, subtitle, author, publisher logo and optional blurb. Save Title Page changes to Library before creating the proof. Front subtitle keeps your line breaks. Edit or clear it in Painter if the artwork already includes it. Painter fits a 192 × 160 px copy of the logo at the foot of the spine when space allows. Uncheck Spine image to leave it off. Painter fits the blurb above the barcode. The blurb stays out of the Booksellers EPUB and interior PDF. Check the paper stock and suggested color in Painter. The original link sends only the page count.',
  },
  /* Restore with the paperback cover button in BookDetailView.
  {
    icon: <SimpleShelfIcon size={ICON_SIZE} className="text-amber-600" />,
    name: 'Create 6x9 paperback cover PDF',
    description: 'Create your 6×9 interior PDF first, then enter its total page count here. Use your EPUB cover or choose one paperback image to save with this ebook. Arranges the front, back, and spine automatically and exports the cover as a separate PDF.',
  },
  */
  {
    icon: <MdPictureAsPdf size={ICON_SIZE} className="fill-red-700" />,
    name: 'Export 8.5x8.5 inch PDF (KDP square)',
    description: 'Generate an 8.5×8.5 inch square print PDF for Amazon KDP. Suited for illustrated works and photo books.',
  },
];

const HelpSection: React.FC<{ label: string; items: HelpItem[] }> = ({ label, items }) => (
  <div className="mb-3">
    <div className="text-neutral-content mb-1.5 text-[10px] font-semibold uppercase tracking-wider">
      {label}
    </div>
    <div className="divide-base-300 divide-y rounded-lg border border-base-300">
      {items.map((item) => (
        <div key={item.name} className="flex items-start gap-3 px-3 py-2">
          <div className="mt-0.5 flex-shrink-0">{item.icon}</div>
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-tight">{item.name}</div>
            <div className="text-neutral-content text-xs leading-snug">{item.description}</div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

const EbookPlusHelp: React.FC<EbookPlusHelpProps> = ({ isOpen, onClose }) => {
  const _ = useTranslation();

  return (
    <Dialog
      title={_('Ebook Plus — Icon Guide')}
      requireExplicitClose
      isOpen={isOpen}
      onClose={onClose}
      boxClassName="sm:min-w-[420px] sm:max-w-[420px] sm:h-auto sm:max-h-[80%]"
      contentClassName="!px-4 !py-2"
    >
      <HelpSection label="Top row - EPUB related" items={topRowItems} />
      <HelpSection label="Bottom row - Plus: web and PDF" items={bottomRowItems} />
    </Dialog>
  );
};

export default EbookPlusHelp;
