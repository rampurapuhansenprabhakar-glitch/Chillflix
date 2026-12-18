export type WatchMood =
  | 'cozy'
  | 'laugh'
  | 'thriller'
  | 'mind_bending'
  | 'epic'
  | 'nostalgia';

export type WatchFormat = 'all' | 'movie' | 'series' | 'anime';

export interface MoviePick {
  id: string;
  title: string;
  year: number;
  kind: 'movie' | 'series' | 'anime';
  runtimeMin: number;
  ageRating: string;
  language: string;
  verdict: string;
  moods: WatchMood[];
  postCreditsNote: string;
  vibeTags: string[];
  legalNote: string;
}

export const WATCH_MOOD_META: Record<
  WatchMood,
  { label: string; emoji: string; hint: string }
> = {
  cozy: { label: 'Cozy & Warm', emoji: '☕', hint: 'Comfort watches & heart' },
  laugh: { label: 'Pure Laughs', emoji: '😂', hint: 'Chaotic comedies & banter' },
  thriller: { label: 'Edge of Seat', emoji: '🕵️', hint: 'Mysteries & tension' },
  mind_bending: { label: 'Mind-Bending', emoji: '🌀', hint: 'Twists & sci-fi puzzles' },
  epic: { label: 'Big Night Epic', emoji: '🔥', hint: 'Hype spectacles & action' },
  nostalgia: { label: 'Gang Nostalgia', emoji: '🎞️', hint: 'Classic crowd-pleasers' },
};

/**
 * Metadata-only watch guide inspired by quick-verdict discovery platforms.
 * ADDA never hosts, streams, or distributes copyrighted media files.
 */
export const CURATED_WATCH_GUIDE: MoviePick[] = [
  {
    id: 'knives-out',
    title: 'Knives Out',
    year: 2019,
    kind: 'movie',
    runtimeMin: 130,
    ageRating: 'PG-13',
    language: 'English',
    verdict: 'Crowd-Pleaser Must-Watch',
    moods: ['thriller', 'laugh'],
    postCreditsNote: 'No post-credits scene',
    vibeTags: ['Whodunit', 'Sharp Humor', 'Group Guessing'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'rrr',
    title: 'RRR',
    year: 2022,
    kind: 'movie',
    runtimeMin: 187,
    ageRating: 'NR / UA',
    language: 'Telugu',
    verdict: 'Maximum Theatre Hype',
    moods: ['epic', 'nostalgia'],
    postCreditsNote: 'Mid-credits celebration song',
    vibeTags: ['Bromance', 'Jaw-Drop Action', 'Interval Bang'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'ee-nagaraniki-emaindi',
    title: 'Ee Nagaraniki Emaindi',
    year: 2018,
    kind: 'movie',
    runtimeMin: 122,
    ageRating: 'U/A',
    language: 'Telugu',
    verdict: 'Ultimate Gang Hangout Film',
    moods: ['laugh', 'cozy', 'nostalgia'],
    postCreditsNote: 'Bloopers during credits',
    vibeTags: ['Road Trip', 'College Friends', 'Endless Memes'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: '3-idiots',
    title: '3 Idiots',
    year: 2009,
    kind: 'movie',
    runtimeMin: 170,
    ageRating: 'PG-13',
    language: 'Hindi',
    verdict: 'Timeless Rewatch Classic',
    moods: ['laugh', 'cozy', 'nostalgia'],
    postCreditsNote: 'No post-credits scene',
    vibeTags: ['Hostel Life', 'Feel-Good', 'Sing-Along'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'spider-verse',
    title: 'Spider-Man: Into the Spider-Verse',
    year: 2018,
    kind: 'movie',
    runtimeMin: 117,
    ageRating: 'PG',
    language: 'English',
    verdict: '10/10 Visual Feast',
    moods: ['epic', 'cozy', 'mind_bending'],
    postCreditsNote: '1 funny post-credits scene',
    vibeTags: ['Animation', 'Soundtrack', 'Fast Paced'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'andhadhun',
    title: 'Andhadhun',
    year: 2018,
    kind: 'movie',
    runtimeMin: 139,
    ageRating: 'TV-14',
    language: 'Hindi',
    verdict: 'Wild Twist Every 15 Mins',
    moods: ['thriller', 'mind_bending', 'laugh'],
    postCreditsNote: 'Debate-worthy ending',
    vibeTags: ['Dark Comedy', 'Plot Twists', 'Group Reaction'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'game-night',
    title: 'Game Night',
    year: 2018,
    kind: 'movie',
    runtimeMin: 100,
    ageRating: 'R',
    language: 'English',
    verdict: 'Short, Punchy & Hilarious',
    moods: ['laugh', 'thriller'],
    postCreditsNote: '1 mid-credits + 1 post-credits scene',
    vibeTags: ['Under 100 Min', 'Chaos', 'Zero Slow Parts'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'your-name',
    title: 'Your Name (Kimi no Na wa)',
    year: 2016,
    kind: 'anime',
    runtimeMin: 106,
    ageRating: 'PG',
    language: 'Japanese',
    verdict: 'Emotional Masterpiece',
    moods: ['cozy', 'mind_bending', 'nostalgia'],
    postCreditsNote: 'No post-credits scene',
    vibeTags: ['Anime Film', 'Time Twist', 'Gorgeous OST'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'brooklyn-99',
    title: 'Brooklyn Nine-Nine (2-Ep Marathon)',
    year: 2013,
    kind: 'series',
    runtimeMin: 44,
    ageRating: 'TV-14',
    language: 'English',
    verdict: 'Zero-Commitment Cozy Laughs',
    moods: ['laugh', 'cozy'],
    postCreditsNote: 'Quick cold opens',
    vibeTags: ['Quick Episodes', 'Halloween Heists', 'Ensemble'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'dark-s1',
    title: 'Dark (Pilot Double-Bill)',
    year: 2017,
    kind: 'series',
    runtimeMin: 96,
    ageRating: 'TV-MA',
    language: 'German / English',
    verdict: 'Peak Brain-Melter',
    moods: ['mind_bending', 'thriller'],
    postCreditsNote: 'Keep a family-tree note open',
    vibeTags: ['Time Puzzle', 'Atmospheric', 'Theory Crafting'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'spy-x-family',
    title: 'SPY x FAMILY (First 3 Eps)',
    year: 2022,
    kind: 'anime',
    runtimeMin: 72,
    ageRating: 'TV-14',
    language: 'Japanese',
    verdict: 'Wholesome Chaos for Any Group',
    moods: ['cozy', 'laugh'],
    postCreditsNote: 'Occasional end-tag stingers',
    vibeTags: ['Under 75 Min', 'Found Family', 'Easy Watch'],
    legalNote: 'Play from your own legal library or licensed subscription.',
  },
  {
    id: 'spring-blender',
    title: 'Spring (Blender Open Short Film)',
    year: 2019,
    kind: 'movie',
    runtimeMin: 8,
    ageRating: 'G',
    language: 'No Dialogue',
    verdict: 'Free 8-Min Sync Test Film',
    moods: ['cozy', 'epic'],
    postCreditsNote: 'Creative Commons CC-BY (YouTube/MP4)',
    vibeTags: ['8 Minutes', 'Free Open Movie', 'Instant Sync Test'],
    legalNote: 'Free open-source Blender Studio film (CC-BY).',
  },
];

export interface RecommendMoviesQuery {
  mood: WatchMood;
  secondMood?: WatchMood;
  maxRuntimeMin?: number;
  format?: WatchFormat;
  excludeIds?: string[];
  limit?: number;
}

export function recommendMovies(query: RecommendMoviesQuery): MoviePick[] {
  const {
    mood,
    secondMood,
    maxRuntimeMin,
    format = 'all',
    excludeIds = [],
    limit = 3,
  } = query;

  const excluded = new Set(excludeIds);

  const candidates = CURATED_WATCH_GUIDE.filter((item) => {
    if (excluded.has(item.id)) return false;
    if (format !== 'all' && item.kind !== format) return false;
    if (typeof maxRuntimeMin === 'number' && maxRuntimeMin > 0 && item.runtimeMin > maxRuntimeMin) {
      return false;
    }
    return true;
  });

  const scored = candidates.map((item) => {
    let score = 0;
    const hasFirst = item.moods.includes(mood);
    const hasSecond = secondMood ? item.moods.includes(secondMood) : false;

    if (hasFirst && hasSecond) score += 10; // Perfect Gang Blend match
    else if (hasFirst) score += 6;
    else if (hasSecond) score += 4;

    // Slight tie-breaker for shorter or crowd-pleasing picks when constrained
    if (typeof maxRuntimeMin === 'number' && item.runtimeMin <= maxRuntimeMin * 0.85) {
      score += 1;
    }

    return { item, score };
  });

  return scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.runtimeMin - b.item.runtimeMin)
    .slice(0, limit)
    .map((entry) => entry.item);
}
