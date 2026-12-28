// app/authors/TitlePagePanel.tsx
// Shows book metadata form when Title Page section is selected (like Vellum)

'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Contributor, TitlePageFields } from '@/lib/title-page-fields';
import { getPublisherLogo } from '@/services/manuscriptStorage';
import { ThemeConfig } from '../shared/theme';
import StyledSmallButton from '@/components/StyledSmallButton';

export interface BookMetadata extends TitlePageFields {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
}

interface TitlePagePanelProps {
  theme: ThemeConfig;
  isDarkMode: boolean;
  onToggleSidebar: () => void;
  metadata: BookMetadata;
  coverStatus?: string;
  onChange: (metadata: BookMetadata, logoFile?: Blob) => void;
}

export default function TitlePagePanel({
  theme,
  isDarkMode,
  onToggleSidebar,
  metadata,
  coverStatus,
  onChange,
}: TitlePagePanelProps) {
  const borderColor = isDarkMode ? '#404040' : '#e5e5e5';
  const mutedText = isDarkMode ? '#888' : '#666';

  const subtitleRef = useRef<HTMLTextAreaElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ name: string; file: Blob } | null>(null);
  const [preview, setPreview] = useState('');
  const [logoError, setLogoError] = useState('');
  const contributors = metadata.contributors || [];
  const blurb = metadata.paperbackBlurb ?? '';
  const blurbWords = blurb.match(/\S+/g)?.length ?? 0;

  useLayoutEffect(() => {
    const field = subtitleRef.current;
    if (!field) return;
    const resize = () => {
      field.style.height = 'auto';
      field.style.height = field.scrollHeight + 2 + 'px';
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [metadata.subtitle]);

  useEffect(() => {
    let active = true;
    let url = '';
    setPreview('');
    const filename = metadata.publisherLogo;
    if (filename) {
      const image = picked?.name === filename ? Promise.resolve(picked.file) : getPublisherLogo(filename);
      image.then(blob => {
        if (active && blob) {
          url = URL.createObjectURL(blob);
          setPreview(url);
        }
      }).catch(() => { if (active) setLogoError('Could not open the publisher logo.'); });
    }
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [metadata.publisherLogo, picked]);

  const moveContributor = (index: number, step: number) => {
    const rows = [...contributors];
    rows.splice(index + step, 0, rows.splice(index, 1)[0]!);
    onChange({ ...metadata, contributors: rows });
  };
  const setContributor = (index: number, change: Partial<Contributor>) => {
    onChange({ ...metadata, contributors: contributors.map((row, i) => i === index ? { ...row, ...change } : row) });
  };
  const inputStyle = {
    background: theme.inputBg, color: theme.text, border: `1px solid ${theme.border}`,
    borderRadius: 4, padding: 8, fontFamily: 'inherit', fontSize: 14, minWidth: 0,
  };
  const handleChange = (field: 'title' | 'author' | 'subtitle' | 'publisher' | 'paperbackBlurb', value: string) => {
    onChange({ ...metadata, [field]: value });
  };

  return (
    <main
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '4px 8px',
          borderBottom: `1px solid ${borderColor}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <StyledSmallButton theme={theme} onClick={onToggleSidebar} title="Toggle sidebar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
          </StyledSmallButton>
          <h2
            style={{
              fontSize: '16px',
              fontWeight: 600,
              margin: 0,
              color: '#6366f1',
            }}
          >
            Title Page
          </h2>
        </div>
      </div>

      {/* Form content */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '16px',
        }}
      >
        <div
          style={{
            maxWidth: '600px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          {/* Title */}
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '4px',
                fontSize: '14px',
                fontWeight: 600,
                color: theme.text,
              }}
            >
              Title
            </label>
            <input
              type="text"
              aria-label="Title"
              value={metadata.title}
              onChange={(e) => handleChange('title', e.target.value)}
              placeholder="Enter book title..."
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: theme.inputBg,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: '4px',
                fontSize: '14px',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
          </div>

          {/* Subtitle */}
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '4px',
                fontSize: '14px',
                fontWeight: 600,
                color: theme.text,
              }}
            >
              Subtitle
            </label>
            <textarea
              ref={subtitleRef}
              rows={2}
              aria-label="Subtitle"
              value={metadata.subtitle}
              onChange={(e) => handleChange('subtitle', e.target.value)}
              placeholder="Enter subtitle (optional)..."
              style={{
                resize: 'none', overflow: 'hidden', boxSizing: 'border-box',
                width: '100%',
                padding: '8px',
                backgroundColor: theme.inputBg,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: '4px',
                fontSize: '14px',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
            <p style={{ marginTop: '4px', fontSize: '11px', color: mutedText }}>
              Press Return where you want a new line on the title page.
            </p>
          </div>

          {/* Author */}
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '4px',
                fontSize: '14px',
                fontWeight: 600,
                color: theme.text,
              }}
            >
              Author
            </label>
            <input
              type="text"
              aria-label="Author"
              value={metadata.author}
              onChange={(e) => handleChange('author', e.target.value)}
              placeholder="Enter author name..."
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: theme.inputBg,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: '4px',
                fontSize: '14px',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
            <div role="status" style={{ color: theme.text, fontSize: '13px', lineHeight: '20px', minHeight: '20px' }}>
              {coverStatus}
            </div>
          </div>

          <div>
            {contributors.map((person, index) => (
              <div key={index} style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                <select aria-label={`Role for contributor ${index + 1}`} value={person.role} style={inputStyle}
                  onChange={e => setContributor(index, { role: e.target.value as Contributor['role'] })}>
                  <option value="author">Author</option>
                  <option value="illustrator">Illustrator</option>
                </select>
                <input aria-label={`Contributor ${index + 1} name`} placeholder="Name" value={person.name}
                  style={{ ...inputStyle, flex: '1 1 10rem' }} onChange={e => setContributor(index, { name: e.target.value })} />
                <StyledSmallButton theme={theme} disabled={index === 0} aria-label={`Move contributor ${index + 1} up`}
                  onClick={() => moveContributor(index, -1)}>↑</StyledSmallButton>
                <StyledSmallButton theme={theme} disabled={index === contributors.length - 1} aria-label={`Move contributor ${index + 1} down`}
                  onClick={() => moveContributor(index, 1)}>↓</StyledSmallButton>
                <StyledSmallButton theme={theme} aria-label={`Remove contributor ${index + 1}`}
                  onClick={() => onChange({ ...metadata, contributors: contributors.filter((_, i) => i !== index) })}>Remove</StyledSmallButton>
              </div>
            ))}
            <StyledSmallButton theme={theme} onClick={() => onChange({
              ...metadata, contributors: [...contributors, { role: 'author', name: '' }],
            })}>+ Add contributor</StyledSmallButton>
          </div>
          {/* Publisher */}
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '4px',
                fontSize: '14px',
                fontWeight: 600,
                color: theme.text,
              }}
            >
              Publisher
            </label>
            <input
              type="text"
              aria-label="Publisher"
              value={metadata.publisher}
              onChange={(e) => handleChange('publisher', e.target.value)}
              placeholder="Enter publisher (optional)..."
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: theme.inputBg,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: '4px',
                fontSize: '14px',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
          </div>
          <div>
            <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 4px' }}>Publisher logo</p>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Publisher logo preview" style={{ maxWidth: 96, maxHeight: 96, marginBottom: 6 }} />
            )}
            <div style={{ display: 'flex' }}>
              <StyledSmallButton theme={theme} onClick={() => logoInput.current?.click()}>
                {metadata.publisherLogo ? 'Replace logo' : 'Choose logo'}
              </StyledSmallButton>
              {metadata.publisherLogo && <StyledSmallButton theme={theme} onClick={() => {
                setLogoError('');
                setPicked(null);
                onChange({ ...metadata, publisherLogo: undefined });
              }}>Remove logo</StyledSmallButton>}
            </div>
            <input hidden ref={logoInput} type="file" aria-label="Publisher logo file" accept="image/png,image/jpeg"
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                if (!file.size || !['image/png', 'image/jpeg'].includes(file.type)) {
                  setLogoError('Choose a PNG or JPEG image.');
                  return;
                }
                const name = `writer-logo-${crypto.randomUUID()}.${file.type === 'image/png' ? 'png' : 'jpg'}`;
                setPicked({ name, file });
                setLogoError('');
                onChange({ ...metadata, publisherLogo: name }, file);
              }} />
            <p style={{ marginTop: 4, fontSize: 12 }}>When you send your EPUB cover to Painter, it fits a 192 × 160 px copy of this logo at the foot of the spine if there’s room.</p>
            {logoError && <p role="alert">{logoError}</p>}
          </div>
          <div>
            <label htmlFor="paperback-blurb" style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
              Paperback back cover blurb (optional)
            </label>
            <textarea
              id="paperback-blurb"
              aria-describedby="blurb-help blurb-count"
              rows={6}
              value={blurb}
              onChange={e => handleChange('paperbackBlurb', e.target.value)}
              style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical' }}
            />
            <p id="blurb-count" style={{ marginTop: 4, fontSize: 12, fontWeight: blurbWords > 200 ? 600 : 400 }}>
              {blurbWords} {blurbWords === 1 ? 'word' : 'words'} · {blurbWords > 200
                ? 'Over the suggested 200 words. Painter may ask you to shorten the copy.'
                : 'Aim for 200 words or fewer.'}
            </p>
            <p id="blurb-help" style={{ marginTop: 4, fontSize: 12 }}>
              Saved with your Authors EPUB for paperback covers in Painter. Hidden from readers and excluded from the Booksellers EPUB and interior PDF.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
