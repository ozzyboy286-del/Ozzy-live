export type VoiceGender = "female" | "male";

export interface VoiceCountry {
  code: string;
  name: string;
  langCode: string;
  accentDesc: string;
  sampleText: string;
}

export interface VoicePersona {
  id: string;
  countryCode: string;
  displayName: string;
  gender: VoiceGender;
  geminiVoice: "Kore" | "Zephyr" | "Aoede" | "Leda" | "Puck" | "Charon" | "Fenrir" | "Orus";
  trait: string;
  stylePrompt: string;
}

export const VOICE_COUNTRIES: VoiceCountry[] = [
  {
    code: "FR",
    name: "France",
    langCode: "fr",
    accentDesc: "French native speaker from France",
    sampleText: "Salut ! J'espère que tu vas bien, on se retrouve un peu plus tard ?",
  },
  {
    code: "IT",
    name: "Italie",
    langCode: "it",
    accentDesc: "Italian native speaker from Italy",
    sampleText: "Ciao! Come stai oggi? Ci sentiamo più tardi per organizzarci!",
  },
  {
    code: "ES",
    name: "Espagne",
    langCode: "es",
    accentDesc: "Spanish native speaker from Spain",
    sampleText: "¡Hola! ¿Qué tal va tu día? Avísame cuando estés libre para hablar.",
  },
  {
    code: "US",
    name: "États-Unis",
    langCode: "en",
    accentDesc: "American English native speaker",
    sampleText: "Hey! Just checking in, let me know when you're free to catch up!",
  },
  {
    code: "GB",
    name: "Royaume-Uni",
    langCode: "en",
    accentDesc: "British English native speaker",
    sampleText: "Hi there! Hope you're having a lovely day, give me a call when you can.",
  },
  {
    code: "DE",
    name: "Allemagne",
    langCode: "de",
    accentDesc: "German native speaker from Germany",
    sampleText: "Hallo! Wie geht es dir heute? Sag mir Bescheid, wenn du Zeit hast.",
  },
  {
    code: "PT",
    name: "Portugal",
    langCode: "pt",
    accentDesc: "European Portuguese native speaker",
    sampleText: "Olá! Tudo bem contigo? Diz-me quando puderes falar um pouco.",
  },
  {
    code: "BR",
    name: "Brésil",
    langCode: "pt",
    accentDesc: "Brazilian Portuguese native speaker",
    sampleText: "Oi! Tudo bem por aí? Me avisa quando você puder conversar!",
  },
  {
    code: "MA",
    name: "Monde arabe",
    langCode: "ar",
    accentDesc: "Warm Arabic native speaker",
    sampleText: "مرحبا! كيف حالك اليوم؟ أخبرني عندما تكون متفرغا لنتحدث.",
  },
  {
    code: "JP",
    name: "Japon",
    langCode: "ja",
    accentDesc: "Japanese native speaker from Japan",
    sampleText: "こんにちは！元気ですか？時間ができたら連絡してね。",
  },
  {
    code: "KR",
    name: "Corée du Sud",
    langCode: "ko",
    accentDesc: "Korean native speaker from South Korea",
    sampleText: "안녕! 오늘 잘 지내고 있어? 시간 날 때 연락해 줘!",
  },
  {
    code: "CN",
    name: "Chine",
    langCode: "zh",
    accentDesc: "Mandarin Chinese native speaker",
    sampleText: "你好！你今天怎么样？有空的时候给我发个消息吧。",
  },
  {
    code: "RU",
    name: "Russie",
    langCode: "ru",
    accentDesc: "Russian native speaker",
    sampleText: "Привет! Как у тебя дела сегодня? Напиши, как освободишься.",
  },
  {
    code: "NL",
    name: "Pays-Bas",
    langCode: "nl",
    accentDesc: "Dutch native speaker",
    sampleText: "Hoi! Hoe gaat het vandaag? Laat me weten wanneer je tijd hebt.",
  },
  {
    code: "TR",
    name: "Turquie",
    langCode: "tr",
    accentDesc: "Turkish native speaker",
    sampleText: "Merhaba! Bugün nasılsın? Müsait olduğunda bana haber ver.",
  },
  {
    code: "PL",
    name: "Pologne",
    langCode: "pl",
    accentDesc: "Polish native speaker",
    sampleText: "Cześć! Jak się dzisiaj masz? Daj znać, kiedy będziesz mieć chwilę.",
  },
  {
    code: "IN",
    name: "Inde",
    langCode: "hi",
    accentDesc: "Indian native speaker",
    sampleText: "नमस्ते! आज आप कैसे हैं? जब समय मिले तो मुझे बताइएगा।",
  },
];

const COUNTRY_PERSONAS: Record<
  string,
  {
    female: Array<{ name: string; voice: VoicePersona["geminiVoice"]; trait: string; vibe: string }>;
    male: Array<{ name: string; voice: VoicePersona["geminiVoice"]; trait: string; vibe: string }>;
  }
> = {
  FR: {
    female: [
      { name: "Camille", voice: "Zephyr", trait: "Douce & spontanée", vibe: "young French woman sending a warm, relaxed WhatsApp voice note to a close friend" },
      { name: "Léa", voice: "Aoede", trait: "Chaleureuse & expressive", vibe: "friendly French woman speaking naturally with lively Parisian cadence" },
      { name: "Claire", voice: "Kore", trait: "Posée & claire", vibe: "calm, articulate French woman speaking warmly in an everyday conversation" },
    ],
    male: [
      { name: "Lucas", voice: "Puck", trait: "Jeune & dynamique", vibe: "young French man talking casually and energetically in a voice message" },
      { name: "Thomas", voice: "Charon", trait: "Calme & rassurant", vibe: "relaxed French man with a warm, grounded natural voice" },
      { name: "Antoine", voice: "Fenrir", trait: "Expressif & proche", vibe: "friendly French man speaking spontaneously like to a friend" },
    ],
  },
  IT: {
    female: [
      { name: "Giulia", voice: "Aoede", trait: "Expressive & spontanée", vibe: "warm, expressive young Italian woman speaking naturally with authentic Italian melody" },
      { name: "Sofia", voice: "Zephyr", trait: "Douce & souriante", vibe: "gentle, smiling Italian woman sending a casual voice note to a friend" },
      { name: "Chiara", voice: "Leda", trait: "Fluide & chaleureuse", vibe: "natural Italian woman speaking smoothly and warmly in everyday life" },
    ],
    male: [
      { name: "Marco", voice: "Charon", trait: "Calme & chaleureux", vibe: "warm, grounded Italian man speaking naturally and effortlessly" },
      { name: "Matteo", voice: "Puck", trait: "Jeune & vivant", vibe: "friendly young Italian man talking with natural Mediterranean energy" },
      { name: "Lorenzo", voice: "Fenrir", trait: "Profond & posé", vibe: "authentic Italian man with a rich, conversational human voice" },
    ],
  },
  ES: {
    female: [
      { name: "Lucía", voice: "Aoede", trait: "Vive & souriante", vibe: "warm, cheerful Spanish woman speaking casually with natural rhythm" },
      { name: "Carmen", voice: "Kore", trait: "Posée & chaleureuse", vibe: "friendly Spanish woman speaking clearly and naturally" },
      { name: "Sofía", voice: "Zephyr", trait: "Douce & proche", vibe: "relaxed young Spanish woman sending a voice message" },
    ],
    male: [
      { name: "Javier", voice: "Fenrir", trait: "Chaleureux & naturel", vibe: "expressive, friendly Spanish man speaking conversationally" },
      { name: "Mateo", voice: "Puck", trait: "Jeune & spontané", vibe: "young Spanish man talking naturally with a smile" },
      { name: "Diego", voice: "Charon", trait: "Calme & profond", vibe: "calm, sincere Spanish man speaking naturally" },
    ],
  },
  US: {
    female: [
      { name: "Chloe", voice: "Zephyr", trait: "Jeune & naturelle", vibe: "young American woman sending a casual, friendly voice note" },
      { name: "Emma", voice: "Aoede", trait: "Souriante & fluide", vibe: "warm American woman speaking effortlessly and expressively" },
      { name: "Hannah", voice: "Kore", trait: "Calme & posée", vibe: "clear, warm American woman talking conversationally" },
    ],
    male: [
      { name: "Liam", voice: "Puck", trait: "Amical & dynamique", vibe: "friendly young American man talking casually" },
      { name: "Noah", voice: "Charon", trait: "Calme & sincère", vibe: "grounded, relaxed American man speaking naturally" },
      { name: "Mason", voice: "Orus", trait: "Naturel & posé", vibe: "authentic American man speaking in a natural everyday tone" },
    ],
  },
  GB: {
    female: [
      { name: "Olivia", voice: "Kore", trait: "Élégante & douce", vibe: "warm British woman speaking naturally and clearly" },
      { name: "Amelia", voice: "Leda", trait: "Spontanée & proche", vibe: "friendly British woman sending an everyday voice note" },
      { name: "Clara", voice: "Aoede", trait: "Expressive & claire", vibe: "lively, natural British woman speaking warmly" },
    ],
    male: [
      { name: "Oliver", voice: "Charon", trait: "Posé & chaleureux", vibe: "warm, polite British man speaking naturally" },
      { name: "Arthur", voice: "Orus", trait: "Calme & naturel", vibe: "relaxed British man in everyday conversation" },
      { name: "Harry", voice: "Puck", trait: "Jeune & amical", vibe: "friendly young British man speaking casually" },
    ],
  },
  DE: {
    female: [
      { name: "Hannah", voice: "Kore", trait: "Douce & naturelle", vibe: "warm German woman speaking casually and smoothly" },
      { name: "Mia", voice: "Zephyr", trait: "Jeune & souriante", vibe: "friendly young German woman sending a voice message" },
      { name: "Lena", voice: "Leda", trait: "Claire & posée", vibe: "calm, approachable German woman" },
    ],
    male: [
      { name: "Lukas", voice: "Puck", trait: "Jeune & direct", vibe: "friendly young German man talking naturally" },
      { name: "Jonas", voice: "Charon", trait: "Calme & posé", vibe: "warm, relaxed German man speaking conversationally" },
      { name: "Maximilian", voice: "Fenrir", trait: "Chaleureux & franc", vibe: "sincere German man speaking naturally" },
    ],
  },
  PT: {
    female: [
      { name: "Beatriz", voice: "Leda", trait: "Douce & posée", vibe: "warm Portuguese woman speaking softly and naturally" },
      { name: "Inês", voice: "Zephyr", trait: "Souriante & fluide", vibe: "friendly young Portuguese woman in conversation" },
    ],
    male: [
      { name: "Tiago", voice: "Charon", trait: "Calme & naturel", vibe: "grounded Portuguese man speaking warmly" },
      { name: "Diogo", voice: "Puck", trait: "Jeune & amical", vibe: "friendly young Portuguese man talking casually" },
    ],
  },
  BR: {
    female: [
      { name: "Helena", voice: "Aoede", trait: "Souriante & chaleureuse", vibe: "warm, musical Brazilian woman speaking joyfully and naturally" },
      { name: "Juliana", voice: "Zephyr", trait: "Douce & spontanée", vibe: "friendly young Brazilian woman sending a casual voice note" },
    ],
    male: [
      { name: "Gabriel", voice: "Puck", trait: "Chaleureux & vivant", vibe: "friendly, relaxed Brazilian man talking naturally" },
      { name: "Rafael", voice: "Fenrir", trait: "Calme & amical", vibe: "warm Brazilian man speaking smoothly" },
    ],
  },
  MA: {
    female: [
      { name: "Nadia", voice: "Kore", trait: "Chaleureuse & posée", vibe: "warm, friendly Arabic woman speaking naturally and gently" },
      { name: "Yasmine", voice: "Aoede", trait: "Douce & expressive", vibe: "expressive young Arabic woman talking casually" },
    ],
    male: [
      { name: "Karim", voice: "Charon", trait: "Calme & respectueux", vibe: "warm, calm Arabic man speaking naturally" },
      { name: "Sami", voice: "Fenrir", trait: "Amical & chaleureux", vibe: "friendly Arabic man speaking like to a close friend" },
    ],
  },
  JP: {
    female: [
      { name: "Sakura", voice: "Zephyr", trait: "Douce & polie", vibe: "gentle, polite Japanese woman speaking softly and naturally" },
      { name: "Aoi", voice: "Leda", trait: "Claire & naturelle", vibe: "warm Japanese woman talking comfortably" },
    ],
    male: [
      { name: "Kenji", voice: "Charon", trait: "Calme & posé", vibe: "calm, warm Japanese man speaking naturally" },
      { name: "Haruto", voice: "Puck", trait: "Jeune & amical", vibe: "friendly young Japanese man talking casually" },
    ],
  },
  KR: {
    female: [
      { name: "Ji-yeon", voice: "Zephyr", trait: "Douce & souriante", vibe: "friendly young Korean woman speaking warmly and naturally" },
      { name: "Hana", voice: "Aoede", trait: "Expressive & vive", vibe: "lively Korean woman sending a casual voice note" },
    ],
    male: [
      { name: "Min-ho", voice: "Puck", trait: "Jeune & amical", vibe: "friendly young Korean man talking casually" },
      { name: "Joon", voice: "Charon", trait: "Calme & doux", vibe: "warm, calm Korean man speaking naturally" },
    ],
  },
  CN: {
    female: [
      { name: "Mei", voice: "Leda", trait: "Douce & claire", vibe: "warm, gentle Mandarin-speaking woman talking naturally" },
      { name: "Lin", voice: "Kore", trait: "Posée & chaleureuse", vibe: "calm, friendly Chinese woman speaking conversationally" },
    ],
    male: [
      { name: "Wei", voice: "Charon", trait: "Calme & rassurant", vibe: "grounded, friendly Chinese man speaking naturally" },
      { name: "Chen", voice: "Orus", trait: "Naturel & posé", vibe: "sincere Chinese man in everyday conversation" },
    ],
  },
  RU: {
    female: [
      { name: "Anastasia", voice: "Kore", trait: "Posée & chaleureuse", vibe: "warm Russian woman speaking naturally and expressively" },
      { name: "Daria", voice: "Zephyr", trait: "Douce & proche", vibe: "friendly young Russian woman sending a voice message" },
    ],
    male: [
      { name: "Alexei", voice: "Charon", trait: "Calme & profond", vibe: "calm, warm Russian man speaking naturally" },
      { name: "Dmitry", voice: "Fenrir", trait: "Franc & amical", vibe: "friendly Russian man talking casually" },
    ],
  },
  NL: {
    female: [
      { name: "Lotte", voice: "Zephyr", trait: "Naturelle & souriante", vibe: "friendly Dutch woman speaking warmly and casually" },
      { name: "Sophie", voice: "Leda", trait: "Douce & fluide", vibe: "calm Dutch woman talking in everyday conversation" },
    ],
    male: [
      { name: "Bram", voice: "Puck", trait: "Spontané & amical", vibe: "friendly young Dutch man talking casually" },
      { name: "Daan", voice: "Charon", trait: "Calme & posé", vibe: "relaxed Dutch man speaking naturally" },
    ],
  },
  TR: {
    female: [
      { name: "Elif", voice: "Aoede", trait: "Chaleureuse & douce", vibe: "warm Turkish woman speaking expressively and naturally" },
      { name: "Zeynep", voice: "Zephyr", trait: "Souriante & vive", vibe: "friendly young Turkish woman sending a voice message" },
    ],
    male: [
      { name: "Emre", voice: "Fenrir", trait: "Chaleureux & amical", vibe: "friendly Turkish man speaking warmly" },
      { name: "Can", voice: "Puck", trait: "Jeune & dynamique", vibe: "young Turkish man talking casually" },
    ],
  },
  PL: {
    female: [
      { name: "Zuzanna", voice: "Leda", trait: "Douce & claire", vibe: "warm Polish woman speaking naturally" },
      { name: "Maja", voice: "Zephyr", trait: "Souriante & spontanée", vibe: "friendly young Polish woman talking casually" },
    ],
    male: [
      { name: "Jakub", voice: "Charon", trait: "Calme & sincère", vibe: "calm, warm Polish man speaking naturally" },
      { name: "Kacper", voice: "Puck", trait: "Jeune & amical", vibe: "friendly young Polish man talking casually" },
    ],
  },
  IN: {
    female: [
      { name: "Ananya", voice: "Aoede", trait: "Chaleureuse & souriante", vibe: "warm Indian woman speaking naturally and expressively" },
      { name: "Priya", voice: "Kore", trait: "Douce & posée", vibe: "calm, friendly Indian woman speaking clearly" },
    ],
    male: [
      { name: "Arjun", voice: "Charon", trait: "Calme & chaleureux", vibe: "warm, articulate Indian man speaking naturally" },
      { name: "Rohan", voice: "Puck", trait: "Jeune & dynamique", vibe: "friendly young Indian man talking casually" },
    ],
  },
};

export const ALL_VOICES: VoicePersona[] = VOICE_COUNTRIES.flatMap((country) => {
  const entry = COUNTRY_PERSONAS[country.code];
  if (!entry) return [];
  const makePrompt = (vibe: string, gender: VoiceGender) =>
    `Authentic human voice (${gender === "female" ? "woman" : "man"}, ${country.accentDesc}): ${vibe}. Speak like a real person recording a spontaneous WhatsApp voice message—natural breathing, warm emotional nuance, fluid human cadence, never robotic, never news-anchor or AI-sounding.`;

  const females: VoicePersona[] = entry.female.map((f, idx) => ({
    id: `${country.code}-F-${idx + 1}`,
    countryCode: country.code,
    displayName: f.name,
    gender: "female",
    geminiVoice: f.voice,
    trait: f.trait,
    stylePrompt: makePrompt(f.vibe, "female"),
  }));

  const males: VoicePersona[] = entry.male.map((m, idx) => ({
    id: `${country.code}-M-${idx + 1}`,
    countryCode: country.code,
    displayName: m.name,
    gender: "male",
    geminiVoice: m.voice,
    trait: m.trait,
    stylePrompt: makePrompt(m.vibe, "male"),
  }));

  return [...females, ...males];
});

export function getCountryByCode(code: string): VoiceCountry {
  return VOICE_COUNTRIES.find((c) => c.code === code) || VOICE_COUNTRIES[0];
}

export function getVoicesForCountry(countryCode: string): {
  female: VoicePersona[];
  male: VoicePersona[];
} {
  const list = ALL_VOICES.filter((v) => v.countryCode === countryCode);
  return {
    female: list.filter((v) => v.gender === "female"),
    male: list.filter((v) => v.gender === "male"),
  };
}

export function getVoicePersonaById(id: string): VoicePersona {
  return ALL_VOICES.find((v) => v.id === id) || ALL_VOICES[0];
}

export function getDefaultCountryForLanguage(langCode: string): string {
  const map: Record<string, string> = {
    fr: "FR",
    it: "IT",
    es: "ES",
    en: "US",
    de: "DE",
    pt: "BR",
    ar: "MA",
    ja: "JP",
    ko: "KR",
    zh: "CN",
    ru: "RU",
    nl: "NL",
    tr: "TR",
    pl: "PL",
    hi: "IN",
  };
  return map[langCode] || "FR";
}
