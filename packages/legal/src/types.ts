/** A section of a legal text: plain paragraphs and, optionally, a list. */
export interface LegalSection {
  title: string;
  paragraphs: readonly string[];
  items?: readonly string[];
}

export interface LegalText {
  /** Path of the page on the site (`/termos`, `/privacidade`). */
  slug: 'termos' | 'privacidade';
  title: string;
  /** The version accepted with it (`LEGAL_VERSION`). */
  version: string;
  summary: string;
  sections: readonly LegalSection[];
}
