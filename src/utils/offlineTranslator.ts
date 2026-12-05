import { lookupTranslationMemory } from "./offlineStore";

export interface OfflinePhraseEntry {
  fr: string;
  en: string;
  es: string;
  de: string;
  it: string;
  pt: string;
  ar: string;
}

export const OFFLINE_PHRASEBOOK: OfflinePhraseEntry[] = [
  {
    fr: "Bonjour, comment vas-tu ?",
    en: "Hello, how are you?",
    es: "Hola, ¿cómo estás?",
    de: "Hallo, wie geht es dir?",
    it: "Ciao, come stai?",
    pt: "Olá, como você está?",
    ar: "مرحبا، كيف حالك؟",
  },
  {
    fr: "Je vais bien, merci. Et toi ?",
    en: "I am doing well, thank you. And you?",
    es: "Estoy bien, gracias. ¿Y tú?",
    de: "Mir geht es gut, danke. Und dir?",
    it: "Sto bene, grazie. E tu?",
    pt: "Estou bem, obrigado. E você?",
    ar: "أنا بخير، شكرا. وأنت؟",
  },
  {
    fr: "Désolé, je ne peux pas répondre maintenant, je te rappelle plus tard.",
    en: "Sorry, I cannot answer right now, I will call you back later.",
    es: "Lo siento, no puedo responder ahora, te llamo más tarde.",
    de: "Tut mir leid, ich kann gerade nicht antworten, ich rufe später zurück.",
    it: "Scusa, non posso rispondere ora, ti richiamo più tardi.",
    pt: "Desculpa, não posso atender agora, ligo mais tarde.",
    ar: "آسف، لا أستطيع الرد الآن، سأتصل بك لاحقا.",
  },
  {
    fr: "On se retrouve ce soir à 19h ?",
    en: "Are we meeting tonight at 7 PM?",
    es: "¿Nos vemos esta noche a las 7?",
    de: "Treffen wir uns heute Abend um 19 Uhr?",
    it: "Ci vediamo stasera alle 19?",
    pt: "Nos encontramos hoje à noite às 19h?",
    ar: "هل نلتقي الليلة الساعة السابعة؟",
  },
  {
    fr: "Oui, c'est parfait pour moi.",
    en: "Yes, that works perfectly for me.",
    es: "Sí, me parece perfecto.",
    de: "Ja, das passt mir perfekt.",
    it: "Sì, per me è perfetto.",
    pt: "Sim, está perfeito para mim.",
    ar: "نعم، هذا يناسبني تماما.",
  },
  {
    fr: "J'arrive dans dix minutes.",
    en: "I will be there in ten minutes.",
    es: "Llego en diez minutos.",
    de: "Ich bin in zehn Minuten da.",
    it: "Arrivo tra dieci minuti.",
    pt: "Chego em dez minutos.",
    ar: "سأصل خلال عشر دقائق.",
  },
  {
    fr: "Où es-tu en ce moment ?",
    en: "Where are you right now?",
    es: "¿Dónde estás ahora mismo?",
    de: "Wo bist du gerade?",
    it: "Dove sei adesso?",
    pt: "Onde você está agora?",
    ar: "أين أنت الآن؟",
  },
  {
    fr: "Peux-tu me renvoyer le message s'il te plaît ?",
    en: "Can you send me the message again please?",
    es: "¿Puedes enviarme el mensaje otra vez por favor?",
    de: "Kannst du mir die Nachricht bitte noch einmal senden?",
    it: "Puoi rimandarmi il messaggio per favore?",
    pt: "Você pode me enviar a mensagem novamente, por favor?",
    ar: "هل يمكنك إعادة إرسال الرسالة من فضلك؟",
  },
  {
    fr: "Merci beaucoup pour ton aide !",
    en: "Thank you very much for your help!",
    es: "¡Muchas gracias por tu ayuda!",
    de: "Vielen Dank für deine Hilfe!",
    it: "Grazie mille per il tuo aiuto!",
    pt: "Muito obrigado pela sua ajuda!",
    ar: "شكرا جزيلا على مساعدتك!",
  },
  {
    fr: "À bientôt, bonne journée !",
    en: "See you soon, have a great day!",
    es: "¡Hasta pronto, que tengas un buen día!",
    de: "Bis bald, einen schönen Tag noch!",
    it: "A presto, buona giornata!",
    pt: "Até breve, tenha um ótimo dia!",
    ar: "أراك قريبا، أتمنى لك يوما سعيدا!",
  },
];

const WORD_DICTIONARY: Array<Record<string, string>> = [
  { fr: "bonjour", en: "hello", es: "hola", de: "hallo", it: "ciao", pt: "olá", ar: "مرحبا" },
  { fr: "salut", en: "hi", es: "hola", de: "hi", it: "ciao", pt: "oi", ar: "أهلا" },
  { fr: "merci", en: "thank you", es: "gracias", de: "danke", it: "grazie", pt: "obrigado", ar: "شكرا" },
  { fr: "oui", en: "yes", es: "sí", de: "ja", it: "sì", pt: "sim", ar: "نعم" },
  { fr: "non", en: "no", es: "no", de: "nein", it: "no", pt: "não", ar: "لا" },
  { fr: "pardon", en: "sorry", es: "perdón", de: "entschuldigung", it: "scusa", pt: "desculpa", ar: "عذرا" },
  { fr: "désolé", en: "sorry", es: "lo siento", de: "tut mir leid", it: "mi dispiace", pt: "desculpe", ar: "آسف" },
  { fr: "demain", en: "tomorrow", es: "mañana", de: "morgen", it: "domani", pt: "amanhã", ar: "غدا" },
  { fr: "aujourd'hui", en: "today", es: "hoy", de: "heute", it: "oggi", pt: "hoje", ar: "اليوم" },
  { fr: "maintenant", en: "now", es: "ahora", de: "jetzt", it: "adesso", pt: "agora", ar: "الآن" },
  { fr: "d'accord", en: "okay", es: "de acuerdo", de: "einverstanden", it: "d'accordo", pt: "tudo bem", ar: "حسنا" },
  { fr: "au revoir", en: "goodbye", es: "adiós", de: "auf wiedersehen", it: "arrivederci", pt: "tchau", ar: "وداعا" },
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim();
}

export async function translateOffline(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<{ translatedText: string; fromCache: boolean }> {
  const clean = text.trim();
  if (!clean) return { translatedText: "", fromCache: false };

  // 1. Check IndexedDB translation memory (from past online Gemini translations)
  const cached = await lookupTranslationMemory(clean, sourceLang, targetLang);
  if (cached) {
    return { translatedText: cached, fromCache: true };
  }

  // 2. Check built-in phrasebook
  const normInput = normalize(clean);
  for (const entry of OFFLINE_PHRASEBOOK) {
    const srcCandidate = entry[sourceLang as keyof OfflinePhraseEntry];
    const tgtCandidate = entry[targetLang as keyof OfflinePhraseEntry];
    if (!tgtCandidate) continue;

    if (srcCandidate && normalize(srcCandidate) === normInput) {
      return { translatedText: tgtCandidate, fromCache: false };
    }
    // Also match regardless of sourceLang in case auto/mismatched
    for (const val of Object.values(entry)) {
      if (normalize(val) === normInput) {
        return { translatedText: tgtCandidate, fromCache: false };
      }
    }
  }

  // 3. Check short word/greeting dictionary
  for (const row of WORD_DICTIONARY) {
    const srcWord = row[sourceLang];
    const tgtWord = row[targetLang];
    if (tgtWord && srcWord && normalize(srcWord) === normInput) {
      return { translatedText: tgtWord, fromCache: false };
    }
  }

  // 4. Token-level replacement fallback for simple phrases
  const tokens = clean.split(/(\s+)/);
  let replacedAny = false;
  const mapped = tokens
    .map((tok) => {
      const normTok = normalize(tok);
      if (!normTok) return tok;
      for (const row of WORD_DICTIONARY) {
        const srcWord = row[sourceLang];
        const tgtWord = row[targetLang];
        if (srcWord && tgtWord && normalize(srcWord) === normTok) {
          replacedAny = true;
          return tgtWord;
        }
      }
      return tok;
    })
    .join("");

  if (replacedAny) {
    return { translatedText: mapped, fromCache: false };
  }

  return {
    translatedText: clean,
    fromCache: false,
  };
}

const BCP47_MAP: Record<string, string> = {
  fr: "fr-FR",
  en: "en-US",
  es: "es-ES",
  de: "de-DE",
  it: "it-IT",
  pt: "pt-PT",
  ar: "ar-SA",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
  hi: "hi-IN",
  ru: "ru-RU",
  nl: "nl-NL",
  tr: "tr-TR",
  pl: "pl-PL",
};

export function toBcp47(langCode: string): string {
  return BCP47_MAP[langCode] || "fr-FR";
}

export function speakWithDeviceVoice(
  text: string,
  langCode: string,
  rate = 1,
  gender?: "female" | "male"
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const bcp47 = toBcp47(langCode);
    utterance.lang = bcp47;
    utterance.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const langVoices = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(langCode.toLowerCase())
    );
    let matched = langVoices[0];
    if (gender && langVoices.length > 1) {
      const femaleHints = /female|femme|woman|girl|amelie|audrey|alice|julie|giulia|sofia|elena|lucia|monica|samantha|karen|victoria|aurelie|claire|lea|marie/i;
      const maleHints = /male|homme|man|boy|thomas|lucas|daniel|alex|luca|marco|matteo|diego|jorge|nicolas|oliver|paul|henri/i;
      const hintRegex = gender === "female" ? femaleHints : maleHints;
      matched = langVoices.find((v) => hintRegex.test(v.name)) || langVoices[0];
    }
    if (matched) utterance.voice = matched;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export interface OfflineDictationController {
  stop: () => void;
}

export function isDeviceDictationSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startOfflineDictation(
  langCode: string,
  onInterim: (text: string) => void,
  onFinal: (text: string) => void,
  onError: (msg: string) => void,
  onEnd: () => void
): OfflineDictationController | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    onError(
      "La dictée hors-ligne intégrée n'est pas supportée sur ce navigateur."
    );
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = langCode === "auto" ? "fr-FR" : toBcp47(langCode);
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const transcript = res[0]?.transcript || "";
      if (res.isFinal) {
        if (transcript.trim()) onFinal(transcript.trim());
      } else {
        interim += transcript;
      }
    }
    if (interim) onInterim(interim);
  };

  recognition.onerror = (ev) => {
    onError(
      ev.error === "not-allowed"
        ? "Autorisez l'accès au microphone pour la dictée."
        : "Reconnaissance vocale interrompue."
    );
  };

  recognition.onend = () => {
    onEnd();
  };

  recognition.start();
  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // Ignore
      }
    },
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
