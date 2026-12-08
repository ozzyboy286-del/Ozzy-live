import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  createMatchState,
  createPitchPlayer,
  DEFAULT_APPEARANCE,
  EMPTY_INPUT,
  getPenaltyWinner,
  stepGameState,
  switchControlledPlayer,
} from "./src/game/engine.ts";
import type {
  ChatEntry,
  GameState,
  LeaderboardEntry,
  MatchAppearance,
  MatchMode,
  PitchPlayer,
  PlayerInput,
  RoomMember,
  RoomSummary,
  StadiumTheme,
  Team,
  TieBreakerMode,
} from "./src/game/types.ts";
import { getTierTimeLimitSec, pickProgressiveQuizSet } from "./src/quiz/quizEngine.ts";
import type { QuizQuestion } from "./src/quiz/footballDatabase.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, ".data");
const LEADERBOARD_FILE = path.join(DATA_DIR, "leaderboard.json");

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

interface Room {
  code: string;
  name: string;
  mode: MatchMode;
  withGoalies: boolean;
  powerUpsEnabled: boolean;
  tieBreaker: TieBreakerMode;
  appearance: MatchAppearance;
  durationSec: number;
  isPublic: boolean;
  members: Map<string, RoomMember>;
  sockets: Map<string, WebSocket>;
  inputs: Record<string, PlayerInput>;
  prevSwitch: Record<string, boolean>;
  chat: ChatEntry[];
  gameState: GameState | null;
  recordedFinish: boolean;
  createdAt: number;
}

interface QuizPlayerState {
  id: string;
  name: string;
  score: number;
  streak: number;
  answeredIndex: number | null;
  lastPointsEarned: number;
  isHost: boolean;
}

interface QuizRoom {
  code: string;
  phase: "LOBBY" | "QUESTION" | "REVEAL" | "FINISHED";
  players: Map<string, QuizPlayerState>;
  sockets: Map<string, WebSocket>;
  questions: QuizQuestion[];
  questionIndex: number;
  timeRemaining: number;
  revealTimer: number;
}

const rooms = new Map<string, Room>();
const quizRooms = new Map<string, QuizRoom>();
const socketToClient = new Map<
  WebSocket,
  { clientId: string; roomCode: string | null; quizCode: string | null }
>();

function sanitizeName(raw: unknown, fallback = "Joueur"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[<>]/g, "").trim().slice(0, 18);
  return cleaned || fallback;
}

function sanitizeRoomName(raw: unknown, fallback = "Stade Match"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[<>]/g, "").trim().slice(0, 28);
  return cleaned || fallback;
}

function sanitizeColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  return /^#[0-9A-Fa-f]{6}$/.test(raw) ? raw : fallback;
}

function sanitizeStadium(raw: unknown): StadiumTheme {
  if (raw === "street" || raw === "snow") return raw;
  return "classic";
}

function sanitizeMode(raw: unknown): MatchMode {
  if (raw === "2v2" || raw === "3v3") return raw;
  return "1v1";
}

function maxPlayersPerTeam(mode: MatchMode): number {
  return mode === "3v3" ? 3 : mode === "2v2" ? 2 : 1;
}

function clampJerseyNumber(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(99, Math.round(n)));
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!rooms.has(code) && !quizRooms.has(code)) return code;
  }
  return `F${Math.floor(100 + Math.random() * 899)}`;
}

function serializeQuizRoom(qRoom: QuizRoom) {
  const currentQ = qRoom.questions[qRoom.questionIndex] || null;
  const safeQuestion = currentQ
    ? {
        id: currentQ.id,
        tier: currentQ.tier,
        category: currentQ.category,
        prompt: currentQ.prompt,
        options: currentQ.options,
        ...(qRoom.phase === "REVEAL" || qRoom.phase === "FINISHED"
          ? {
              correctIndex: currentQ.correctIndex,
              explanation: currentQ.explanation,
            }
          : {}),
      }
    : null;

  return {
    code: qRoom.code,
    phase: qRoom.phase,
    questionIndex: qRoom.questionIndex,
    totalQuestions: qRoom.questions.length,
    timeRemaining: Math.ceil(qRoom.timeRemaining),
    question: safeQuestion,
    players: Array.from(qRoom.players.values()).sort((a, b) => b.score - a.score),
  };
}

function broadcastQuizRoom(qRoom: QuizRoom, type = "quiz:state"): void {
  const payload = JSON.stringify({ type, quizRoom: serializeQuizRoom(qRoom) });
  for (const ws of qRoom.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 65536) {
      ws.send(payload);
    }
  }
}

function removeClientFromQuiz(clientId: string, quizCode: string): void {
  const qRoom = quizRooms.get(quizCode);
  if (!qRoom) return;
  const leaving = qRoom.players.get(clientId);
  qRoom.players.delete(clientId);
  qRoom.sockets.delete(clientId);
  if (qRoom.players.size === 0) {
    quizRooms.delete(quizCode);
    return;
  }
  if (leaving?.isHost) {
    const nextHost = qRoom.players.values().next().value;
    if (nextHost) nextHost.isHost = true;
  }
  broadcastQuizRoom(qRoom);
}

function loadLeaderboard(): LeaderboardEntry[] {
  try {
    if (!fs.existsSync(LEADERBOARD_FILE)) return [];
    const raw = fs.readFileSync(LEADERBOARD_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let leaderboard: LeaderboardEntry[] = loadLeaderboard();

function saveLeaderboard(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(leaderboard.slice(0, 200), null, 2));
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

function recordMatchToLeaderboard(room: Room): void {
  const state = room.gameState;
  if (!state || room.recordedFinish) return;
  room.recordedFinish = true;

  let winningTeam: Team | null = null;
  if (state.scoreBlue > state.scoreRed) winningTeam = "blue";
  else if (state.scoreRed > state.scoreBlue) winningTeam = "red";
  else winningTeam = getPenaltyWinner(state.penalty);

  if (!winningTeam) return;

  const now = Date.now();
  const creditedNames = new Set<string>();

  for (const player of state.players) {
    if (player.isGoalie) continue;
    const ownerId = player.ownerClientId;
    if (player.isBot && !ownerId) continue;

    // Credit by member name if human
    const member = ownerId ? room.members.get(ownerId) : room.members.get(player.id);
    const displayName = member ? member.name : player.isBot ? null : player.name;
    if (!displayName) continue;

    const key = displayName.toLowerCase();
    if (creditedNames.has(key)) continue;
    creditedNames.add(key);

    let entry = leaderboard.find((e) => e.name.toLowerCase() === key);
    if (!entry) {
      entry = {
        name: displayName,
        wins: 0,
        losses: 0,
        goals: 0,
        matches: 0,
        lastPlayed: now,
      };
      leaderboard.push(entry);
    }

    const totalPlayerGoals = state.players
      .filter((p) => (p.ownerClientId === member?.id || p.id === member?.id) && !p.isGoalie)
      .reduce((acc, p) => acc + p.goals, 0);

    entry.matches += 1;
    entry.goals += totalPlayerGoals;
    entry.lastPlayed = now;
    if (player.team === winningTeam) {
      entry.wins += 1;
    } else {
      entry.losses += 1;
    }
  }

  leaderboard.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.goals !== a.goals) return b.goals - a.goals;
    return b.matches - a.matches;
  });

  saveLeaderboard();
}

function sendJson(ws: WebSocket | undefined, payload: Record<string, unknown>): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 65536) return;
  ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: Room, payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);
  for (const ws of room.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 65536) {
      ws.send(serialized);
    }
  }
}

function serializeRoomSnapshot(room: Room) {
  return {
    code: room.code,
    name: room.name,
    mode: room.mode,
    withGoalies: room.withGoalies,
    powerUpsEnabled: room.powerUpsEnabled,
    tieBreaker: room.tieBreaker,
    appearance: room.appearance,
    durationSec: room.durationSec,
    isPublic: room.isPublic,
    members: Array.from(room.members.values()),
    chat: room.chat.slice(-40),
    gameState: room.gameState,
  };
}

function getRoomSummary(room: Room): RoomSummary {
  const maxPerTeam = maxPlayersPerTeam(room.mode);
  const activeCount = Array.from(room.members.values()).filter(
    (m) => m.team !== "spectator"
  ).length;
  return {
    code: room.code,
    name: room.name,
    mode: room.mode,
    withGoalies: room.withGoalies,
    powerUpsEnabled: room.powerUpsEnabled,
    tieBreaker: room.tieBreaker,
    stadium: room.appearance.stadium,
    durationSec: room.durationSec,
    phase: room.gameState?.phase || "LOBBY",
    playerCount: activeCount,
    maxPlayers: maxPerTeam * 2,
    scoreBlue: room.gameState?.scoreBlue ?? 0,
    scoreRed: room.gameState?.scoreRed ?? 0,
  };
}

function assignTeamSlot(room: Room): Team | "spectator" {
  const maxPerTeam = maxPlayersPerTeam(room.mode);
  const members = Array.from(room.members.values());
  const blueCount = members.filter((m) => m.team === "blue").length;
  const redCount = members.filter((m) => m.team === "red").length;

  if (blueCount <= redCount && blueCount < maxPerTeam) return "blue";
  if (redCount < maxPerTeam) return "red";
  if (blueCount < maxPerTeam) return "blue";
  return "spectator";
}

function removeClientFromRoom(clientId: string, roomCode: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;

  const member = room.members.get(clientId);
  room.members.delete(clientId);
  room.sockets.delete(clientId);
  delete room.inputs[clientId];
  delete room.prevSwitch[clientId];

  if (room.members.size === 0) {
    rooms.delete(roomCode);
    return;
  }

  if (member?.isHost) {
    const nextHost = room.members.values().next().value;
    if (nextHost) {
      nextHost.isHost = true;
    }
  }

  if (room.gameState && room.gameState.phase !== "LOBBY" && room.gameState.phase !== "FINISHED") {
    for (const p of room.gameState.players) {
      if (p.ownerClientId === clientId || p.id === clientId) {
        p.isBot = true;
        p.ownerClientId = undefined;
        if (!p.name.includes("(IA)")) p.name = `${p.name} (IA)`;
      }
    }
  }

  broadcastRoom(room, {
    type: "room:snapshot",
    room: serializeRoomSnapshot(room),
  });
}

function buildMatchPlayersForRoom(room: Room, fillBots: boolean): PitchPlayer[] {
  const maxPerTeam = maxPlayersPerTeam(room.mode);
  const players: PitchPlayer[] = [];

  for (const member of room.members.values()) {
    if (member.team === "blue" || member.team === "red") {
      players.push(
        createPitchPlayer({
          id: member.id,
          name: member.name,
          number: member.number,
          team: member.team,
          isBot: false,
          isGoalie: false,
          ownerClientId: member.id,
        })
      );
    }
  }

  if (fillBots) {
    const blueCount = players.filter((p) => p.team === "blue").length;
    const redCount = players.filter((p) => p.team === "red").length;

    for (let i = blueCount; i < maxPerTeam; i++) {
      players.push(
        createPitchPlayer({
          id: `bot-blue-${i + 1}`,
          name: `Bot Bleu ${i + 1}`,
          number: 4 + i * 3,
          team: "blue",
          isBot: true,
          isGoalie: false,
        })
      );
    }
    for (let i = redCount; i < maxPerTeam; i++) {
      players.push(
        createPitchPlayer({
          id: `bot-red-${i + 1}`,
          name: `Bot Rouge ${i + 1}`,
          number: 5 + i * 3,
          team: "red",
          isBot: true,
          isGoalie: false,
        })
      );
    }
  }

  return players;
}

function sanitizeInput(raw: unknown): PlayerInput {
  if (!raw || typeof raw !== "object") return { ...EMPTY_INPUT };
  const r = raw as Record<string, unknown>;
  const ax = typeof r.ax === "number" && Number.isFinite(r.ax) ? Math.max(-1, Math.min(1, r.ax)) : undefined;
  const ay = typeof r.ay === "number" && Number.isFinite(r.ay) ? Math.max(-1, Math.min(1, r.ay)) : undefined;
  return {
    up: Boolean(r.up),
    down: Boolean(r.down),
    left: Boolean(r.left),
    right: Boolean(r.right),
    sprint: Boolean(r.sprint),
    kickHeld: Boolean(r.kickHeld),
    passPressed: Boolean(r.passPressed),
    slidePressed: Boolean(r.slidePressed),
    switchPressed: Boolean(r.switchPressed),
    ...(ax !== undefined && ay !== undefined ? { ax, ay } : {}),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get("/api/rooms", (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.isPublic)
      .map(getRoomSummary)
      .sort((a, b) => b.playerCount - a.playerCount);
    res.json({ rooms: list });
  });

  app.get("/api/leaderboard", (_req, res) => {
    res.json({ entries: leaderboard.slice(0, 20) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (url.pathname === "/ws/game") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", (ws: WebSocket) => {
    const clientId = `p_${Math.random().toString(36).slice(2, 10)}`;
    socketToClient.set(ws, { clientId, roomCode: null, quizCode: null });
    sendJson(ws, { type: "welcome", clientId });

    ws.on("message", (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const session = socketToClient.get(ws);
      if (!session) return;

      const type = msg.type;

      if (type === "ping") {
        sendJson(ws, { type: "pong", t: msg.t });
        return;
      }

      if (type === "room:create") {
        if (session.roomCode) {
          removeClientFromRoom(session.clientId, session.roomCode);
          session.roomCode = null;
        }

        if (rooms.size >= 80) {
          sendJson(ws, { type: "error", message: "Nombre maximal de salons atteint." });
          return;
        }

        const code = generateRoomCode();
        const mode = sanitizeMode(msg.mode);
        const withGoalies = msg.withGoalies !== false;
        const powerUpsEnabled = Boolean(msg.powerUpsEnabled);
        const tieBreaker: TieBreakerMode =
          msg.tieBreaker === "golden_goal" ? "golden_goal" : "penalties";
        const appearanceObj = (msg.appearance as Record<string, unknown>) || {};
        const appearance: MatchAppearance = {
          stadium: sanitizeStadium(appearanceObj.stadium),
          blueColor: sanitizeColor(appearanceObj.blueColor, DEFAULT_APPEARANCE.blueColor),
          redColor: sanitizeColor(appearanceObj.redColor, DEFAULT_APPEARANCE.redColor),
        };
        const durationSec = [90, 120, 180].includes(Number(msg.durationSec))
          ? Number(msg.durationSec)
          : 120;
        const isPublic = msg.isPublic !== false;
        const playerName = sanitizeName(msg.name, "jboy Ozzy");
        const roomName = sanitizeRoomName(msg.roomName, `Match de ${playerName}`);
        const number = clampJerseyNumber(msg.number);

        const room: Room = {
          code,
          name: roomName,
          mode,
          withGoalies,
          powerUpsEnabled,
          tieBreaker,
          appearance,
          durationSec,
          isPublic,
          members: new Map(),
          sockets: new Map(),
          inputs: {},
          prevSwitch: {},
          chat: [],
          gameState: null,
          recordedFinish: false,
          createdAt: Date.now(),
        };

        const member: RoomMember = {
          id: session.clientId,
          name: playerName,
          number,
          team: "blue",
          ready: true,
          isHost: true,
        };

        room.members.set(session.clientId, member);
        room.sockets.set(session.clientId, ws);
        room.inputs[session.clientId] = { ...EMPTY_INPUT };
        room.prevSwitch[session.clientId] = false;
        rooms.set(code, room);
        session.roomCode = code;

        sendJson(ws, {
          type: "room:joined",
          clientId: session.clientId,
          room: serializeRoomSnapshot(room),
        });
        return;
      }

      if (type === "room:join") {
        const rawCode = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
        const targetRoom = rooms.get(rawCode);
        if (!targetRoom) {
          sendJson(ws, { type: "error", message: `Aucun salon trouvé avec le code « ${rawCode} ».` });
          return;
        }

        if (session.roomCode) {
          removeClientFromRoom(session.clientId, session.roomCode);
          session.roomCode = null;
        }

        const playerName = sanitizeName(msg.name, "Joueur");
        const number = clampJerseyNumber(msg.number);
        const assignedTeam = assignTeamSlot(targetRoom);

        const member: RoomMember = {
          id: session.clientId,
          name: playerName,
          number,
          team: assignedTeam,
          ready: assignedTeam !== "spectator",
          isHost: false,
        };

        targetRoom.members.set(session.clientId, member);
        targetRoom.sockets.set(session.clientId, ws);
        targetRoom.inputs[session.clientId] = { ...EMPTY_INPUT };
        targetRoom.prevSwitch[session.clientId] = false;
        session.roomCode = targetRoom.code;

        sendJson(ws, {
          type: "room:joined",
          clientId: session.clientId,
          room: serializeRoomSnapshot(targetRoom),
        });

        broadcastRoom(targetRoom, {
          type: "room:snapshot",
          room: serializeRoomSnapshot(targetRoom),
        });
        return;
      }

      if (type === "room:leave") {
        if (session.roomCode) {
          removeClientFromRoom(session.clientId, session.roomCode);
          session.roomCode = null;
        }
        sendJson(ws, { type: "room:left" });
        return;
      }

      if (type === "quiz:create") {
        if (session.quizCode) {
          removeClientFromQuiz(session.clientId, session.quizCode);
          session.quizCode = null;
        }
        const code = generateRoomCode();
        const playerName = sanitizeName(msg.name, "jboy Ozzy");
        const qRoom: QuizRoom = {
          code,
          phase: "LOBBY",
          players: new Map(),
          sockets: new Map(),
          questions: [],
          questionIndex: 0,
          timeRemaining: 0,
          revealTimer: 0,
        };
        qRoom.players.set(session.clientId, {
          id: session.clientId,
          name: playerName,
          score: 0,
          streak: 0,
          answeredIndex: null,
          lastPointsEarned: 0,
          isHost: true,
        });
        qRoom.sockets.set(session.clientId, ws);
        quizRooms.set(code, qRoom);
        session.quizCode = code;
        sendJson(ws, {
          type: "quiz:joined",
          clientId: session.clientId,
          quizRoom: serializeQuizRoom(qRoom),
        });
        return;
      }

      if (type === "quiz:join") {
        const rawCode = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
        const target = quizRooms.get(rawCode);
        if (!target) {
          sendJson(ws, { type: "error", message: `Aucun salon Quiz trouvé avec le code « ${rawCode} ».` });
          return;
        }
        if (session.quizCode) {
          removeClientFromQuiz(session.clientId, session.quizCode);
          session.quizCode = null;
        }
        const playerName = sanitizeName(msg.name, "Joueur");
        target.players.set(session.clientId, {
          id: session.clientId,
          name: playerName,
          score: 0,
          streak: 0,
          answeredIndex: null,
          lastPointsEarned: 0,
          isHost: false,
        });
        target.sockets.set(session.clientId, ws);
        session.quizCode = target.code;
        sendJson(ws, {
          type: "quiz:joined",
          clientId: session.clientId,
          quizRoom: serializeQuizRoom(target),
        });
        broadcastQuizRoom(target);
        return;
      }

      if (type === "quiz:leave") {
        if (session.quizCode) {
          removeClientFromQuiz(session.clientId, session.quizCode);
          session.quizCode = null;
        }
        sendJson(ws, { type: "quiz:left" });
        return;
      }

      if (type === "quiz:start" && session.quizCode) {
        const qRoom = quizRooms.get(session.quizCode);
        if (!qRoom) return;
        const me = qRoom.players.get(session.clientId);
        if (!me?.isHost) return;

        const count = [8, 12, 16].includes(Number(msg.count)) ? Number(msg.count) : 12;
        qRoom.questions = pickProgressiveQuizSet(count);
        qRoom.questionIndex = 0;
        qRoom.phase = "QUESTION";
        qRoom.timeRemaining = getTierTimeLimitSec(qRoom.questions[0].tier);
        qRoom.revealTimer = 0;
        for (const p of qRoom.players.values()) {
          p.score = 0;
          p.streak = 0;
          p.answeredIndex = null;
          p.lastPointsEarned = 0;
        }
        broadcastQuizRoom(qRoom);
        return;
      }

      if (type === "quiz:answer" && session.quizCode) {
        const qRoom = quizRooms.get(session.quizCode);
        if (!qRoom || qRoom.phase !== "QUESTION") return;
        const p = qRoom.players.get(session.clientId);
        if (!p || p.answeredIndex !== null) return;
        const optIdx = Number(msg.optionIndex);
        if (![0, 1, 2, 3].includes(optIdx)) return;

        const q = qRoom.questions[qRoom.questionIndex];
        p.answeredIndex = optIdx;
        if (optIdx === q.correctIndex) {
          p.streak += 1;
          const speedBonus = Math.round(qRoom.timeRemaining * 12);
          const streakBonus = Math.min(3, p.streak - 1) * 40;
          const pts = 100 * q.tier + speedBonus + streakBonus;
          p.score += pts;
          p.lastPointsEarned = pts;
        } else {
          p.streak = 0;
          p.lastPointsEarned = 0;
        }

        const everyoneAnswered = Array.from(qRoom.players.values()).every(
          (pl) => pl.answeredIndex !== null
        );
        if (everyoneAnswered) {
          qRoom.phase = "REVEAL";
          qRoom.revealTimer = 3.0;
        }
        broadcastQuizRoom(qRoom);
        return;
      }

      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      const member = room.members.get(session.clientId);
      if (!member) return;

      if (type === "room:switch_team") {
        if (room.gameState && room.gameState.phase !== "LOBBY" && room.gameState.phase !== "FINISHED") {
          return;
        }
        const requested = msg.team;
        const maxPerTeam = maxPlayersPerTeam(room.mode);

        if (requested === "blue" || requested === "red") {
          const count = Array.from(room.members.values()).filter(
            (m) => m.team === requested && m.id !== member.id
          ).length;
          if (count >= maxPerTeam) {
            sendJson(ws, { type: "error", message: "Cette équipe est déjà complète." });
            return;
          }
          member.team = requested;
          member.ready = true;
        } else {
          member.team = "spectator";
          member.ready = false;
        }

        broadcastRoom(room, {
          type: "room:snapshot",
          room: serializeRoomSnapshot(room),
        });
        return;
      }

      if (type === "room:update_settings") {
        if (!member.isHost) return;
        if (room.gameState && room.gameState.phase !== "LOBBY" && room.gameState.phase !== "FINISHED") {
          return;
        }
        if (msg.mode === "1v1" || msg.mode === "2v2" || msg.mode === "3v3") {
          room.mode = msg.mode;
        }
        if (typeof msg.withGoalies === "boolean") room.withGoalies = msg.withGoalies;
        if (typeof msg.powerUpsEnabled === "boolean") room.powerUpsEnabled = msg.powerUpsEnabled;
        if (msg.tieBreaker === "penalties" || msg.tieBreaker === "golden_goal") {
          room.tieBreaker = msg.tieBreaker;
        }
        if (msg.appearance && typeof msg.appearance === "object") {
          const ap = msg.appearance as Record<string, unknown>;
          if (ap.stadium) room.appearance.stadium = sanitizeStadium(ap.stadium);
          if (ap.blueColor) room.appearance.blueColor = sanitizeColor(ap.blueColor, room.appearance.blueColor);
          if (ap.redColor) room.appearance.redColor = sanitizeColor(ap.redColor, room.appearance.redColor);
        }
        if ([90, 120, 180].includes(Number(msg.durationSec))) {
          room.durationSec = Number(msg.durationSec);
        }
        broadcastRoom(room, {
          type: "room:snapshot",
          room: serializeRoomSnapshot(room),
        });
        return;
      }

      if (type === "room:start") {
        if (!member.isHost) return;
        const fillBots = msg.fillBots !== false;
        const players = buildMatchPlayersForRoom(room, fillBots);
        const blueCount = players.filter((p) => p.team === "blue").length;
        const redCount = players.filter((p) => p.team === "red").length;

        if (blueCount === 0 || redCount === 0) {
          sendJson(ws, {
            type: "error",
            message: "Il faut au moins un joueur dans chaque équipe (ou activez les coéquipiers IA).",
          });
          return;
        }

        room.recordedFinish = false;
        room.gameState = createMatchState({
          mode: room.mode,
          withGoalies: room.withGoalies,
          powerUpsEnabled: room.powerUpsEnabled,
          tieBreaker: room.tieBreaker,
          appearance: room.appearance,
          durationSec: room.durationSec,
          players,
        });

        broadcastRoom(room, {
          type: "room:snapshot",
          room: serializeRoomSnapshot(room),
        });
        return;
      }

      if (type === "room:rematch") {
        if (!member.isHost) return;
        room.gameState = null;
        room.recordedFinish = false;
        broadcastRoom(room, {
          type: "room:snapshot",
          room: serializeRoomSnapshot(room),
        });
        return;
      }

      if (type === "game:input") {
        const sanitized = sanitizeInput(msg.input);
        room.inputs[session.clientId] = sanitized;

        const wantSwitch = Boolean(sanitized.switchPressed) && !room.prevSwitch[session.clientId];
        room.prevSwitch[session.clientId] = Boolean(sanitized.switchPressed);
        if (wantSwitch && room.gameState && room.gameState.phase === "PLAYING") {
          switchControlledPlayer(room.gameState, session.clientId);
        }
        return;
      }

      if (type === "chat:send") {
        const text = typeof msg.text === "string" ? msg.text.replace(/[<>]/g, "").trim().slice(0, 120) : "";
        if (!text) return;
        const entry: ChatEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderName: member.name,
          senderTeam: member.team,
          text,
          timestamp: Date.now(),
          isReaction: Boolean(msg.isReaction),
        };
        room.chat.push(entry);
        if (room.chat.length > 60) {
          room.chat = room.chat.slice(-60);
        }
        broadcastRoom(room, {
          type: "chat:new",
          entry,
        });
      }
    });

    ws.on("close", () => {
      const session = socketToClient.get(ws);
      if (session?.roomCode) {
        removeClientFromRoom(session.clientId, session.roomCode);
      }
      if (session?.quizCode) {
        removeClientFromQuiz(session.clientId, session.quizCode);
      }
      socketToClient.delete(ws);
    });
  });

  // Quiz Duel 250ms tick loop
  setInterval(() => {
    for (const qRoom of quizRooms.values()) {
      if (qRoom.phase === "QUESTION") {
        const prevSec = Math.ceil(qRoom.timeRemaining);
        qRoom.timeRemaining = Math.max(0, qRoom.timeRemaining - 0.25);
        if (qRoom.timeRemaining <= 0) {
          for (const p of qRoom.players.values()) {
            if (p.answeredIndex === null) {
              p.streak = 0;
              p.lastPointsEarned = 0;
            }
          }
          qRoom.phase = "REVEAL";
          qRoom.revealTimer = 3.2;
          broadcastQuizRoom(qRoom);
        } else if (Math.ceil(qRoom.timeRemaining) !== prevSec) {
          broadcastQuizRoom(qRoom);
        }
      } else if (qRoom.phase === "REVEAL") {
        qRoom.revealTimer -= 0.25;
        if (qRoom.revealTimer <= 0) {
          if (qRoom.questionIndex + 1 >= qRoom.questions.length) {
            qRoom.phase = "FINISHED";
            broadcastQuizRoom(qRoom);
          } else {
            qRoom.questionIndex += 1;
            const nextQ = qRoom.questions[qRoom.questionIndex];
            qRoom.phase = "QUESTION";
            qRoom.timeRemaining = getTierTimeLimitSec(nextQ.tier);
            for (const p of qRoom.players.values()) {
              p.answeredIndex = null;
              p.lastPointsEarned = 0;
            }
            broadcastQuizRoom(qRoom);
          }
        }
      }
    }
  }, 250);

  setInterval(() => {
    for (const room of rooms.values()) {
      const state = room.gameState;
      if (!state) continue;
      if (state.phase === "LOBBY" || state.phase === "FINISHED") continue;

      stepGameState(state, room.inputs, "pro", 1 / 60);

      if ((state.phase as string) === "FINISHED") {
        recordMatchToLeaderboard(room);
      }

      broadcastRoom(room, {
        type: "game:state",
        state,
      });
    }
  }, 1000 / 60);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        allowedHosts: true,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Stade Duel server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
