import {
  CLUBS_DB,
  EXPERT_TRIVIA,
  PLAYERS_DB,
  TOURNAMENTS_DB,
  type QuizQuestion,
  type QuizTier,
} from "./footballDatabase.ts";

function seededShuffle<T>(arr: T[], seed?: number): T[] {
  const copy = [...arr];
  let s = seed ?? Math.floor(Math.random() * 1_000_000);
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor((seed !== undefined ? nextRand() : Math.random()) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOptions(
  correct: string,
  pool: string[],
  seed?: number
): { options: [string, string, string, string]; correctIndex: number } {
  const uniquePool = Array.from(new Set(pool.filter((x) => x && x !== correct)));
  const distractors = seededShuffle(uniquePool, seed).slice(0, 3);
  while (distractors.length < 3) {
    distractors.push(`Option ${distractors.length + 1}`);
  }
  const combined = seededShuffle([correct, ...distractors], seed !== undefined ? seed + 7 : undefined);
  return {
    options: combined as [string, string, string, string],
    correctIndex: combined.indexOf(correct),
  };
}

export function buildFullQuestionBank(seed?: number): QuizQuestion[] {
  const questions: QuizQuestion[] = [];
  const allClubs = Array.from(
    new Set([
      ...CLUBS_DB.map((c) => c.name),
      ...PLAYERS_DB.flatMap((p) => p.clubs),
    ])
  );
  const allCountries = Array.from(
    new Set([
      ...PLAYERS_DB.map((p) => p.nationality),
      ...TOURNAMENTS_DB.filter((t) => t.competition !== "Ligue des Champions").map((t) => t.winner),
    ])
  );
  const allStadiums = CLUBS_DB.map((c) => c.stadium);
  const allNicknames = CLUBS_DB.map((c) => c.nickname);

  // 1. Player Questions (Last Club, Nationality, Never Played For, Jersey Number, Ballons d'Or)
  PLAYERS_DB.forEach((p, idx) => {
    const s = seed !== undefined ? seed + idx * 17 : undefined;

    // Last / Current Club
    {
      const { options, correctIndex } = buildOptions(p.lastClub, allClubs, s);
      questions.push({
        id: `pl_last_${idx}`,
        tier: p.tier,
        category: "Joueurs & Clubs",
        prompt: `Quel est le dernier club (ou club actuel) dans lequel ${p.name} a joué ?`,
        options,
        correctIndex,
        explanation: `${p.name} a évolué dernièrement à ${p.lastClub}. ${p.fact}`,
      });
    }

    // Nationality
    {
      const { options, correctIndex } = buildOptions(p.nationality, allCountries, s ? s + 3 : undefined);
      questions.push({
        id: `pl_nat_${idx}`,
        tier: p.tier,
        category: "Joueurs & Clubs",
        prompt: `Quelle sélection nationale ${p.name} représente-t-il (ou représentait-il) ?`,
        options,
        correctIndex,
        explanation: `${p.name} est originaire de ${p.nationality}.`,
      });
    }

    // Club they NEVER played for (Tier + 1, harder!)
    if (p.clubs.length >= 2) {
      const neverPlayed = allClubs.filter((c) => !p.clubs.includes(c));
      const { options, correctIndex } = buildOptions(
        neverPlayed[(idx * 5) % neverPlayed.length],
        p.clubs,
        s ? s + 5 : undefined
      );
      const tier = Math.min(4, p.tier + 1) as QuizTier;
      questions.push({
        id: `pl_never_${idx}`,
        tier,
        category: "Joueurs & Clubs",
        prompt: `Dans lequel de ces clubs ${p.name} n'a-t-il JAMAIS joué ?`,
        options,
        correctIndex,
        explanation: `${p.name} a notamment joué pour : ${p.clubs.join(", ")}.`,
      });
    }

    // Iconic Jersey Number (Tier >= 2)
    {
      const numPool = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "14", "16", "17", "19", "22", "26"];
      const { options, correctIndex } = buildOptions(String(p.jerseyNumber), numPool, s ? s + 9 : undefined);
      const tier = Math.min(4, Math.max(2, p.tier)) as QuizTier;
      questions.push({
        id: `pl_num_${idx}`,
        tier,
        category: "Joueurs & Clubs",
        prompt: `Quel numéro de maillot emblématique est principalement associé à ${p.name} ?`,
        options,
        correctIndex,
        explanation: `${p.name} est célèbre pour son numéro ${p.jerseyNumber}.`,
      });
    }
  });

  // 2. Club Questions (Stadium, Nickname, Country, UCL Titles, Rival)
  CLUBS_DB.forEach((c, idx) => {
    const s = seed !== undefined ? seed + 1000 + idx * 19 : undefined;

    // Stadium
    {
      const { options, correctIndex } = buildOptions(c.stadium, allStadiums, s);
      questions.push({
        id: `cl_stad_${idx}`,
        tier: c.tier,
        category: "Stades & Surnoms",
        prompt: `Quel est le stade à domicile du club ${c.name} ?`,
        options,
        correctIndex,
        explanation: `${c.name} évolue au ${c.stadium} (${c.country}).`,
      });
    }

    // Nickname
    {
      const { options, correctIndex } = buildOptions(c.nickname, allNicknames, s ? s + 2 : undefined);
      const tier = Math.min(4, c.tier + 1) as QuizTier;
      questions.push({
        id: `cl_nick_${idx}`,
        tier,
        category: "Stades & Surnoms",
        prompt: `Quel surnom désigne traditionnellement le club ${c.name} ?`,
        options,
        correctIndex,
        explanation: `Les joueurs et supporters de ${c.name} sont surnommés « ${c.nickname} ».`,
      });
    }

    // UCL Titles (for notable European clubs)
    if (c.uclTitles > 0 || c.tier <= 2) {
      const counts = ["0", "1", "2", "3", "4", "5", "6", "7", "15"];
      const { options, correctIndex } = buildOptions(String(c.uclTitles), counts, s ? s + 4 : undefined);
      const tier = Math.min(4, Math.max(2, c.tier + 1)) as QuizTier;
      questions.push({
        id: `cl_ucl_${idx}`,
        tier,
        category: "Palmarès & Coupes",
        prompt: `Combien de Ligues des Champions (C1) ${c.name} a-t-il remportées ?`,
        options,
        correctIndex,
        explanation: `${c.name} compte ${c.uclTitles} titre(s) en Ligue des Champions.`,
      });
    }

    // Rival
    {
      const { options, correctIndex } = buildOptions(c.rival, allClubs.filter((n) => n !== c.name), s ? s + 6 : undefined);
      questions.push({
        id: `cl_riv_${idx}`,
        tier: c.tier,
        category: "Stades & Surnoms",
        prompt: `Quel club est le grand rival historique de ${c.name} ?`,
        options,
        correctIndex,
        explanation: `Le derby / clasico oppose traditionnellement ${c.name} à ${c.rival}.`,
      });
    }
  });

  // 3. Tournament Questions (Winner, Runner-up, Host)
  TOURNAMENTS_DB.forEach((t, idx) => {
    const s = seed !== undefined ? seed + 2000 + idx * 23 : undefined;
    const isUcl = t.competition === "Ligue des Champions";
    const pool = isUcl ? allClubs : allCountries;

    {
      const { options, correctIndex } = buildOptions(t.winner, pool, s);
      questions.push({
        id: `tm_win_${idx}`,
        tier: t.tier,
        category: "Palmarès & Coupes",
        prompt: isUcl
          ? `Quel club a remporté la Ligue des Champions ${t.year} ?`
          : `Quelle nation a remporté ${t.competition === "CAN" ? "la CAN" : t.competition === "Euro" ? "l'Euro" : "la Coupe du Monde"} ${t.year} ?`,
        options,
        correctIndex,
        explanation: `${t.winner} a battu ${t.runnerUp} en finale (${t.host}).`,
      });
    }

    {
      const { options, correctIndex } = buildOptions(t.runnerUp, pool.filter((x) => x !== t.winner), s ? s + 3 : undefined);
      const tier = Math.min(4, t.tier + 1) as QuizTier;
      const compLabel =
        t.competition === "CAN"
          ? "la CAN"
          : t.competition === "Euro"
          ? "l'Euro"
          : "la Coupe du Monde";
      questions.push({
        id: `tm_run_${idx}`,
        tier,
        category: "Palmarès & Coupes",
        prompt: isUcl
          ? `Quel club s'est incliné en finale de la Ligue des Champions ${t.year} face au club ${t.winner} ?`
          : `Quelle équipe a été finaliste malheureuse face à ${t.winner} lors de ${compLabel} ${t.year} ?`,
        options,
        correctIndex,
        explanation: `${t.runnerUp} a terminé finaliste de ${isUcl ? "la Ligue des Champions" : compLabel} ${t.year} derrière ${t.winner}.`,
      });
    }
  });

  // 4. Handcrafted Expert Trivia
  for (const q of EXPERT_TRIVIA) {
    const correct = q.options[q.correctIndex];
    const shuffled = seededShuffle(q.options, seed);
    questions.push({
      ...q,
      options: shuffled as [string, string, string, string],
      correctIndex: shuffled.indexOf(correct),
    });
  }

  return questions;
}

export function pickProgressiveQuizSet(count = 15, seed?: number): QuizQuestion[] {
  const bank = buildFullQuestionBank(seed);
  const byTier: Record<QuizTier, QuizQuestion[]> = {
    1: seededShuffle(bank.filter((q) => q.tier === 1), seed),
    2: seededShuffle(bank.filter((q) => q.tier === 2), seed ? seed + 11 : undefined),
    3: seededShuffle(bank.filter((q) => q.tier === 3), seed ? seed + 22 : undefined),
    4: seededShuffle(bank.filter((q) => q.tier === 4), seed ? seed + 33 : undefined),
  };

  const picked: QuizQuestion[] = [];
  const usedIds = new Set<string>();
  const usedSubjects = new Set<string>();

  const takeFromTier = (tier: QuizTier, n: number) => {
    const candidates = byTier[tier];
    for (const q of candidates) {
      if (picked.length >= count) break;
      if (usedIds.has(q.id)) continue;
      // Avoid asking two questions about the exact same player/club index in one short match
      const subjectKey = q.id.split("_").slice(0, 2).join("_") + "_" + (q.id.split("_")[2] || "");
      const entityKey = q.prompt.slice(0, 48);
      if (usedSubjects.has(subjectKey) || usedSubjects.has(entityKey)) continue;
      usedIds.add(q.id);
      usedSubjects.add(subjectKey);
      usedSubjects.add(entityKey);
      picked.push(q);
      if (--n <= 0) break;
    }
  };

  // Progressive ramp: Tier 1 -> Tier 2 -> Tier 3 -> Tier 4
  const perTier = Math.max(2, Math.floor(count / 4));
  takeFromTier(1, perTier);
  takeFromTier(2, perTier);
  takeFromTier(3, perTier);
  takeFromTier(4, count - picked.length);

  // Fill any remainder if count > available
  if (picked.length < count) {
    for (const q of seededShuffle(bank, seed)) {
      if (picked.length >= count) break;
      if (!usedIds.has(q.id)) {
        usedIds.add(q.id);
        picked.push(q);
      }
    }
  }

  return picked;
}

export function getTierLabel(tier: QuizTier): string {
  switch (tier) {
    case 1:
      return "Palier 1 · Échauffement";
    case 2:
      return "Palier 2 · Titulaire";
    case 3:
      return "Palier 3 · Capitaine";
    case 4:
      return "Palier 4 · Légende";
  }
}

export function getTierTimeLimitSec(tier: QuizTier): number {
  switch (tier) {
    case 1:
      return 18;
    case 2:
      return 15;
    case 3:
      return 13;
    case 4:
      return 11;
  }
}
