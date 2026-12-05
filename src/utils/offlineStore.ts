import { DialogueMessage } from "../types";

const DB_NAME = "ozzylive_offline_db";
const DB_VERSION = 1;
const STORE_MESSAGES = "dialogue_messages";
const STORE_MEMORY = "translation_memory";

interface StoredDialogueRecord {
  id: string;
  sender: "A" | "B";
  sourceLangCode: string;
  targetLangCode: string;
  detectedLanguage?: string;
  originalText: string;
  translatedText: string;
  originalAudioBlob?: Blob;
  translatedAudioBlob?: Blob;
  segments: DialogueMessage["segments"];
  durationSec: number;
  createdAt: number;
}

interface TranslationMemoryRecord {
  key: string;
  translatedText: string;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB non supporté"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        db.createObjectStore(STORE_MESSAGES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_MEMORY)) {
        db.createObjectStore(STORE_MEMORY, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Erreur IndexedDB"));
  });
}

export async function saveDialogueMessageOffline(
  msg: DialogueMessage,
  originalBlob?: Blob,
  translatedBlob?: Blob
): Promise<void> {
  try {
    const db = await openDb();
    let origBlob = originalBlob;
    let transBlob = translatedBlob;

    if (!origBlob && msg.originalAudioUrl) {
      try {
        origBlob = await fetch(msg.originalAudioUrl).then((r) => r.blob());
      } catch {
        // Ignore blob fetch errors
      }
    }
    if (!transBlob && msg.translatedAudioUrl) {
      try {
        transBlob = await fetch(msg.translatedAudioUrl).then((r) => r.blob());
      } catch {
        // Ignore blob fetch errors
      }
    }

    const record: StoredDialogueRecord = {
      id: msg.id,
      sender: msg.sender,
      sourceLangCode: msg.sourceLangCode,
      targetLangCode: msg.targetLangCode,
      detectedLanguage: msg.detectedLanguage,
      originalText: msg.originalText,
      translatedText: msg.translatedText,
      originalAudioBlob: origBlob,
      translatedAudioBlob: transBlob,
      segments: msg.segments,
      durationSec: msg.durationSec,
      createdAt: msg.createdAt,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readwrite");
      tx.objectStore(STORE_MESSAGES).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota / unsupported errors silently
  }
}

export async function loadDialogueMessagesOffline(): Promise<DialogueMessage[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredDialogueRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const req = tx.objectStore(STORE_MESSAGES).getAll();
      req.onsuccess = () => resolve((req.result as StoredDialogueRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    return records
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((rec) => ({
        id: rec.id,
        sender: rec.sender,
        sourceLangCode: rec.sourceLangCode,
        targetLangCode: rec.targetLangCode,
        detectedLanguage: rec.detectedLanguage,
        originalText: rec.originalText,
        translatedText: rec.translatedText,
        originalAudioUrl: rec.originalAudioBlob
          ? URL.createObjectURL(rec.originalAudioBlob)
          : undefined,
        translatedAudioUrl: rec.translatedAudioBlob
          ? URL.createObjectURL(rec.translatedAudioBlob)
          : undefined,
        segments: rec.segments || [],
        durationSec: rec.durationSec,
        createdAt: rec.createdAt,
      }));
  } catch {
    return [];
  }
}

export async function clearDialogueMessagesOffline(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readwrite");
      tx.objectStore(STORE_MESSAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

function makeMemoryKey(sourceText: string, sourceLang: string, targetLang: string): string {
  return `${sourceLang}:${targetLang}:${sourceText.trim().toLowerCase()}`;
}

export async function saveTranslationMemory(
  sourceText: string,
  sourceLang: string,
  targetLang: string,
  translatedText: string
): Promise<void> {
  if (!sourceText.trim() || !translatedText.trim()) return;
  try {
    const db = await openDb();
    const rec: TranslationMemoryRecord = {
      key: makeMemoryKey(sourceText, sourceLang, targetLang),
      translatedText: translatedText.trim(),
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEMORY, "readwrite");
      tx.objectStore(STORE_MEMORY).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function lookupTranslationMemory(
  sourceText: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  try {
    const db = await openDb();
    const key = makeMemoryKey(sourceText, sourceLang, targetLang);
    const rec = await new Promise<TranslationMemoryRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_MEMORY, "readonly");
      const req = tx.objectStore(STORE_MEMORY).get(key);
      req.onsuccess = () => resolve(req.result as TranslationMemoryRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec?.translatedText || null;
  } catch {
    return null;
  }
}
