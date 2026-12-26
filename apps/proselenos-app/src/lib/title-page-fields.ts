export interface Contributor {
  name: string;
  role: 'author' | 'illustrator';
}

export interface TitlePageFields {
  title: string;
  author: string;
  subtitle?: string;
  publisher?: string;
  contributors?: Contributor[];
  publisherLogo?: string; // Packaged image filename
  paperbackBlurb?: string;
}

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function subtitleText(element: Element | null): string | undefined {
  if (!element) return undefined;
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  const value = copy.textContent || '';
  return value.trim() ? value : undefined;
}

export function titlePageCredits(fields: Pick<TitlePageFields, 'author' | 'contributors'>): string[] {
  const additional = (fields.contributors || []).filter(person => person.name.trim());
  const author = fields.author || 'Unknown Author';
  if (!additional.length) return [author];
  const groups: { role: Contributor['role']; names: string[] }[] = [];
  for (const person of additional) {
    const previous = groups.at(-1);
    if (previous && previous.role === person.role) previous.names.push(person.name);
    else groups.push({ role: person.role, names: [person.name] });
  }
  const names = new Intl.ListFormat('en', { type: 'conjunction' });
  return [
    'Written by ' + author,
    ...groups.map(group => (group.role === 'author' ? 'Written by ' : 'Illustrated by ') + names.format(group.names)),
  ];
}

export const titlePageCreditCss = `
.title-page .book-author,
.title-page .book-contributor {
  font-family: "EB Garamond", Garamond, serif;
}
.title-page .book-contributor {
  text-align: center;
  text-indent: 0;
  font-size: 1.17em;
  margin: 0.6em 0 0;
}
.title-page .book-author + .book-contributor {
  margin-top: 3em;
}`;

export function titlePageContent(fields: TitlePageFields, logoSrc?: string): string {
  const subtitle = fields.subtitle?.split(/\r\n?|\n/).map(escape).join('<br/>');
  const credits = titlePageCredits(fields);
  return [
    `<h1 class="book-title">${escape((fields.title || 'Untitled').toUpperCase())}</h1>`,
    subtitle && `<p class="book-subtitle">${subtitle}</p>`,
    ...credits.map((credit, i) => `<p class="${i ? 'book-contributor' : 'book-author'}">${escape(credit)}</p>`),
    logoSrc && `<p class="publisher-mark"><img class="publisher-logo" src="${escape(logoSrc)}" alt="" style="width:1in;max-width:100%;height:auto;max-height:1in;object-fit:contain"/></p>`,
    `<p class="book-publisher">${escape(fields.publisher || 'Independent Publisher')}</p>`,
  ].filter(Boolean).join('\n');
}

export function createSavedTitlePage(fields: TitlePageFields): string {
  const src = fields.publisherLogo && 'images/' + encodeURIComponent(fields.publisherLogo);
  return `<section xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" class="title-page" epub:type="titlepage">
${titlePageContent(fields, src)}
</section>`;
}

export function webTitlePage(fields: TitlePageFields, logoSrc?: string): string {
  return `<section class="title-page">${titlePageContent(fields, logoSrc)}</section>`;
}
