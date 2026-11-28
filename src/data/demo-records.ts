// DEMO DATA. Real records, but BPM and key values are PLACEHOLDERS.
// This whole file gets replaced by the Supabase database in the next step.

import { SOURCES } from "@/config/site";
import type { DigRecord, Mode } from "@/lib/types";

const YT = SOURCES.youtube;
const IA = SOURCES.archive;

type MusicRow = [string, string, number, string, string[], string, string, number | null, number | null, Mode | null];
type TalkRow = [string, string, number, string[], string, string, string];

const MUSIC: MusicRow[] = [
  ["James Brown", "Funky Drummer", 1970, "Funk / Soul", ["Funk"], "US", "King", 101, 7, "min"],
  ["The Winstons", "Amen, Brother", 1969, "Funk / Soul", ["Soul", "Breaks"], "US", "Metromedia", 136, null, null],
  ["Lyn Collins", "Think (About It)", 1972, "Funk / Soul", ["Funk"], "US", "People", 113, 9, "min"],
  ["Incredible Bongo Band", "Apache", 1973, "Funk / Soul", ["Funk", "Breaks"], "US", "Pride", 118, 4, "min"],
  ["Bob James", "Nautilus", 1974, "Jazz", ["Jazz-Funk"], "US", "CTI", 94, 10, "min"],
  ["Isaac Hayes", "Walk On By", 1969, "Funk / Soul", ["Soul"], "US", "Enterprise", 76, 5, "min"],
  ["Ahmad Jamal", "Swahililand", 1974, "Jazz", ["Soul-Jazz"], "US", "20th Century", 88, 3, "maj"],
  ["Roy Ayers Ubiquity", "Everybody Loves the Sunshine", 1976, "Jazz", ["Jazz-Funk", "Soul"], "US", "Polydor", 80, 5, "min"],
  ["Bill Withers", "Ain't No Sunshine", 1971, "Funk / Soul", ["Soul"], "US", "Sussex", 78, 9, "min"],
  ["Skull Snaps", "It's a New Day", 1973, "Funk / Soul", ["Soul", "Breaks"], "US", "GSF", 96, null, null],
  ["Melvin Bliss", "Synthetic Substitution", 1973, "Funk / Soul", ["Funk", "Breaks"], "US", "Sunburst", 98, 2, "min"],
  ["Ann Peebles", "I Can't Stand the Rain", 1973, "Funk / Soul", ["Soul"], "US", "Hi", 100, 11, "min"],
  ["Curtis Mayfield", "Move On Up", 1970, "Funk / Soul", ["Soul", "Funk"], "US", "Curtom", 140, 10, "maj"],
  ["The Meters", "Cissy Strut", 1969, "Funk / Soul", ["Funk"], "US", "Josie", 92, 9, "maj"],
  ["Booker T. & the M.G.s", "Green Onions", 1962, "Funk / Soul", ["Soul"], "US", "Stax", 137, 5, "min"],
  ["Fela Kuti", "Water No Get Enemy", 1975, "Folk, World, & Country", ["Afrobeat"], "Africa", "EMI Nigeria", 104, 2, "min"],
  ["Mulatu Astatke", "Yègellé Tezeta", 1969, "Jazz", ["Ethio-Jazz"], "Africa", "Amha", null, null, null],
  ["William Onyeabor", "Fantastic Man", 1977, "Folk, World, & Country", ["Afrobeat"], "Africa", "Wilfilms", 124, 0, "min"],
  ["Marcos Valle", "Estrelar", 1983, "Latin", ["MPB"], "Brazil", "Som Livre", 120, 4, "min"],
  ["Azymuth", "Jazz Carnival", 1979, "Jazz", ["Jazz-Funk"], "Brazil", "Milestone", 128, 7, "min"],
  ["Jorge Ben", "Mas Que Nada", 1963, "Latin", ["Samba", "Bossa Nova"], "Brazil", "Philips", null, null, null],
  ["Serge Gainsbourg", "Melody", 1971, "Pop", ["Chanson", "Psychedelic"], "Europe", "Philips", 72, 4, "min"],
  ["Ryo Fukui", "Early Summer", 1976, "Jazz", ["Hard Bop"], "Japan", "Trio", 84, 8, "maj"],
  ["Tatsuro Yamashita", "Sparkle", 1982, "Pop", ["City Pop"], "Japan", "Moon", 123, 1, "maj"],
  ["Mariya Takeuchi", "Plastic Love", 1984, "Pop", ["City Pop"], "Japan", "Moon", 117, 0, "min"],
  ["Galt MacDermot", "Coffee Cold", 1966, "Jazz", ["Soul-Jazz"], "US", "Kilmarnock", 90, null, null],
  ["Joe Cuba Sextet", "Bang! Bang!", 1966, "Latin", ["Boogaloo"], "US", "Tico", 122, 7, "maj"],
  ["David Axelrod", "The Edge", 1968, "Stage & Screen", ["Soundtrack"], "US", "Capitol", 86, 2, "min"],
  ["Alessandro Alessandroni", "Dark Mood", 1972, "Stage & Screen", ["Library"], "Europe", "Rotary", null, 11, "min"],
  ["Ebo Taylor", "Heaven", 1977, "Folk, World, & Country", ["Highlife", "Afrobeat"], "Africa", "Essiebons", 108, null, null],
  ["Lonnie Smith", "Move Your Hand", 1969, "Jazz", ["Soul-Jazz"], "US", "Blue Note", 106, 5, "maj"],
  ["Miles Davis", "So What", 1959, "Jazz", ["Modal"], "US", "Columbia", 136, 2, "min"],
  ["Marvin Gaye", "What's Going On", 1971, "Funk / Soul", ["Soul"], "US", "Tamla", 102, 4, "maj"],
  ["Nina Simone", "Mississippi Goddam", 1964, "Jazz", ["Soul-Jazz"], "US", "Philips", null, null, null],
  ["The Edwin Hawkins Singers", "Oh Happy Day", 1969, "Funk / Soul", ["Gospel"], "US", "Pavilion", null, 8, "maj"],
  ["Sun Ra", "Space Is the Place", 1973, "Jazz", ["Free Jazz"], "US", "Blue Thumb", null, null, null],
  ["James Brown", "Santa Claus Go Straight to the Ghetto", 1968, "Funk / Soul", ["Funk"], "US", "King", 96, 10, "maj"],
];

const TALK: TalkRow[] = [
  ["Orson Welles & The Mercury Theatre", "The War of the Worlds", 1938, ["Radioplay", "Dialogue"], "US", "CBS radio broadcast", IA],
  ["Franklin D. Roosevelt", "Fireside Chat on the Banking Crisis", 1933, ["Speech"], "US", "Radio broadcast", IA],
  ["NASA", "Apollo 11 air-to-ground audio", 1969, ["Dialogue"], "US", "NASA", IA],
  ["Ken Nordine", "Word Jazz", 1957, ["Spoken Word", "Monolog"], "US", "Dot", YT],
  ["Gil Scott-Heron", "The Revolution Will Not Be Televised", 1970, ["Poetry", "Spoken Word"], "US", "Flying Dutchman", YT],
  ["The Last Poets", "When the Revolution Comes", 1970, ["Poetry", "Spoken Word"], "US", "Douglas", YT],
  ["Lenny Bruce", "The Sick Humor of Lenny Bruce", 1959, ["Comedy", "Monolog"], "US", "Fantasy", YT],
  ["Lord Buckley", "Hipsters, Flipsters and Finger-Poppin' Daddies", 1955, ["Comedy", "Monolog"], "US", "RCA Victor", YT],
  ["Redd Foxx", "Laff of the Party", 1956, ["Comedy"], "US", "Dooto", YT],
  ["Moms Mabley", "Moms Mabley at the U.N.", 1961, ["Comedy"], "US", "Chess", YT],
  ["Martin Luther King Jr.", "I Have a Dream", 1963, ["Speech"], "US", "Gordy", YT],
  ["Casablanca (film)", "Dialogue from the film", 1942, ["Dialogue"], "US", "Warner Bros.", YT],
];

/** Wildcard themes per title. */
const THEMES: Record<string, string[]> = {
  "What's Going On": ["Political", "Protest"],
  "Mississippi Goddam": ["Political", "Protest"],
  "Oh Happy Day": ["Religious"],
  "Space Is the Place": ["Space"],
  "Santa Claus Go Straight to the Ghetto": ["Holiday"],
  "The Revolution Will Not Be Televised": ["Political", "Protest"],
  "When the Revolution Comes": ["Political", "Protest"],
  "I Have a Dream": ["Political", "Protest"],
  "Fireside Chat on the Banking Crisis": ["Political"],
  "Apollo 11 air-to-ground audio": ["Space", "Field Recording"],
  "The War of the Worlds": ["Space"],
  "Water No Get Enemy": ["Political"],
};

export const DEMO_RECORDS: DigRecord[] = [
  ...MUSIC.map((m, i): DigRecord => ({
    id: `m${i}`,
    kind: "music",
    artist: m[0],
    title: m[1],
    year: m[2],
    genre: m[3],
    styles: m[4],
    region: m[5],
    label: m[6],
    bpm: m[7],
    key: m[8] == null || m[9] == null ? null : { root: m[8], mode: m[9] },
    source: YT,
    themes: THEMES[m[1]] ?? [],
    youtubeId: null,
    discogsReleaseId: null,
    masterRights: [],
    publishingRights: [],
    writers: [],
  })),
  ...TALK.map((t, i): DigRecord => ({
    id: `t${i}`,
    kind: "talk",
    artist: t[0],
    title: t[1],
    year: t[2],
    genre: "Non-Music",
    styles: t[3],
    region: t[4],
    label: t[5],
    source: t[6],
    bpm: null,
    key: null,
    themes: THEMES[t[1]] ?? [],
    youtubeId: null,
    discogsReleaseId: null,
    masterRights: [],
    publishingRights: [],
    writers: [],
  })),
];
