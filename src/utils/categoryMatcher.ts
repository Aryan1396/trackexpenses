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

export function resolveAutoCategoryMatch(
  merchantHint: string,
  note: string,
  categories: Category[],
  learnedRules: Map<string, number>
): AutoCategoryMatch {
  if (categories.length === 0) return { categoryId: null, matched: false };

  const combined = `${note} ${merchantHint}`.toLowerCase();
  const normNote = normalizeMerchantKey(note);

  // 1. Check learned merchant rules from SQLite
  if (normNote && normNote !== 'auto logged') {
    const exact = learnedRules.get(normNote);
    if (exact && categories.some((c) => c.id === exact)) {
      return { categoryId: exact, matched: true };
    }
    for (const [key, catId] of learnedRules.entries()) {
      if (key.length >= 3 && combined.includes(key) && categories.some((c) => c.id === catId)) {
        return { categoryId: catId, matched: true };
      }
    }
  }

  // 2. Check direct category name match (works for custom categories too!)
  for (const cat of categories) {
    const catName = cat.name.toLowerCase().trim();
    if (catName.length >= 3 && combined.includes(catName)) {
      return { categoryId: cat.id, matched: true };
    }
  }

  // 3. Check keyword dictionary against existing categories
  for (const cat of categories) {
    const key = cat.name.toLowerCase().trim();
    const keywords = CATEGORY_KEYWORDS[key];
    if (keywords && keywords.some((kw) => combined.includes(kw))) {
      return { categoryId: cat.id, matched: true };
    }
  }

  // 4. Also check if any keyword bucket matches a category with a partial name
  for (const [bucket, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some((kw) => combined.includes(kw))) {
      const target = categories.find((c) => c.name.toLowerCase().includes(bucket));
      if (target) return { categoryId: target.id, matched: true };
    }
  }

  // 5. Unidentified — do NOT guess or auto-save; hold in Pending List for user approval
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
