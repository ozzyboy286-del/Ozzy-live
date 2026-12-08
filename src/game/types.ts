export type Team = "blue" | "red";

export type MatchMode = "1v1" | "2v2" | "3v3";

export type BotDifficulty = "amateur" | "pro" | "legende";

export type TieBreakerMode = "penalties" | "golden_goal";

export type StadiumTheme = "classic" | "street" | "snow";

export type PowerUpKind = "fire_shot" | "speed_boost" | "freeze_foes";

export type MatchPhase =
  | "LOBBY"
  | "COUNTDOWN"
  | "PLAYING"
  | "GOAL_CELEBRATION"
  | "PENALTIES"
  | "FINISHED";

export interface PlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  kickHeld: boolean;
  passPressed?: boolean;
  slidePressed?: boolean;
  switchPressed?: boolean;
  ax?: number;
  ay?: number;
}

export interface PitchPlayer {
  id: string;
  name: string;
  number: number;
  team: Team;
  isBot: boolean;
  isGoalie: boolean;
  ownerClientId?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  stamina: number;
  kickCharge: number;
  kickCooldown: number;
  kickBuffer: number;
  dribbleCooldown: number;
  slideTimer: number;
  slideCooldown: number;
  slowTimer: number;
  buffKind: PowerUpKind | null;
  buffTimer: number;
  justKickedTimer: number;
  prevKickHeld: boolean;
  prevPassPressed: boolean;
  prevSlidePressed: boolean;
  goals: number;
  saves: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spinAngle: number;
  powerTimer: number;
  carrierId: string | null;
  lastTouchId: string | null;
  lastTouchName: string | null;
  lastTouchTeam: Team | null;
}

export interface PowerUpItem {
  id: string;
  kind: PowerUpKind;
  x: number;
  y: number;
  ttl: number;
}

export interface PenaltyState {
  round: number;
  kickingTeam: Team;
  blueResults: Array<"goal" | "miss">;
  redResults: Array<"goal" | "miss">;
  subPhase: "AIMING" | "SHOT_FLIGHT" | "ROUND_RESULT";
  timer: number;
  shooterId: string;
  shooterName: string;
  keeperId: string;
  keeperName: string;
  aimY: number;
  keeperY: number;
  shooterLocked: boolean;
  keeperLocked: boolean;
  outcome: "goal" | "save" | "post" | null;
}

export type MatchEvent =
  | "kick"
  | "power_kick"
  | "pass"
  | "slide"
  | "powerup"
  | "post"
  | "save"
  | "goal"
  | "whistle"
  | "countdown";

export interface MatchAppearance {
  stadium: StadiumTheme;
  blueColor: string;
  redColor: string;
}

export interface GameState {
  phase: MatchPhase;
  mode: MatchMode;
  withGoalies: boolean;
  powerUpsEnabled: boolean;
  tieBreaker: TieBreakerMode;
  appearance: MatchAppearance;
  durationSec: number;
  timeRemaining: number;
  isOvertime: boolean;
  countdownSec: number;
  countdownTickAcc: number;
  celebrationTimer: number;
  lastGoalTeam: Team | null;
  lastScorerName: string | null;
  scoreBlue: number;
  scoreRed: number;
  players: PitchPlayer[];
  ball: BallState;
  powerUps: PowerUpItem[];
  powerUpSpawnTimer: number;
  penalty: PenaltyState | null;
  tick: number;
  events: MatchEvent[];
}

export interface RoomMember {
  id: string;
  name: string;
  number: number;
  team: Team | "spectator";
  ready: boolean;
  isHost: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  mode: MatchMode;
  withGoalies: boolean;
  powerUpsEnabled: boolean;
  tieBreaker: TieBreakerMode;
  stadium: StadiumTheme;
  durationSec: number;
  phase: MatchPhase;
  playerCount: number;
  maxPlayers: number;
  scoreBlue: number;
  scoreRed: number;
}

export interface ChatEntry {
  id: string;
  senderName: string;
  senderTeam: Team | "spectator";
  text: string;
  timestamp: number;
  isReaction?: boolean;
}

export interface LeaderboardEntry {
  name: string;
  wins: number;
  losses: number;
  goals: number;
  matches: number;
  lastPlayed: number;
}
