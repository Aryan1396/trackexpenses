export type AppLanguage = 'en' | 'gu' | 'hi';

export type TranslationKey =
  | 'nav_home'
  | 'nav_calendar'
  | 'nav_pending'
  | 'nav_category'
  | 'nav_settings'
  | 'good_morning'
  | 'good_afternoon'
  | 'good_evening'
  | 'expense'
  | 'income'
  | 'accounts'
  | 'plan'
  | 'khata'
  | 'language_label'
  | 'security_label';

const DICTIONARY: Record<AppLanguage, Record<TranslationKey, string>> = {
  en: {
    nav_home: 'Home',
    nav_calendar: 'Calendar',
    nav_pending: 'Pending',
    nav_category: 'Category',
    nav_settings: 'Settings',
    good_morning: 'Good morning',
    good_afternoon: 'Good afternoon',
    good_evening: 'Good evening',
    expense: 'Expense',
    income: 'Income',
    accounts: 'Accounts',
    plan: 'Plan',
    khata: 'Khata',
    language_label: 'App Language',
    security_label: 'App PIN Lock',
  },
  gu: {
    nav_home: 'હોમ',
    nav_calendar: 'કેલેન્ડર',
    nav_pending: 'બાકી',
    nav_category: 'કેટેગરી',
    nav_settings: 'સેટિંગ્સ',
    good_morning: 'શુભ સવાર',
    good_afternoon: 'શુભ બપોર',
    good_evening: 'શુભ સાંજ',
    expense: 'ખર્ચ',
    income: 'આવક',
    accounts: 'ખાતા',
    plan: 'પ્લાન',
    khata: 'ખાતાવહી',
    language_label: 'એપની ભાષા',
    security_label: 'એપ પિન લોક',
  },
  hi: {
    nav_home: 'होम',
    nav_calendar: 'कैलेंडर',
    nav_pending: 'बाकी',
    nav_category: 'श्रेणी',
    nav_settings: 'सेटिंग्स',
    good_morning: 'सुप्रभात',
    good_afternoon: 'नमस्कार',
    good_evening: 'शुभ संध्या',
    expense: 'खर्च',
    income: 'आय',
    accounts: 'खाते',
    plan: 'प्लान',
    khata: 'खाता',
    language_label: 'ऐप की भाषा',
    security_label: 'ऐप पिन लॉक',
  },
};

export function t(lang: AppLanguage | undefined, key: TranslationKey): string {
  const safeLang: AppLanguage = lang === 'gu' || lang === 'hi' ? lang : 'en';
  return DICTIONARY[safeLang][key] ?? DICTIONARY.en[key];
}
