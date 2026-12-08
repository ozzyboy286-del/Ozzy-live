import React, { useCallback, useEffect, useRef, useState } from "react";
import { LobbyView } from "./components/LobbyView.tsx";
import { MatchArenaView } from "./components/MatchArenaView.tsx";
import { OnlineRoomView, type RoomSnapshot } from "./components/OnlineRoomView.tsx";
import type { QuizRoomSnapshot } from "./components/QuizView.tsx";
import type {
  BotDifficulty,
  ChatEntry,
  GameState,
  MatchAppearance,
  MatchMode,
  PlayerInput,
  Team,
  TieBreakerMode,
} from "./game/types.ts";

type ScreenMode =
  | { type: "lobby" }
  | {
      type: "local_match";
      kind: "ai" | "local2p";
      mode: MatchMode;
      withGoalies: boolean;
      powerUpsEnabled: boolean;
      tieBreaker: TieBreakerMode;
      appearance: MatchAppearance;
      durationSec: number;
      difficulty: BotDifficulty;
    }
  | { type: "online_room" };

const PROFILE_STORAGE_KEY = "stade_duel_profile_v1";

function loadSavedProfile(): { name: string; number: number } {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { name: "jboy Ozzy", number: 10 };
    const parsed = JSON.parse(raw) as { name?: string; number?: number };
    return {
      name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name : "jboy Ozzy",
      number: typeof parsed.number === "number" ? parsed.number : 10,
    };
  } catch {
    return { name: "jboy Ozzy", number: 10 };
  }
}

export default function App() {
  const initial = loadSavedProfile();
  const [playerName, setPlayerName] = useState(initial.name);
  const [playerNumber, setPlayerNumber] = useState(initial.number);
  const [screen, setScreen] = useState<ScreenMode>({ type: "lobby" });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string>("");
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [onlineGameState, setOnlineGameState] = useState<GameState | null>(null);
  const [quizRoom, setQuizRoom] = useState<QuizRoomSnapshot | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const handleProfileChange = (name: string, number: number) => {
    setPlayerName(name);
    setPlayerNumber(number);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ name, number }));
    } catch {
      // Ignore storage failures
    }
  };

  const ensureSocketConnected = useCallback((onOpenAction?: () => void) => {
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      onOpenAction?.();
      return;
    }
    if (existing && existing.readyState === WebSocket.CONNECTING) {
      pendingActionRef.current = onOpenAction || null;
      return;
    }

    pendingActionRef.current = onOpenAction || null;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/game`);
    wsRef.current = ws;

    ws.onopen = () => {
      setErrorMessage(null);
      if (pendingActionRef.current) {
        const fn = pendingActionRef.current;
        pendingActionRef.current = null;
        fn();
      }
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data as string) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === "welcome" && typeof msg.clientId === "string") {
        setClientId(msg.clientId);
        return;
      }

      if (msg.type === "pong" && typeof msg.t === "number") {
        setPingMs(Math.max(1, Math.round(performance.now() - msg.t)));
        return;
      }

      if (msg.type === "error" && typeof msg.message === "string") {
        setErrorMessage(msg.message);
        return;
      }

      if (msg.type === "room:joined" || msg.type === "room:snapshot") {
        if (typeof msg.clientId === "string") setClientId(msg.clientId);
        const r = msg.room as RoomSnapshot & { gameState?: GameState | null };
        setRoom({
          code: r.code,
          name: r.name,
          mode: r.mode,
          withGoalies: r.withGoalies,
          powerUpsEnabled: r.powerUpsEnabled,
          tieBreaker: r.tieBreaker,
          appearance: r.appearance,
          durationSec: r.durationSec,
          isPublic: r.isPublic,
          members: r.members,
          chat: r.chat,
        });
        setOnlineGameState(r.gameState || null);
        setScreen({ type: "online_room" });
        setErrorMessage(null);
        return;
      }

      if (msg.type === "room:left") {
        setRoom(null);
        setOnlineGameState(null);
        setScreen({ type: "lobby" });
        return;
      }

      if (msg.type === "game:state") {
        setOnlineGameState(msg.state as GameState);
        return;
      }

      if (msg.type === "quiz:joined" || msg.type === "quiz:state") {
        if (typeof msg.clientId === "string") setClientId(msg.clientId);
        setQuizRoom(msg.quizRoom as QuizRoomSnapshot);
        setErrorMessage(null);
        return;
      }

      if (msg.type === "quiz:left") {
        setQuizRoom(null);
        return;
      }

      if (msg.type === "chat:new") {
        const entry = msg.entry as ChatEntry;
        setRoom((prev) =>
          prev
            ? {
                ...prev,
                chat: [...prev.chat.slice(-40), entry],
              }
            : prev
        );
      }
    };

    ws.onerror = () => {
      setErrorMessage("Connexion temps réel interrompue. Veuillez réessayer.");
    };

    ws.onclose = () => {
      wsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (screen.type !== "online_room") return;
    const id = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ping", t: performance.now() }));
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [screen.type]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get("room");
    if (inviteCode && inviteCode.trim().length >= 3) {
      const cleanCode = inviteCode.trim().toUpperCase();
      ensureSocketConnected(() => {
        wsRef.current?.send(
          JSON.stringify({
            type: "room:join",
            code: cleanCode,
            name: playerName,
            number: playerNumber,
          })
        );
      });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [ensureSocketConnected]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleCreateRoom = (opts: {
    roomName: string;
    mode: MatchMode;
    withGoalies: boolean;
    powerUpsEnabled: boolean;
    tieBreaker: TieBreakerMode;
    appearance: MatchAppearance;
    durationSec: number;
    isPublic: boolean;
  }) => {
    setErrorMessage(null);
    ensureSocketConnected(() => {
      sendWs({
        type: "room:create",
        name: playerName,
        number: playerNumber,
        ...opts,
      });
    });
  };

  const handleJoinRoom = (code: string) => {
    setErrorMessage(null);
    ensureSocketConnected(() => {
      sendWs({
        type: "room:join",
        code,
        name: playerName,
        number: playerNumber,
      });
    });
  };

  const handleLeaveOnlineRoom = () => {
    sendWs({ type: "room:leave" });
    setRoom(null);
    setOnlineGameState(null);
    setScreen({ type: "lobby" });
  };

  const handleSendInput = useCallback(
    (input: PlayerInput) => {
      sendWs({ type: "game:input", input });
    },
    [sendWs]
  );

  const handleCreateQuizRoom = () => {
    setErrorMessage(null);
    ensureSocketConnected(() => {
      sendWs({ type: "quiz:create", name: playerName });
    });
  };

  const handleJoinQuizRoom = (code: string) => {
    setErrorMessage(null);
    ensureSocketConnected(() => {
      sendWs({ type: "quiz:join", code, name: playerName });
    });
  };

  const handleStartQuizRoom = (count: number) => {
    sendWs({ type: "quiz:start", count });
  };

  const handleAnswerQuizRoom = (optionIndex: number) => {
    sendWs({ type: "quiz:answer", optionIndex });
  };

  const handleLeaveQuizRoom = () => {
    sendWs({ type: "quiz:leave" });
    setQuizRoom(null);
  };

  if (screen.type === "local_match") {
    return (
      <MatchArenaView
        kind={screen.kind}
        playerName={playerName}
        playerNumber={playerNumber}
        localMode={screen.mode}
        withGoalies={screen.withGoalies}
        powerUpsEnabled={screen.powerUpsEnabled}
        tieBreaker={screen.tieBreaker}
        appearance={screen.appearance}
        durationSec={screen.durationSec}
        botDifficulty={screen.difficulty}
        onLeaveMatch={() => setScreen({ type: "lobby" })}
      />
    );
  }

  if (screen.type === "online_room" && room) {
    const me = room.members.find((m) => m.id === clientId);
    const isHost = Boolean(me?.isHost);

    if (onlineGameState && onlineGameState.phase !== "LOBBY") {
      return (
        <MatchArenaView
          kind="online"
          onlineState={onlineGameState}
          localClientId={clientId}
          isHost={isHost}
          pingMs={pingMs}
          recentChat={room.chat}
          onSendInput={handleSendInput}
          onSendReaction={(text) =>
            sendWs({ type: "chat:send", text, isReaction: true })
          }
          onOnlineRematch={() => sendWs({ type: "room:rematch" })}
          onLeaveMatch={handleLeaveOnlineRoom}
        />
      );
    }

    return (
      <OnlineRoomView
        room={room}
        clientId={clientId}
        pingMs={pingMs}
        errorMessage={errorMessage}
        onSwitchTeam={(team: Team | "spectator") =>
          sendWs({ type: "room:switch_team", team })
        }
        onUpdateSettings={(settings) =>
          sendWs({ type: "room:update_settings", ...settings })
        }
        onStartMatch={(fillBots) => sendWs({ type: "room:start", fillBots })}
        onSendChat={(text, isReaction) =>
          sendWs({ type: "chat:send", text, isReaction })
        }
        onLeaveRoom={handleLeaveOnlineRoom}
      />
    );
  }

  return (
    <LobbyView
      playerName={playerName}
      playerNumber={playerNumber}
      onChangeProfile={handleProfileChange}
      errorMessage={errorMessage}
      onCreateRoom={handleCreateRoom}
      onJoinRoom={handleJoinRoom}
      onStartLocalMatch={(opts) =>
        setScreen({
          type: "local_match",
          kind: opts.kind,
          mode: opts.mode,
          withGoalies: opts.withGoalies,
          powerUpsEnabled: opts.powerUpsEnabled,
          tieBreaker: opts.tieBreaker,
          appearance: opts.appearance,
          durationSec: opts.durationSec,
          difficulty: opts.difficulty,
        })
      }
      quizRoom={quizRoom}
      clientId={clientId}
      onCreateQuizRoom={handleCreateQuizRoom}
      onJoinQuizRoom={handleJoinQuizRoom}
      onStartQuizRoom={handleStartQuizRoom}
      onAnswerQuizRoom={handleAnswerQuizRoom}
      onLeaveQuizRoom={handleLeaveQuizRoom}
    />
  );
}
