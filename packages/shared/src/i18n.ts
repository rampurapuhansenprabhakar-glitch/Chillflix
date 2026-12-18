import type { SupportedLocale } from './constants.js';

export interface TranslationDictionary {
  brandName: string;
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  createRoomCta: string;
  joinRoomCta: string;
  privacyStatement: string;
  maxCapacityBadge: string;
  howItWorksTitle: string;
  featuresTitle: string;
}

export const TRANSLATIONS: Record<SupportedLocale, TranslationDictionary> = {
  en: {
    brandName: 'ADDA',
    tagline: "Our gang's regular adda, wherever we are.",
    heroTitle: 'Pull up a chair. Your gang is already here.',
    heroSubtitle:
      'Private, zero-friction hangout rooms for up to 10 friends. Talk face-to-face, watch your own movies in tight sync, and play party games together—right in the browser.',
    createRoomCta: 'Start a Room',
    joinRoomCta: 'Join with Code',
    privacyStatement:
      'ADDA does not host, store, or distribute movies, and never records your calls. Rooms stay private to people with your code or link.',
    maxCapacityBadge: 'Up to 10 friends • No account needed',
    howItWorksTitle: 'In your adda in 10 seconds',
    featuresTitle: 'Everything your hangout needs in one room',
  },
  // Ready for Phase 7 localization expansion (Telugu & Hindi placeholders fall back to English cleanly)
  te: {
    brandName: 'ADDA',
    tagline: 'ఎక్కడున్నా మన గ్యాంగ్ అడ్డా ఇదే.',
    heroTitle: 'Pull up a chair. Your gang is already here.',
    heroSubtitle:
      'Private, zero-friction hangout rooms for up to 10 friends. Talk face-to-face, watch your own movies in tight sync, and play party games together—right in the browser.',
    createRoomCta: 'Start a Room',
    joinRoomCta: 'Join with Code',
    privacyStatement:
      'ADDA does not host, store, or distribute movies, and never records your calls. Rooms stay private to people with your code or link.',
    maxCapacityBadge: 'Up to 10 friends • No account needed',
    howItWorksTitle: 'In your adda in 10 seconds',
    featuresTitle: 'Everything your hangout needs in one room',
  },
  hi: {
    brandName: 'ADDA',
    tagline: 'हमारा अपना अड्डा, चाहे हम कहीं भी हों।',
    heroTitle: 'Pull up a chair. Your gang is already here.',
    heroSubtitle:
      'Private, zero-friction hangout rooms for up to 10 friends. Talk face-to-face, watch your own movies in tight sync, and play party games together—right in the browser.',
    createRoomCta: 'Start a Room',
    joinRoomCta: 'Join with Code',
    privacyStatement:
      'ADDA does not host, store, or distribute movies, and never records your calls. Rooms stay private to people with your code or link.',
    maxCapacityBadge: 'Up to 10 friends • No account needed',
    howItWorksTitle: 'In your adda in 10 seconds',
    featuresTitle: 'Everything your hangout needs in one room',
  },
};
