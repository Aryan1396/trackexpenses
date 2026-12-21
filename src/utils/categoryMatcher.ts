import type { Category } from '../types';

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  food: [
    'zomato',
    'swiggy',
    'eats',
    'food',
    'restaurant',
    'cafe',
    'coffee',
    'starbucks',
    'chai',
    'tea',
    'bakery',
    'dominos',
    'pizza',
    'burger',
    'kfc',
    'mcdonald',
    'biryani',
    'blinkit',
    'zepto',
    'instamart',
    'hotel',
    'canteen',
    'mess',
    'dhaba',
    'sweets',
    'snacks',
  ],
  groceries: [
    'dmart',
    'reliance smart',
    'bigbasket',
    'grocery',
    'groceries',
    'supermart',
    'kirana',
    'milk',
    'dairy',
    'vegetable',
    'fruits',
    'spencer',
    'more retail',
  ],
  transport: [
    'uber',
    'ola',
    'rapido',
    'metro',
    'irctc',
    'rail',
    'petrol',
    'diesel',
    'fuel',
    'hpcl',
    'bpcl',
    'iocl',
    'indian oil',
    'bharat petroleum',
    'shell',
    'fastag',
    'toll',
    'parking',
    'auto',
    'cab',
    'bus',
  ],
  shopping: [
    'amazon',
    'flipkart',
    'myntra',
    'ajio',
    'meesho',
    'nykaa',
    'zudio',
    'trends',
    'zara',
    'h&m',
    'decathlon',
    'croma',
    'reliance digital',
    'mall',
    'lifestyle',
    'westside',
    'pantaloons',
    'fashion',
  ],
  bills: [
    'jio',
    'airtel',
    'vodafone',
    'bsnl',
    'electricity',
    'bescom',
    'mseb',
    'tata power',
    'torrent',
    'gas',
    'water',
    'broadband',
    'wifi',
    'recharge',
    'dth',
    'rent',
    'maintenance',
    'postpaid',
    'utility',
  ],
  health: [
    'apollo',
    'pharmeasy',
    '1mg',
    'medplus',
    'pharmacy',
    'chemist',
    'medical',
    'hospital',
    'clinic',
    'doctor',
    'lab',
    'diagnostic',
    'cult',
    'gym',
    'dental',
  ],
  entertainment: [
    'bookmyshow',
    'pvr',
    'inox',
    'cinepolis',
    'movie',
    'netflix',
    'spotify',
    'prime',
    'hotstar',
    'youtube',
    'steam',
    'playstation',
    'game',
  ],
  travel: [
    'makemytrip',
    'goibibo',
    'indigo',
    'air india',
    'vistara',
    'akasa',
    'flight',
    'oyo',
    'airbnb',
    'booking.com',
    'yatra',
    'redbus',
  ],
  education: [
    'udemy',
    'coursera',
    'unacademy',
    'byju',
    'book',
    'stationery',
    'school',
    'college',
    'tuition',
    'exam',
    'fee',
  ],
  subscriptions: [
    'subscription',
    'apple.com/bill',
    'google play',
    'icloud',
    'chatgpt',
    'openai',
    'adobe',
    'microsoft',
    'canva',
    'linkedin',
  ],
};

// These exact merchant phrases resolve cases where a short brand keyword is
// shared by multiple businesses (for example, Swiggy Food vs Instamart).
const PRECISE_MERCHANT_ALIASES: { merchant: string; category: string }[] = [
  { merchant: 'swiggy instamart', category: 'groceries' },
  { merchant: 'instamart', category: 'groceries' },
  { merchant: 'amazon fresh', category: 'groceries' },
  { merchant: 'amazonupi', category: 'shopping' },
  { merchant: 'uber eats', category: 'food' },
];

export function normalizeMerchantKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AutoCategoryMatch {
  categoryId: number | null;
  matched: boolean;
}

function containsPhrase(text: string, phrase: string): boolean {
  const normalizedText = normalizeMerchantKey(text);
  const normalizedPhrase = normalizeMerchantKey(phrase);
  return Boolean(normalizedPhrase) && ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}

function findUniqueCategoryId(categoryNames: string[], categories: Category[]): number | null {
  const matches = categories.filter((category) =>
    categoryNames.includes(normalizeMerchantKey(category.name))
  );
  return matches.length === 1 ? matches[0].id : null;
}

export function resolveAutoCategoryMatch(
  merchantHint: string,
  note: string,
  categories: Category[],
  learnedRules: Map<string, number>
): AutoCategoryMatch {
  if (categories.length === 0) return { categoryId: null, matched: false };

  const normNote = normalizeMerchantKey(note);
  const normalizedMerchantHint = normalizeMerchantKey(merchantHint);
  const meaningfulNote = normNote.length >= 2 && !['auto logged', 'bank debit', 'unknown merchant'].includes(normNote);
  const merchantText = meaningfulNote ? normNote : normalizedMerchantHint;
  const allMerchantText = `${normNote} ${normalizedMerchantHint}`.trim();

  // 1. Check learned merchant rules from SQLite
  if (meaningfulNote) {
    const exact = learnedRules.get(normNote);
    if (exact && categories.some((c) => c.id === exact)) {
      return { categoryId: exact, matched: true };
    }
  }

  // Learned rules can match a merchant embedded in a bank's longer descriptor,
  // but token boundaries prevent short names matching unrelated words.
  const learnedMatches = Array.from(learnedRules.entries())
    .filter(([key, catId]) =>
      key.length >= 3 &&
      containsPhrase(allMerchantText, key) &&
      categories.some((category) => category.id === catId)
    )
    .map(([, catId]) => catId);
  const uniqueLearnedMatches = [...new Set(learnedMatches)];
  if (uniqueLearnedMatches.length === 1) {
    return { categoryId: uniqueLearnedMatches[0], matched: true };
  }
  if (uniqueLearnedMatches.length > 1) {
    return { categoryId: null, matched: false };
  }

  // Resolve known multi-word merchants before their broader brand keywords.
  const preciseMatches = PRECISE_MERCHANT_ALIASES
    .filter((alias) => containsPhrase(allMerchantText, alias.merchant))
    .map((alias) => alias.category);
  const uniquePreciseMatches = [...new Set(preciseMatches)];
  if (uniquePreciseMatches.length > 0) {
    const preciseCategoryId = findUniqueCategoryId(uniquePreciseMatches, categories);
    return preciseCategoryId !== null
      ? { categoryId: preciseCategoryId, matched: true }
      : { categoryId: null, matched: false };
  }

  // Match complete category names and curated keywords against the merchant
  // label only. Do not classify from unrelated bank boilerplate in the SMS.
  const namedCategories = categories
    .filter((category) => containsPhrase(merchantText, category.name))
    .map((category) => category.id);
  const uniqueNamedCategories = [...new Set(namedCategories)];
  if (uniqueNamedCategories.length === 1) {
    return { categoryId: uniqueNamedCategories[0], matched: true };
  }
  if (uniqueNamedCategories.length > 1) {
    return { categoryId: null, matched: false };
  }

  const keywordCategoryNames = Object.entries(CATEGORY_KEYWORDS)
    .filter(([, keywords]) => keywords.some((keyword) => containsPhrase(merchantText, keyword)))
    .map(([categoryName]) => categoryName);
  const keywordCategoryId = findUniqueCategoryId([...new Set(keywordCategoryNames)], categories);
  if (keywordCategoryId !== null) {
    return { categoryId: keywordCategoryId, matched: true };
  }

  // Unidentified or ambiguous merchants stay in Pending for user approval.
  return { categoryId: null, matched: false };
}

export function resolveAutoCategoryId(
  merchantHint: string,
  note: string,
  categories: Category[],
  learnedRules: Map<string, number>
): number | null {
  return resolveAutoCategoryMatch(merchantHint, note, categories, learnedRules).categoryId;
}
