// A guide article. Each language is its own document: the two are written for
// their readers (Japanese shops ask for 350dpi and 3mm and use double crop
// marks; English-language shops ask for 300 dpi and 1/8 inch), not translated
// line by line. Bodies use the Markdown subset of lib/md.tsx.

export interface GuideSection {
  id: string;        // anchor, the same in both languages
  heading: string;
  body: string;
}

export interface GuideDoc {
  title: string;          // the page's h1
  metaTitle: string;      // <title>, without the site name
  description: string;    // meta description and the card on the index page
  lead: string;           // opening paragraph: the short answer
  sections: GuideSection[];
  faq: { q: string; a: string }[];
}

export interface Guide {
  slug: string;
  published: string;      // ISO date
  updated: string;        // ISO date
  related: string[];      // slugs
  en: GuideDoc;
  ja: GuideDoc;
}
