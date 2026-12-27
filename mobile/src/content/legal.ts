import legal from '../../vendor/legal.json';

export type LegalBlock = {
  type: string;
  text: string;
  href?: string;
  links?: { href: string; text: string }[];
};

export type LegalPage = {
  title: string;
  liveUrl: string;
  blocks: LegalBlock[];
};

export const LEGAL_PAGES = legal as Record<string, LegalPage>;

export const LEGAL_ORDER = ['safety', 'terms', 'privacy', 'disclosures', 'sources', 'about'] as const;
