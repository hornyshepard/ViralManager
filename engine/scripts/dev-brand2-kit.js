// Brand 2, the AI-news dev brand, as a kit: data only, like scripts/brand1-kit.js. Read by scripts/dev-seed-brand2.js.
// It fills the required minimum (lib/brand-kit.js requiredMissing) with plain AI-news values, three daily options (the
// last is the exploration, lib/daily-set.js), the hard rules and its own characters folder. No person names, and no
// brand 1 word (test/brand1-words.js).
export const BRAND2 = { slug: 'ai-news', name: 'AI News', timezone: 'America/New_York', capUsd: 50 };

// The brain's voice: a brand_rules row in the Voice section, not a kit group.
export const BRAND2_VOICE = 'Short, plain and exact. Say what changed and why it matters, and name the source.';

export const BRAND2_KIT = {
  market: { country: 'US', country_name: 'the United States', currency: 'USD', locale: 'en-US', language: 'en' },
  words: { category: 'AI news' },
  offer: { verified_features: [{ text: 'A short read on what changed in AI this week, with a source for every claim.', checked: '2026-11-19' }] },
  identity: { mascot: { name: '' } },
  content: {
    watch_terms: ['AI news', 'new AI model', 'AI tools', 'AI research', 'open source AI', 'AI agents', 'AI explained'],
    daily_options: 3,
  },
  hard_rules: {
    ai_people: 'when_asked',
    safety: [
      'No claims about a real person\'s private life',
      'No financial or investment advice',
      'No AI-made image without an AI-made label',
    ],
  },
  files: { characters: '' },
};
