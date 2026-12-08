import type {
  BallState,
  BotDifficulty,
  GameState,
  MatchAppearance,
  MatchEvent,
  MatchMode,
  PenaltyState,
  PitchPlayer,
  PlayerInput,
  PowerUpKind,
  Team,
  TieBreakerMode,
} from "./types.ts";

export const PITCH = {
  width: 1000,
  height: 600,
  left: 56,
  right: 944,
  top: 44,
  bottom: 556,
  centerX: 500,
  centerY: 300,
  goalTop: 226,
  goalBottom: 374,
  goalDepth: 40,
  cornerRadius: 38,
  postRadius: 7,
} as const;

export const PLAYER_RADIUS = 18;
export const BALL_RADIUS = 13;

const BASE_ACCEL = 0.68;
const SPRINT_ACCEL = 0.96;
const PLAYER_DAMPING = 0.835;
const BALL_DAMPING = 0.986;
const BALL_MAX_SPEED = 16.5;
const KICK_REACH = PLAYER_RADIUS + BALL_RADIUS + 20;

export const EMPTY_INPUT: PlayerInput = {
  up: false,
  down: false,
  left: false,
  right: false,
  sprint: false,
  kickHeld: false,
  passPressed: false,
  slidePressed: false,
  switchPressed: false,
};

export const DEFAULT_APPEARANCE: MatchAppearance = {
  stadium: "classic",
  blueColor: "#2563EB",
  redColor: "#E11D48",
};

const GOAL_POSTS = [
  { x: PITCH.left, y: PITCH.goalTop },
  { x: PITCH.left, y: PITCH.goalBottom },
  { x: PITCH.right, y: PITCH.goalTop },
  { x: PITCH.right, y: PITCH.goalBottom },
];

export function createInitialBall(): BallState {
  return {
    x: PITCH.centerX,
    y: PITCH.centerY,
    vx: 0,
    vy: 0,
    spinAngle: 0,
    powerTimer: 0,
    carrierId: null,
    lastTouchId: null,
    lastTouchName: null,
    lastTouchTeam: null,
  };
}

export function createPitchPlayer(params: {
  id: string;
  name: string;
  number: number;
  team: Team;
  isBot?: boolean;
  isGoalie?: boolean;
  ownerClientId?: string;
}): PitchPlayer {
  return {
    id: params.id,
    name: params.name,
    number: params.number,
    team: params.team,
    isBot: Boolean(params.isBot),
    isGoalie: Boolean(params.isGoalie),
    ownerClientId: params.ownerClientId,
    x: PITCH.centerX,
    y: PITCH.centerY,
    vx: 0,
    vy: 0,
    facingX: params.team === "blue" ? 1 : -1,
    facingY: 0,
    stamina: 100,
    kickCharge: 0,
    kickCooldown: 0,
    kickBuffer: 0,
    dribbleCooldown: 0,
    slideTimer: 0,
    slideCooldown: 0,
    slowTimer: 0,
    buffKind: null,
    buffTimer: 0,
    justKickedTimer: 0,
    prevKickHeld: false,
    prevPassPressed: false,
    prevSlidePressed: false,
    goals: 0,
    saves: 0,
  };
}

export function positionPlayersForKickoff(players: PitchPlayer[]): void {
  const blueOutfield = players.filter((p) => p.team === "blue" && !p.isGoalie);
  const redOutfield = players.filter((p) => p.team === "red" && !p.isGoalie);

  const placeOutfield = (list: PitchPlayer[], team: Team) => {
    const dir = team === "blue" ? -1 : 1;
    list.forEach((p, idx) => {
      let offsetX = 155;
      let spreadY: number = PITCH.centerY;

      if (list.length === 2) {
        offsetX = idx === 0 ? 140 : 215;
        spreadY = PITCH.centerY + (idx === 0 ? -92 : 92);
      } else if (list.length >= 3) {
        if (idx === 0) {
          offsetX = 120;
          spreadY = PITCH.centerY;
        } else if (idx === 1) {
          offsetX = 215;
          spreadY = PITCH.centerY - 115;
        } else {
          offsetX = 215;
          spreadY = PITCH.centerY + 115;
        }
      }

      p.x = PITCH.centerX + dir * offsetX;
      p.y = spreadY;
      p.vx = 0;
      p.vy = 0;
      p.facingX = team === "blue" ? 1 : -1;
      p.facingY = 0;
      p.stamina = 100;
      p.kickCharge = 0;
      p.kickCooldown = 0;
      p.kickBuffer = 0;
      p.dribbleCooldown = 0;
      p.slideTimer = 0;
      p.slideCooldown = 0;
      p.slowTimer = 0;
      p.justKickedTimer = 0;
      p.prevKickHeld = false;
      p.prevPassPressed = false;
      p.prevSlidePressed = false;
    });
  };

  placeOutfield(blueOutfield, "blue");
  placeOutfield(redOutfield, "red");

  for (const p of players) {
    if (p.isGoalie) {
      p.x = p.team === "blue" ? PITCH.left + 26 : PITCH.right - 26;
      p.y = PITCH.centerY;
      p.vx = 0;
      p.vy = 0;
      p.facingX = p.team === "blue" ? 1 : -1;
      p.facingY = 0;
      p.stamina = 100;
      p.kickCharge = 0;
      p.kickCooldown = 0;
      p.kickBuffer = 0;
      p.dribbleCooldown = 0;
      p.slideTimer = 0;
      p.slideCooldown = 0;
      p.slowTimer = 0;
      p.justKickedTimer = 0;
      p.prevKickHeld = false;
      p.prevPassPressed = false;
      p.prevSlidePressed = false;
    }
  }
}

export function createMatchState(params: {
  mode: MatchMode;
  withGoalies: boolean;
  powerUpsEnabled?: boolean;
  tieBreaker?: TieBreakerMode;
  appearance?: Partial<MatchAppearance>;
  durationSec: number;
  players: PitchPlayer[];
  skipCountdown?: boolean;
}): GameState {
  const players = params.players.map((p) => ({ ...p }));
  if (params.withGoalies) {
    if (!players.some((p) => p.team === "blue" && p.isGoalie)) {
      players.push(
        createPitchPlayer({
          id: "gk-blue",
          name: "Gardien Bleu",
          number: 1,
          team: "blue",
          isBot: true,
          isGoalie: true,
        })
      );
    }
    if (!players.some((p) => p.team === "red" && p.isGoalie)) {
      players.push(
        createPitchPlayer({
          id: "gk-red",
          name: "Gardien Rouge",
          number: 1,
          team: "red",
          isBot: true,
          isGoalie: true,
        })
      );
    }
  }

  positionPlayersForKickoff(players);

  return {
    phase: params.skipCountdown ? "PLAYING" : "COUNTDOWN",
    mode: params.mode,
    withGoalies: params.withGoalies,
    powerUpsEnabled: Boolean(params.powerUpsEnabled),
    tieBreaker: params.tieBreaker ?? "penalties",
    appearance: {
      stadium: params.appearance?.stadium ?? DEFAULT_APPEARANCE.stadium,
      blueColor: params.appearance?.blueColor ?? DEFAULT_APPEARANCE.blueColor,
      redColor: params.appearance?.redColor ?? DEFAULT_APPEARANCE.redColor,
    },
    durationSec: params.durationSec,
    timeRemaining: params.durationSec,
    isOvertime: false,
    countdownSec: params.skipCountdown ? 0 : 3,
    countdownTickAcc: 0,
    celebrationTimer: 0,
    lastGoalTeam: null,
    lastScorerName: null,
    scoreBlue: 0,
    scoreRed: 0,
    players,
    ball: createInitialBall(),
    powerUps: [],
    powerUpSpawnTimer: 320,
    penalty: null,
    tick: 0,
    events: params.skipCountdown ? ["whistle"] : ["countdown"],
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function switchControlledPlayer(
  state: GameState,
  clientId: string
): PitchPlayer | null {
  const current = state.players.find(
    (p) => !p.isBot && !p.isGoalie && (p.ownerClientId === clientId || p.id === clientId)
  );
  if (!current) return null;

  // Prefer teammate closest to the ball who isn't controlled by another human
  const candidates = state.players.filter(
    (p) =>
      !p.isGoalie &&
      p.team === current.team &&
      p.id !== current.id &&
      p.isBot &&
      (!p.ownerClientId || p.ownerClientId === clientId)
  );
  if (candidates.length === 0) return current;

  candidates.sort((a, b) => {
    const da = Math.hypot(a.x - state.ball.x, a.y - state.ball.y);
    const db = Math.hypot(b.x - state.ball.x, b.y - state.ball.y);
    return da - db;
  });

  const next = candidates[0];
  const hadOwnerField = current.ownerClientId;
  current.isBot = true;
  if (!hadOwnerField) {
    current.ownerClientId = undefined;
  }
  next.isBot = false;
  next.ownerClientId = clientId;
  return next;
}

function computeGoalieInput(player: PitchPlayer, ball: BallState): PlayerInput {
  const homeX = player.team === "blue" ? PITCH.left + 26 : PITCH.right - 26;
  const attackDir = player.team === "blue" ? 1 : -1;
  const distToOwnGoal = Math.abs(ball.x - homeX);
  const inBox =
    distToOwnGoal < 145 &&
    ball.y > PITCH.goalTop - 65 &&
    ball.y < PITCH.goalBottom + 65;

  let targetX = homeX;
  let targetY = clamp(
    ball.y + ball.vy * 7,
    PITCH.goalTop + 14,
    PITCH.goalBottom - 14
  );
  let kickHeld = false;
  let sprint = false;

  if (inBox) {
    const ballBehind =
      (player.team === "blue" && ball.x < player.x - 4) ||
      (player.team === "red" && ball.x > player.x + 4);
    if (!ballBehind) {
      targetX = homeX + attackDir * Math.min(72, Math.max(0, distToOwnGoal - 18));
      targetY = clamp(ball.y, PITCH.goalTop - 30, PITCH.goalBottom + 30);
      sprint = distToOwnGoal < 95;
    }
    const dx = ball.x - player.x;
    const dy = ball.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < KICK_REACH - 4 && !ballBehind) {
      if (player.kickCooldown === 0 && !player.prevKickHeld) {
        kickHeld = true;
      }
    }
  }

  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    return { up: false, down: false, left: false, right: false, sprint: false, kickHeld };
  }

  return {
    up: dy < -3,
    down: dy > 3,
    left: dx < -3,
    right: dx > 3,
    sprint,
    kickHeld,
    ax: clamp(dx / 18, -1, 1),
    ay: clamp(dy / 18, -1, 1),
  };
}

export function computeOutfieldBotInput(
  player: PitchPlayer,
  state: GameState,
  difficulty: BotDifficulty
): PlayerInput {
  const ball = state.ball;
  const enemyGoalX = player.team === "blue" ? PITCH.right : PITCH.left;
  const ownGoalX = player.team === "blue" ? PITCH.left : PITCH.right;
  const attackDir = player.team === "blue" ? 1 : -1;

  const reactionLookahead =
    difficulty === "legende" ? 10 : difficulty === "pro" ? 6 : 2;
  const speedScale =
    difficulty === "legende" ? 1.0 : difficulty === "pro" ? 0.88 : 0.72;
  const canSprint = difficulty !== "amateur";

  const predBallX = clamp(ball.x + ball.vx * reactionLookahead, PITCH.left + 20, PITCH.right - 20);
  const predBallY = clamp(ball.y + ball.vy * reactionLookahead, PITCH.top + 20, PITCH.bottom - 20);

  const targetCornerY =
    predBallY > PITCH.centerY ? PITCH.goalTop + 34 : PITCH.goalBottom - 34;

  const gx = enemyGoalX - predBallX;
  const gy = targetCornerY - predBallY;
  const gDist = Math.hypot(gx, gy) || 1;
  const dirToGoalX = gx / gDist;
  const dirToGoalY = gy / gDist;

  const hasBall = ball.carrierId === player.id;
  const isBehindBall =
    hasBall ||
    (player.team === "blue" && player.x < predBallX - 6) ||
    (player.team === "red" && player.x > predBallX + 6);

  let targetX: number;
  let targetY: number;

  if (hasBall) {
    targetX = enemyGoalX;
    targetY = targetCornerY;
  } else if (isBehindBall) {
    targetX = predBallX - dirToGoalX * 14;
    targetY = predBallY - dirToGoalY * 14;
  } else {
    const sidestepY = predBallY > PITCH.centerY ? -52 : 52;
    targetX = clamp(predBallX - attackDir * 58, PITCH.left + 32, PITCH.right - 32);
    targetY = clamp(predBallY + sidestepY, PITCH.top + 28, PITCH.bottom - 28);
  }

  // Team spacing in 2v2 / 3v3
  const teammates = state.players.filter(
    (p) => p.team === player.team && !p.isGoalie && p.id !== player.id
  );
  if (teammates.length > 0 && !hasBall) {
    const myDist = Math.hypot(player.x - ball.x, player.y - ball.y);
    const mateCarries = teammates.some((m) => ball.carrierId === m.id);
    const mateCloser = teammates.some(
      (m) => Math.hypot(m.x - ball.x, m.y - ball.y) + 26 < myDist
    );
    if (mateCarries || mateCloser) {
      // Move into an open attacking lane ahead or support behind
      const laneOffset = player.id.endsWith("2") || player.number % 2 === 0 ? -115 : 115;
      targetX = clamp(
        mateCarries ? predBallX + attackDir * 110 : (ownGoalX + predBallX) * 0.55,
        PITCH.left + 90,
        PITCH.right - 90
      );
      targetY = clamp(
        predBallY > PITCH.centerY ? PITCH.centerY - Math.abs(laneOffset) : PITCH.centerY + Math.abs(laneOffset),
        PITCH.top + 48,
        PITCH.bottom - 48
      );
    }
  }

  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const distToTarget = Math.hypot(dx, dy) || 1;

  const distToBall = Math.hypot(ball.x - player.x, ball.y - player.y);
  const alignedToGoal =
    (player.team === "blue" && ball.x >= player.x - 4) ||
    (player.team === "red" && ball.x <= player.x + 4);

  const distToEnemyGoal = Math.hypot(enemyGoalX - player.x, targetCornerY - player.y);
  const shouldShootWhenCarrying =
    hasBall &&
    distToEnemyGoal < (difficulty === "legende" ? 390 : 320) &&
    ((player.team === "blue" && player.facingX > 0.35) ||
      (player.team === "red" && player.facingX < -0.35));

  let kickHeld = false;
  if (
    (shouldShootWhenCarrying || (!hasBall && distToBall < KICK_REACH - 2 && alignedToGoal)) &&
    player.kickCooldown === 0 &&
    !player.prevKickHeld
  ) {
    kickHeld = true;
  }

  // Bot slide tackle if an opponent is carrying nearby in Pro/Legende
  let slidePressed = false;
  if (
    difficulty !== "amateur" &&
    !hasBall &&
    ball.carrierId &&
    player.slideCooldown === 0 &&
    distToBall < 76
  ) {
    const carrier = state.players.find((p) => p.id === ball.carrierId);
    if (carrier && carrier.team !== player.team) {
      slidePressed = true;
    }
  }

  const sprint =
    canSprint &&
    player.stamina > 24 &&
    (hasBall || distToTarget > 95 || (isBehindBall && distToBall < 130 && gDist < 420));

  return {
    up: dy < -4,
    down: dy > 4,
    left: dx < -4,
    right: dx > 4,
    sprint,
    kickHeld,
    slidePressed,
    ax: clamp((dx / distToTarget) * speedScale, -1, 1),
    ay: clamp((dy / distToTarget) * speedScale, -1, 1),
  };
}

function resolveCircleCollision(
  ax: number,
  ay: number,
  avx: number,
  avy: number,
  ar: number,
  amass: number,
  bx: number,
  by: number,
  bvx: number,
  bvy: number,
  br: number,
  bmass: number,
  restitution: number
) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const minDist = ar + br;
  if (dist >= minDist || dist === 0) return null;

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;

  const totalMass = amass + bmass;
  const invA = bmass === Infinity ? 1 : bmass / totalMass;
  const invB = amass === Infinity ? 1 : amass / totalMass;

  const nextAx = bmass === Infinity ? ax - nx * overlap : ax - nx * overlap * invA;
  const nextAy = bmass === Infinity ? ay - ny * overlap : ay - ny * overlap * invA;
  const nextBx = amass === Infinity ? bx + nx * overlap : bx + nx * overlap * invB;
  const nextBy = amass === Infinity ? by + ny * overlap : by + ny * overlap * invB;

  const rvx = bvx - avx;
  const rvy = bvy - avy;
  const velAlongNormal = rvx * nx + rvy * ny;

  let nextAvx = avx;
  let nextAvy = avy;
  let nextBvx = bvx;
  let nextBvy = bvy;

  if (velAlongNormal < 0) {
    const invMassA = amass === Infinity ? 0 : 1 / amass;
    const invMassB = bmass === Infinity ? 0 : 1 / bmass;
    const j = (-(1 + restitution) * velAlongNormal) / (invMassA + invMassB);
    const impulseX = j * nx;
    const impulseY = j * ny;

    if (amass !== Infinity) {
      nextAvx -= impulseX * invMassA;
      nextAvy -= impulseY * invMassA;
    }
    if (bmass !== Infinity) {
      nextBvx += impulseX * invMassB;
      nextBvy += impulseY * invMassB;
    }
  }

  return {
    ax: nextAx,
    ay: nextAy,
    avx: nextAvx,
    avy: nextAvy,
    bx: nextBx,
    by: nextBy,
    bvx: nextBvx,
    bvy: nextBvy,
    impactSpeed: Math.abs(velAlongNormal),
  };
}

function bounceCornerBevels(ball: BallState): void {
  const r = PITCH.cornerRadius;
  const corners = [
    { cx: PITCH.left + r, cy: PITCH.top + r, sx: -1, sy: -1 },
    { cx: PITCH.right - r, cy: PITCH.top + r, sx: 1, sy: -1 },
    { cx: PITCH.left + r, cy: PITCH.bottom - r, sx: -1, sy: 1 },
    { cx: PITCH.right - r, cy: PITCH.bottom - r, sx: 1, sy: 1 },
  ];

  for (const c of corners) {
    const inQuadrant =
      (c.sx < 0 ? ball.x < c.cx : ball.x > c.cx) &&
      (c.sy < 0 ? ball.y < c.cy : ball.y > c.cy);
    if (!inQuadrant) continue;

    const dx = ball.x - c.cx;
    const dy = ball.y - c.cy;
    const dist = Math.hypot(dx, dy);
    const maxDist = r - BALL_RADIUS;
    if (dist > maxDist && dist > 0) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = c.cx + nx * maxDist;
      ball.y = c.cy + ny * maxDist;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot > 0) {
        ball.vx -= 1.8 * dot * nx;
        ball.vy -= 1.8 * dot * ny;
      }
    }
  }
}

function pickPenaltyPair(state: GameState, kickingTeam: Team, round: number) {
  const shooters = state.players.filter((p) => p.team === kickingTeam && !p.isGoalie);
  const defendingTeam: Team = kickingTeam === "blue" ? "red" : "blue";
  const keepers = state.players.filter((p) => p.team === defendingTeam);
  const preferredKeeper =
    keepers.find((p) => p.isGoalie) ||
    keepers.find((p) => !p.isBot) ||
    keepers[0];

  const shooter =
    shooters.length > 0
      ? shooters[(round - 1) % shooters.length]
      : state.players.find((p) => p.team === kickingTeam)!;

  return { shooter, keeper: preferredKeeper! };
}

function setupPenaltyTurn(
  state: GameState,
  round: number,
  kickingTeam: Team,
  blueResults: Array<"goal" | "miss">,
  redResults: Array<"goal" | "miss">
): void {
  const { shooter, keeper } = pickPenaltyPair(state, kickingTeam, round);

  // Move non-participating players cleanly to midfield sideline
  for (const p of state.players) {
    p.vx = 0;
    p.vy = 0;
    p.kickCharge = 0;
    p.slideTimer = 0;
    if (p.id === shooter.id) {
      p.x = 716;
      p.y = PITCH.centerY;
      p.facingX = 1;
      p.facingY = 0;
    } else if (p.id === keeper.id) {
      p.x = PITCH.right - 22;
      p.y = PITCH.centerY;
      p.facingX = -1;
      p.facingY = 0;
    } else {
      p.x = PITCH.centerX - 60;
      p.y = PITCH.top + 36;
      p.facingX = 1;
      p.facingY = 0;
    }
  }

  state.ball = {
    x: 762,
    y: PITCH.centerY,
    vx: 0,
    vy: 0,
    spinAngle: 0,
    powerTimer: 0,
    carrierId: null,
    lastTouchId: shooter.id,
    lastTouchName: shooter.name,
    lastTouchTeam: shooter.team,
  };

  state.penalty = {
    round,
    kickingTeam,
    blueResults,
    redResults,
    subPhase: "AIMING",
    timer: 4.0,
    shooterId: shooter.id,
    shooterName: shooter.name,
    keeperId: keeper.id,
    keeperName: keeper.name,
    aimY: PITCH.centerY,
    keeperY: PITCH.centerY,
    shooterLocked: false,
    keeperLocked: false,
    outcome: null,
  };
}

export function getPenaltyWinner(penalty: PenaltyState | null): Team | null {
  if (!penalty) return null;
  const blueGoals = penalty.blueResults.filter((r) => r === "goal").length;
  const redGoals = penalty.redResults.filter((r) => r === "goal").length;
  const blueTaken = penalty.blueResults.length;
  const redTaken = penalty.redResults.length;

  if (blueTaken <= 5 && redTaken <= 5) {
    const blueRem = 5 - blueTaken;
    const redRem = 5 - redTaken;
    if (blueGoals > redGoals + redRem) return "blue";
    if (redGoals > blueGoals + blueRem) return "red";
    if (blueTaken === 5 && redTaken === 5 && blueGoals !== redGoals) {
      return blueGoals > redGoals ? "blue" : "red";
    }
    return null;
  }

  // Sudden death after round 5: decide only when both teams took the same number of kicks
  if (blueTaken === redTaken && blueGoals !== redGoals) {
    return blueGoals > redGoals ? "blue" : "red";
  }
  return null;
}

function stepPenaltyShootout(
  state: GameState,
  inputs: Record<string, PlayerInput>,
  botDifficulty: BotDifficulty,
  dtSec: number,
  events: MatchEvent[]
): void {
  const pen = state.penalty;
  if (!pen) return;

  const shooter = state.players.find((p) => p.id === pen.shooterId);
  const keeper = state.players.find((p) => p.id === pen.keeperId);
  if (!shooter || !keeper) return;

  // Resolve human inputs: in Solo/Online, if the human controls a team and the active shooter/keeper is a bot on their team (like their team's goalie!), let them control the keeper too!
  const getInputForPenaltyRole = (p: PitchPlayer): PlayerInput | null => {
    const directKey = p.ownerClientId ?? p.id;
    if (!p.isBot && inputs[directKey]) return inputs[directKey];
    // Allow human team captain to control their goalie during penalties!
    const humanOnSameTeam = state.players.find(
      (other) => other.team === p.team && !other.isBot
    );
    if (humanOnSameTeam) {
      const k = humanOnSameTeam.ownerClientId ?? humanOnSameTeam.id;
      if (inputs[k]) return inputs[k];
    }
    return null;
  };

  if (pen.subPhase === "AIMING") {
    pen.timer = Math.max(0, pen.timer - dtSec);

    const shooterInput = getInputForPenaltyRole(shooter);
    if (shooterInput && !pen.shooterLocked) {
      const dy = (shooterInput.down ? 1 : 0) - (shooterInput.up ? 1 : 0);
      const analogY = shooterInput.ay ?? dy;
      pen.aimY = clamp(pen.aimY + analogY * 3.4, PITCH.goalTop + 14, PITCH.goalBottom - 14);
      if (shooterInput.kickHeld) {
        pen.shooterLocked = true;
      }
    } else if (!shooterInput && !pen.shooterLocked) {
      // Bot shooter chooses a corner smoothly and locks in
      const desiredAim =
        pen.round % 2 === 0 ? PITCH.goalTop + 26 : PITCH.goalBottom - 26;
      pen.aimY += (desiredAim - pen.aimY) * 0.08;
      if (pen.timer < 2.6) {
        pen.shooterLocked = true;
      }
    }

    const keeperInput = getInputForPenaltyRole(keeper);
    if (keeperInput && !pen.keeperLocked) {
      const dy = (keeperInput.down ? 1 : 0) - (keeperInput.up ? 1 : 0);
      const analogY = keeperInput.ay ?? dy;
      pen.keeperY = clamp(pen.keeperY + analogY * 3.8, PITCH.goalTop + 16, PITCH.goalBottom - 16);
      keeper.y += (pen.keeperY - keeper.y) * 0.25;
      if (keeperInput.kickHeld) {
        pen.keeperLocked = true;
      }
    } else if (!keeperInput && !pen.keeperLocked) {
      const spread = botDifficulty === "legende" ? 0.85 : botDifficulty === "pro" ? 0.55 : 0.25;
      const guessY =
        Math.sin(state.tick * 0.14) > 0
          ? PITCH.goalTop + 34
          : PITCH.goalBottom - 34;
      const targetKeeperY = PITCH.centerY + (guessY - PITCH.centerY) * spread;
      pen.keeperY += (targetKeeperY - pen.keeperY) * 0.07;
      keeper.y += (pen.keeperY - keeper.y) * 0.18;
      if (pen.timer < 2.2) {
        pen.keeperLocked = true;
      }
    }

    if ((pen.shooterLocked && pen.keeperLocked) || pen.timer <= 0) {
      pen.subPhase = "SHOT_FLIGHT";
      pen.timer = 1.45;
      const dx = PITCH.right + 16 - state.ball.x;
      const dy = pen.aimY - state.ball.y;
      const d = Math.hypot(dx, dy) || 1;
      state.ball.vx = (dx / d) * 14.2;
      state.ball.vy = (dy / d) * 14.2;
      state.ball.powerTimer = 28;
      shooter.x = 740;
      shooter.justKickedTimer = 10;
      events.push("power_kick");
    }
    return;
  }

  if (pen.subPhase === "SHOT_FLIGHT") {
    pen.timer = Math.max(0, pen.timer - dtSec);

    // Dive keeper rapidly toward pen.keeperY
    keeper.y += (pen.keeperY - keeper.y) * 0.28;

    state.ball.x += state.ball.vx;
    state.ball.y += state.ball.vy;
    state.ball.spinAngle += 0.4;
    if (state.ball.powerTimer > 0) state.ball.powerTimer -= 1;

    // Check goalkeeper save collision
    const dKeeper = Math.hypot(state.ball.x - keeper.x, state.ball.y - keeper.y);
    if (dKeeper <= PLAYER_RADIUS + BALL_RADIUS + 4 && !pen.outcome) {
      pen.outcome = "save";
      state.ball.vx = -Math.abs(state.ball.vx) * 0.55;
      state.ball.vy *= 0.6;
      keeper.saves += 1;
      events.push("save");
      pen.subPhase = "ROUND_RESULT";
      pen.timer = 1.3;
      if (pen.kickingTeam === "blue") pen.blueResults.push("miss");
      else pen.redResults.push("miss");
      return;
    }

    // Check goalpost hit
    for (const post of [
      { x: PITCH.right, y: PITCH.goalTop },
      { x: PITCH.right, y: PITCH.goalBottom },
    ]) {
      const dPost = Math.hypot(state.ball.x - post.x, state.ball.y - post.y);
      if (dPost <= BALL_RADIUS + PITCH.postRadius && !pen.outcome) {
        pen.outcome = "post";
        state.ball.vx = -Math.abs(state.ball.vx) * 0.65;
        state.ball.vy = (state.ball.y > post.y ? 1 : -1) * 4.5;
        events.push("post");
        pen.subPhase = "ROUND_RESULT";
        pen.timer = 1.3;
        if (pen.kickingTeam === "blue") pen.blueResults.push("miss");
        else pen.redResults.push("miss");
        return;
      }
    }

    // Check goal scored
    if (
      state.ball.x > PITCH.right + BALL_RADIUS * 0.45 &&
      state.ball.y > PITCH.goalTop &&
      state.ball.y < PITCH.goalBottom &&
      !pen.outcome
    ) {
      pen.outcome = "goal";
      shooter.goals += 1;
      events.push("goal");
      pen.subPhase = "ROUND_RESULT";
      pen.timer = 1.3;
      if (pen.kickingTeam === "blue") pen.blueResults.push("goal");
      else pen.redResults.push("goal");
      return;
    }

    if (pen.timer <= 0 && !pen.outcome) {
      pen.outcome = "save";
      pen.subPhase = "ROUND_RESULT";
      pen.timer = 1.2;
      if (pen.kickingTeam === "blue") pen.blueResults.push("miss");
      else pen.redResults.push("miss");
    }
    return;
  }

  if (pen.subPhase === "ROUND_RESULT") {
    pen.timer = Math.max(0, pen.timer - dtSec);
    state.ball.x = clamp(state.ball.x + state.ball.vx, PITCH.left + 20, PITCH.right + PITCH.goalDepth - BALL_RADIUS);
    state.ball.y = clamp(state.ball.y + state.ball.vy, PITCH.top + 20, PITCH.bottom - 20);
    state.ball.vx *= 0.88;
    state.ball.vy *= 0.88;

    if (pen.timer <= 0) {
      const winner = getPenaltyWinner(pen);
      if (winner) {
        state.phase = "FINISHED";
        events.push("whistle");
        return;
      }

      const nextTeam: Team = pen.kickingTeam === "blue" ? "red" : "blue";
      const nextRound = nextTeam === "blue" ? pen.round + 1 : pen.round;
      setupPenaltyTurn(
        state,
        nextRound,
        nextTeam,
        pen.blueResults,
        pen.redResults
      );
      events.push("whistle");
    }
  }
}

export function stepGameState(
  state: GameState,
  inputs: Record<string, PlayerInput>,
  botDifficulty: BotDifficulty = "pro",
  dtSec = 1 / 60
): void {
  const events: MatchEvent[] = [];
  state.events = events;
  state.tick += 1;

  if (state.phase === "LOBBY" || state.phase === "FINISHED") {
    return;
  }

  if (state.phase === "COUNTDOWN") {
    state.countdownTickAcc += dtSec;
    if (state.countdownTickAcc >= 1) {
      state.countdownTickAcc -= 1;
      state.countdownSec -= 1;
      if (state.countdownSec <= 0) {
        state.phase = "PLAYING";
        state.countdownSec = 0;
        events.push("whistle");
      } else {
        events.push("countdown");
      }
    }
    return;
  }

  if (state.phase === "PENALTIES") {
    stepPenaltyShootout(state, inputs, botDifficulty, dtSec, events);
    return;
  }

  if (state.phase === "GOAL_CELEBRATION") {
    state.celebrationTimer -= dtSec;
    state.ball.x += state.ball.vx;
    state.ball.y += state.ball.vy;
    state.ball.vx *= 0.92;
    state.ball.vy *= 0.92;
    state.ball.y = clamp(
      state.ball.y,
      PITCH.goalTop + BALL_RADIUS,
      PITCH.goalBottom - BALL_RADIUS
    );
    if (state.ball.x < PITCH.centerX) {
      state.ball.x = clamp(
        state.ball.x,
        PITCH.left - PITCH.goalDepth + BALL_RADIUS,
        PITCH.left - 2
      );
    } else {
      state.ball.x = clamp(
        state.ball.x,
        PITCH.right + 2,
        PITCH.right + PITCH.goalDepth - BALL_RADIUS
      );
    }

    if (state.celebrationTimer <= 0) {
      if (state.isOvertime) {
        state.phase = "FINISHED";
        events.push("whistle");
        return;
      }
      state.ball = createInitialBall();
      positionPlayersForKickoff(state.players);
      state.phase = "PLAYING";
      events.push("whistle");
    }
    return;
  }

  // PLAYING phase
  if (!state.isOvertime) {
    state.timeRemaining = Math.max(0, state.timeRemaining - dtSec);
    if (state.timeRemaining <= 0) {
      if (state.scoreBlue === state.scoreRed) {
        if (state.tieBreaker === "penalties") {
          state.phase = "PENALTIES";
          state.powerUps = [];
          setupPenaltyTurn(state, 1, "blue", [], []);
          events.push("whistle");
          return;
        }
        state.isOvertime = true;
        events.push("whistle");
      } else {
        state.phase = "FINISHED";
        events.push("whistle");
        return;
      }
    }
  }

  // Spawn Arcade PowerUps when enabled
  if (state.powerUpsEnabled) {
    state.powerUpSpawnTimer -= 1;
    if (state.powerUpSpawnTimer <= 0 && state.powerUps.length < 2) {
      const kinds: PowerUpKind[] = ["fire_shot", "speed_boost", "freeze_foes"];
      const kind = kinds[(state.tick + state.scoreBlue + state.scoreRed) % kinds.length];
      const rx = 250 + ((state.tick * 73) % 500);
      const ry = 100 + ((state.tick * 137) % 400);
      state.powerUps.push({
        id: `pu_${state.tick}`,
        kind,
        x: rx,
        y: ry,
        ttl: 780,
      });
      state.powerUpSpawnTimer = 540;
    }
    state.powerUps = state.powerUps
      .map((pu) => ({ ...pu, ttl: pu.ttl - 1 }))
      .filter((pu) => pu.ttl > 0);
  }

  // 1. Update player movements, slides, passes & kick charging
  for (const player of state.players) {
    const inputKey = player.ownerClientId ?? player.id;
    const input = player.isGoalie
      ? computeGoalieInput(player, state.ball)
      : player.isBot
      ? computeOutfieldBotInput(player, state, botDifficulty)
      : inputs[inputKey] || EMPTY_INPUT;

    if (player.buffTimer > 0) {
      player.buffTimer -= 1;
      if (player.buffTimer === 0) player.buffKind = null;
    }
    if (player.slowTimer > 0) player.slowTimer -= 1;
    if (player.slideCooldown > 0) player.slideCooldown -= 1;
    if (player.kickCooldown > 0) player.kickCooldown -= 1;
    if (player.kickBuffer > 0) player.kickBuffer -= 1;
    if (player.dribbleCooldown > 0) player.dribbleCooldown -= 1;
    if (player.justKickedTimer > 0) player.justKickedTimer -= 1;

    // Slide tackle trigger
    const wantSlide = Boolean(input.slidePressed) && !player.prevSlidePressed;
    if (wantSlide && !player.isGoalie && player.slideCooldown === 0 && player.slideTimer === 0) {
      player.slideTimer = 14;
      player.slideCooldown = 55;
      player.vx += player.facingX * 6.4;
      player.vy += player.facingY * 6.4;
      events.push("slide");
    }
    player.prevSlidePressed = Boolean(input.slidePressed);

    let moveX = input.ax ?? (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let moveY = input.ay ?? (input.down ? 1 : 0) - (input.up ? 1 : 0);

    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    const isMoving = mag > 0.08;
    const hasSpeedBuff = player.buffKind === "speed_boost";
    const canSprint = (input.sprint || hasSpeedBuff) && (player.stamina > 2 || hasSpeedBuff) && isMoving;
    const baseA = canSprint ? SPRINT_ACCEL : BASE_ACCEL;
    const buffMult = hasSpeedBuff ? 1.32 : 1;
    const slowMult = player.slowTimer > 0 ? 0.56 : 1;
    const slideControlMult = player.slideTimer > 0 ? 0.25 : 1;
    const chargePenalty = player.kickCharge > 0.15 ? 0.84 : 1;

    if (canSprint && !hasSpeedBuff) {
      player.stamina = Math.max(0, player.stamina - 0.82);
    } else {
      player.stamina = Math.min(100, player.stamina + (isMoving ? 0.3 : 0.55));
    }

    if (player.slideTimer > 0) {
      player.slideTimer -= 1;
      player.vx *= 0.91;
      player.vy *= 0.91;
    } else {
      player.vx =
        (player.vx + moveX * baseA * buffMult * slowMult * chargePenalty * slideControlMult) *
        PLAYER_DAMPING;
      player.vy =
        (player.vy + moveY * baseA * buffMult * slowMult * chargePenalty * slideControlMult) *
        PLAYER_DAMPING;
    }

    player.x += player.vx;
    player.y += player.vy;

    if (isMoving && player.slideTimer === 0) {
      const fLen = Math.hypot(moveX, moveY) || 1;
      player.facingX = moveX / fLen;
      player.facingY = moveY / fLen;
    }

    player.x = clamp(player.x, 24, PITCH.width - 24);
    player.y = clamp(player.y, 20, PITCH.height - 20);

    // Power-up pickup
    if (state.powerUpsEnabled && !player.isGoalie && state.powerUps.length > 0) {
      for (let idx = state.powerUps.length - 1; idx >= 0; idx--) {
        const pu = state.powerUps[idx];
        if (Math.hypot(player.x - pu.x, player.y - pu.y) < PLAYER_RADIUS + 16) {
          if (pu.kind === "freeze_foes") {
            for (const opp of state.players) {
              if (opp.team !== player.team && !opp.isGoalie) {
                opp.slowTimer = 240;
              }
            }
          } else {
            player.buffKind = pu.kind;
            player.buffTimer = 480;
            if (pu.kind === "speed_boost") player.stamina = 100;
          }
          state.powerUps.splice(idx, 1);
          events.push("powerup");
        }
      }
    }

    // Goalposts collision for players
    for (const post of GOAL_POSTS) {
      const res = resolveCircleCollision(
        player.x,
        player.y,
        player.vx,
        player.vy,
        PLAYER_RADIUS,
        2,
        post.x,
        post.y,
        0,
        0,
        PITCH.postRadius,
        Infinity,
        0.3
      );
      if (res) {
        player.x = res.ax;
        player.y = res.ay;
        player.vx = res.avx;
        player.vy = res.avy;
      }
    }

    // Targeted Pass to teammate
    const wantPass = Boolean(input.passPressed) && !player.prevPassPressed;
    player.prevPassPressed = Boolean(input.passPressed);
    if (wantPass && player.kickCooldown === 0 && !player.isGoalie) {
      const dx = state.ball.x - player.x;
      const dy = state.ball.y - player.y;
      const dist = Math.hypot(dx, dy);
      const isCarrying = state.ball.carrierId === player.id;
      if (isCarrying || dist <= KICK_REACH + 6) {
        const mates = state.players.filter(
          (m) => m.team === player.team && !m.isGoalie && m.id !== player.id
        );
        let dirX = player.facingX;
        let dirY = player.facingY;
        if (mates.length > 0) {
          mates.sort((a, b) => {
            const da = Math.hypot(a.x - player.x, a.y - player.y);
            const db = Math.hypot(b.x - player.x, b.y - player.y);
            return da - db;
          });
          const targetMate = mates[0];
          const tx = targetMate.x + targetMate.vx * 8 - state.ball.x;
          const ty = targetMate.y + targetMate.vy * 8 - state.ball.y;
          const td = Math.hypot(tx, ty) || 1;
          dirX = tx / td;
          dirY = ty / td;
        }
        state.ball.carrierId = null;
        state.ball.vx = dirX * 9.2;
        state.ball.vy = dirY * 9.2;
        state.ball.lastTouchId = player.id;
        state.ball.lastTouchName = player.name;
        state.ball.lastTouchTeam = player.team;
        player.kickCooldown = 12;
        player.dribbleCooldown = 16;
        player.justKickedTimer = 8;
        events.push("pass");
      }
    }

    // Charge / Release Kick mechanic with 100ms release grace buffer
    if (input.kickHeld && player.kickCooldown === 0) {
      player.kickCharge = Math.min(1, player.kickCharge + 1 / 24);
    } else if (!input.kickHeld && player.prevKickHeld && player.kickCooldown === 0) {
      player.kickBuffer = 6;
    }

    if (player.kickBuffer > 0 && player.kickCooldown === 0) {
      const dx = state.ball.x - player.x;
      const dy = state.ball.y - player.y;
      const dist = Math.hypot(dx, dy);
      const isCarrying = state.ball.carrierId === player.id;

      if ((isCarrying || dist <= KICK_REACH) && (dist > 0.001 || isCarrying)) {
        const dirX = isCarrying ? player.facingX : dx / dist;
        const dirY = isCarrying ? player.facingY : dy / dist;
        const powerRatio = player.kickCharge;
        const fireBonus = player.buffKind === "fire_shot" ? 1.42 : 1;
        const kickStrength = (7.9 + powerRatio * 6.0) * fireBonus;

        if (state.ball.carrierId && state.ball.carrierId !== player.id) {
          const prevCarrier = state.players.find((p) => p.id === state.ball.carrierId);
          if (prevCarrier) prevCarrier.dribbleCooldown = 22;
        }

        state.ball.carrierId = null;
        state.ball.vx = dirX * kickStrength + player.vx * 0.45;
        state.ball.vy = dirY * kickStrength + player.vy * 0.45;
        state.ball.lastTouchId = player.id;
        state.ball.lastTouchName = player.name;
        state.ball.lastTouchTeam = player.team;

        if (powerRatio >= 0.45 || player.buffKind === "fire_shot") {
          state.ball.powerTimer = 34;
          events.push("power_kick");
        } else {
          events.push("kick");
        }

        if (player.isGoalie) {
          player.saves += 1;
          events.push("save");
        }

        player.kickCooldown = 14;
        player.dribbleCooldown = 18;
        player.kickCharge = 0;
        player.kickBuffer = 0;
        player.justKickedTimer = 10;
      }
    }

    if (!input.kickHeld && player.kickBuffer === 0) {
      player.kickCharge = 0;
    }
    player.prevKickHeld = input.kickHeld;
  }

  // 2. Player vs Player collisions
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const b = state.players[j];
      const res = resolveCircleCollision(
        a.x,
        a.y,
        a.vx,
        a.vy,
        PLAYER_RADIUS,
        2,
        b.x,
        b.y,
        b.vx,
        b.vy,
        PLAYER_RADIUS,
        2,
        0.55
      );
      if (res) {
        a.x = res.ax;
        a.y = res.ay;
        a.vx = res.avx;
        a.vy = res.avy;
        b.x = res.bx;
        b.y = res.by;
        b.vx = res.bvx;
        b.vy = res.bvy;
      }
    }
  }

  // 3. Ball integration, sticky possession & steals
  const ball = state.ball;
  let carrier = ball.carrierId
    ? state.players.find((p) => p.id === ball.carrierId) || null
    : null;

  if (carrier) {
    const attachDist = PLAYER_RADIUS + BALL_RADIUS + 1.5;
    const desiredX = carrier.x + carrier.facingX * attachDist;
    const desiredY = carrier.y + carrier.facingY * attachDist;

    ball.x += (desiredX - ball.x) * 0.48;
    ball.y += (desiredY - ball.y) * 0.48;
    ball.vx = carrier.vx;
    ball.vy = carrier.vy;
    ball.spinAngle += Math.hypot(carrier.vx, carrier.vy) * 0.1;
    ball.powerTimer = 0;
    ball.lastTouchId = carrier.id;
    ball.lastTouchName = carrier.name;
    ball.lastTouchTeam = carrier.team;

    for (const other of state.players) {
      if (other.id === carrier.id || other.dribbleCooldown > 0) continue;
      const dBall = Math.hypot(ball.x - other.x, ball.y - other.y);
      const slideBonus = other.slideTimer > 0 ? 11 : 0;
      const stealRange = PLAYER_RADIUS + BALL_RADIUS + (other.isGoalie ? 8 : 3) + slideBonus;
      if (dBall < stealRange && other.team !== carrier.team) {
        if (other.isGoalie) {
          const clearDir = other.team === "blue" ? 1 : -1;
          carrier.dribbleCooldown = 24;
          ball.carrierId = null;
          ball.vx = clearDir * 9.2;
          ball.vy = ((ball.y - other.y) / Math.max(1, dBall)) * 4.5;
          ball.lastTouchId = other.id;
          ball.lastTouchName = other.name;
          ball.lastTouchTeam = other.team;
          other.saves += 1;
          other.dribbleCooldown = 20;
          events.push("save");
          carrier = null;
          break;
        } else {
          carrier.dribbleCooldown = other.slideTimer > 0 ? 34 : 24;
          ball.carrierId = other.id;
          ball.lastTouchId = other.id;
          ball.lastTouchName = other.name;
          ball.lastTouchTeam = other.team;
          events.push("kick");
          carrier = other;
          break;
        }
      }
    }
  }

  if (!ball.carrierId) {
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    if (ballSpeed > BALL_MAX_SPEED) {
      ball.vx = (ball.vx / ballSpeed) * BALL_MAX_SPEED;
      ball.vy = (ball.vy / ballSpeed) * BALL_MAX_SPEED;
    }

    ball.x += ball.vx;
    ball.y += ball.vy;
    ball.vx *= BALL_DAMPING;
    ball.vy *= BALL_DAMPING;
    ball.spinAngle += Math.hypot(ball.vx, ball.vy) * 0.08;
    if (ball.powerTimer > 0) ball.powerTimer -= 1;

    const stickRange = PLAYER_RADIUS + BALL_RADIUS + 14;
    let bestPlayer: PitchPlayer | null = null;
    let bestDist = Infinity;

    for (const player of state.players) {
      if (player.isGoalie || player.dribbleCooldown > 0 || player.kickCooldown > 0) {
        continue;
      }
      const d = Math.hypot(ball.x - player.x, ball.y - player.y);
      if (d <= stickRange && d < bestDist) {
        bestDist = d;
        bestPlayer = player;
      }
    }

    if (bestPlayer) {
      ball.carrierId = bestPlayer.id;
      ball.lastTouchId = bestPlayer.id;
      ball.lastTouchName = bestPlayer.name;
      ball.lastTouchTeam = bestPlayer.team;
      ball.powerTimer = 0;
    } else {
      for (const player of state.players) {
        const res = resolveCircleCollision(
          player.x,
          player.y,
          player.vx,
          player.vy,
          PLAYER_RADIUS,
          2.4,
          ball.x,
          ball.y,
          ball.vx,
          ball.vy,
          BALL_RADIUS,
          1.0,
          0.72
        );
        if (res) {
          player.x = res.ax;
          player.y = res.ay;
          player.vx = res.avx;
          player.vy = res.avy;
          ball.x = res.bx;
          ball.y = res.by;
          ball.vx = res.bvx;
          ball.vy = res.bvy;

          const wasFastShot = Math.hypot(ball.vx, ball.vy) > 5.5;
          ball.lastTouchId = player.id;
          ball.lastTouchName = player.name;
          ball.lastTouchTeam = player.team;

          if (player.isGoalie && res.impactSpeed > 4.2) {
            player.saves += 1;
            events.push("save");
          } else if (wasFastShot && res.impactSpeed > 3.5) {
            events.push("kick");
          }
        }
      }
    }
  }

  // 5. Goalpost collisions for Ball
  for (const post of GOAL_POSTS) {
    const res = resolveCircleCollision(
      ball.x,
      ball.y,
      ball.vx,
      ball.vy,
      BALL_RADIUS,
      1,
      post.x,
      post.y,
      0,
      0,
      PITCH.postRadius,
      Infinity,
      0.86
    );
    if (res) {
      ball.x = res.ax;
      ball.y = res.ay;
      ball.vx = res.avx;
      ball.vy = res.avy;
      if (res.impactSpeed > 2.2) {
        events.push("post");
      }
    }
  }

  // 6. Pitch wall bounces & Goal detection
  if (ball.y - BALL_RADIUS < PITCH.top) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * 0.8;
  } else if (ball.y + BALL_RADIUS > PITCH.bottom) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * 0.8;
  }

  const inGoalMouthY =
    ball.y > PITCH.goalTop + BALL_RADIUS * 0.35 &&
    ball.y < PITCH.goalBottom - BALL_RADIUS * 0.35;

  if (!inGoalMouthY) {
    if (ball.x - BALL_RADIUS < PITCH.left) {
      ball.x = PITCH.left + BALL_RADIUS;
      ball.vx = Math.abs(ball.vx) * 0.8;
    } else if (ball.x + BALL_RADIUS > PITCH.right) {
      ball.x = PITCH.right - BALL_RADIUS;
      ball.vx = -Math.abs(ball.vx) * 0.8;
    }
    bounceCornerBevels(ball);
  } else {
    if (ball.x < PITCH.left - BALL_RADIUS * 0.45) {
      state.scoreRed += 1;
      awardGoal(state, "red");
      events.push("goal");
      return;
    }
    if (ball.x > PITCH.right + BALL_RADIUS * 0.45) {
      state.scoreBlue += 1;
      awardGoal(state, "blue");
      events.push("goal");
      return;
    }
  }
}

function awardGoal(state: GameState, scoringTeam: Team): void {
  state.phase = "GOAL_CELEBRATION";
  state.celebrationTimer = 3.2;
  state.lastGoalTeam = scoringTeam;
  state.ball.carrierId = null;

  if (state.ball.lastTouchTeam === scoringTeam && state.ball.lastTouchId) {
    const scorer = state.players.find((p) => p.id === state.ball.lastTouchId);
    if (scorer) {
      scorer.goals += 1;
      state.lastScorerName = scorer.name;
      return;
    }
  }
  state.lastScorerName =
    scoringTeam === "blue" ? "Équipe Bleue" : "Équipe Rouge";
}
