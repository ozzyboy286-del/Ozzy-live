import React, { useEffect, useRef } from "react";
import { BALL_RADIUS, DEFAULT_APPEARANCE, PITCH, PLAYER_RADIUS } from "./engine.ts";
import type { BallState, GameState, PitchPlayer, StadiumTheme } from "./types.ts";

interface PitchCanvasProps {
  gameState: GameState;
  localPlayerIds?: string[];
  hideSecretPenaltyAim?: boolean;
}

interface ReplayFrame {
  players: PitchPlayer[];
  ball: BallState;
}

const STADIUM_PALETTES: Record<
  StadiumTheme,
  {
    surround: string;
    apron: string;
    stripeA: string;
    stripeB: string;
    lines: string;
    nameColor: string;
  }
> = {
  classic: {
    surround: "#091017",
    apron: "#0B3F27",
    stripeA: "#0F5132",
    stripeB: "#135D3A",
    lines: "rgba(248, 250, 252, 0.85)",
    nameColor: "rgba(241, 245, 249, 0.9)",
  },
  street: {
    surround: "#0B0E14",
    apron: "#171C24",
    stripeA: "#1F2631",
    stripeB: "#252D3A",
    lines: "rgba(245, 158, 11, 0.72)",
    nameColor: "rgba(241, 245, 249, 0.9)",
  },
  snow: {
    surround: "#0B1520",
    apron: "#89ACC2",
    stripeA: "#9CBED4",
    stripeB: "#A8C8DD",
    lines: "rgba(15, 23, 42, 0.72)",
    nameColor: "#0F172A",
  },
};

export const PitchCanvas: React.FC<PitchCanvasProps> = ({
  gameState,
  localPlayerIds = [],
  hideSecretPenaltyAim = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<GameState>(gameState);
  const localIdsRef = useRef<string[]>(localPlayerIds);
  const hideAimRef = useRef<boolean>(hideSecretPenaltyAim);
  const trailRef = useRef<Array<{ x: number; y: number; alpha: number }>>([]);
  const replayBufferRef = useRef<ReplayFrame[]>([]);
  const lastRecordedTickRef = useRef<number>(-1);
  const replayCursorRef = useRef<number>(0);
  const wasCelebratingRef = useRef<boolean>(false);
  const snowFlakesRef = useRef(
    Array.from({ length: 44 }, (_, i) => ({
      x: (i * 97) % PITCH.width,
      y: (i * 53) % PITCH.height,
      r: 1.2 + (i % 3) * 0.7,
      vy: 0.55 + (i % 4) * 0.22,
      vx: -0.25 + (i % 3) * 0.25,
    }))
  );

  stateRef.current = gameState;
  localIdsRef.current = localPlayerIds;
  hideAimRef.current = hideSecretPenaltyAim;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const render = () => {
      const s = stateRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = PITCH.width * dpr;
      const targetH = PITCH.height * dpr;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Capture live frames for 2.5s goal instant replay
      if (s.phase === "PLAYING" && s.tick !== lastRecordedTickRef.current) {
        lastRecordedTickRef.current = s.tick;
        replayBufferRef.current.push({
          players: s.players.map((p) => ({ ...p })),
          ball: { ...s.ball },
        });
        if (replayBufferRef.current.length > 150) {
          replayBufferRef.current.shift();
        }
        wasCelebratingRef.current = false;
      }

      const isGoalReplayWindow =
        s.phase === "GOAL_CELEBRATION" &&
        s.celebrationTimer <= 2.3 &&
        replayBufferRef.current.length > 25;

      if (s.phase === "GOAL_CELEBRATION" && !wasCelebratingRef.current) {
        wasCelebratingRef.current = true;
        replayCursorRef.current = 0;
      }

      let renderPlayers = s.players;
      let renderBall = s.ball;

      if (isGoalReplayWindow) {
        const idx = Math.min(
          replayBufferRef.current.length - 1,
          Math.floor(replayCursorRef.current)
        );
        const frame = replayBufferRef.current[idx];
        renderPlayers = frame.players;
        renderBall = frame.ball;
        replayCursorRef.current += 0.65;
      } else if (s.phase === "COUNTDOWN" || s.phase === "PENALTIES") {
        replayBufferRef.current = [];
      }

      const appearance = s.appearance || DEFAULT_APPEARANCE;
      const palette = STADIUM_PALETTES[appearance.stadium] || STADIUM_PALETTES.classic;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Stadium dark surround
      ctx.fillStyle = palette.surround;
      ctx.fillRect(0, 0, PITCH.width, PITCH.height);

      // 2. Pitch stripes
      const pw = PITCH.right - PITCH.left;
      const ph = PITCH.bottom - PITCH.top;
      const stripeCount = 12;
      const stripeW = pw / stripeCount;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(PITCH.left - 18, PITCH.top - 16, pw + 36, ph + 32, 16);
      ctx.fillStyle = palette.apron;
      ctx.fill();
      ctx.clip();

      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? palette.stripeA : palette.stripeB;
        ctx.fillRect(PITCH.left + i * stripeW, PITCH.top - 16, stripeW + 1, ph + 32);
      }
      ctx.restore();

      // 3. Goal Nets
      const drawGoalNet = (side: "left" | "right") => {
        const isCelebratingThisSide =
          s.phase === "GOAL_CELEBRATION" &&
          ((side === "left" && s.lastGoalTeam === "red") ||
            (side === "right" && s.lastGoalTeam === "blue"));

        const gx = side === "left" ? PITCH.left - PITCH.goalDepth : PITCH.right;
        const gw = PITCH.goalDepth;
        const gy = PITCH.goalTop;
        const gh = PITCH.goalBottom - PITCH.goalTop;

        ctx.save();
        ctx.fillStyle = isCelebratingThisSide
          ? "rgba(245, 158, 11, 0.28)"
          : side === "left"
          ? "rgba(37, 99, 235, 0.14)"
          : "rgba(225, 29, 72, 0.14)";
        ctx.fillRect(gx, gy, gw, gh);

        ctx.strokeStyle =
          appearance.stadium === "snow"
            ? "rgba(15, 23, 42, 0.22)"
            : "rgba(241, 245, 249, 0.22)";
        ctx.lineWidth = 1;
        for (let x = gx + 8; x < gx + gw; x += 8) {
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.lineTo(x, gy + gh);
          ctx.stroke();
        }
        for (let y = gy + 10; y < gy + gh; y += 10) {
          ctx.beginPath();
          ctx.moveTo(gx, y);
          ctx.lineTo(gx + gw, y);
          ctx.stroke();
        }

        ctx.strokeStyle = "#E2E8F0";
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (side === "left") {
          ctx.moveTo(PITCH.left, gy);
          ctx.lineTo(gx, gy);
          ctx.lineTo(gx, gy + gh);
          ctx.lineTo(PITCH.left, gy + gh);
        } else {
          ctx.moveTo(PITCH.right, gy);
          ctx.lineTo(gx + gw, gy);
          ctx.lineTo(gx + gw, gy + gh);
          ctx.lineTo(PITCH.right, gy + gh);
        }
        ctx.stroke();
        ctx.restore();
      };

      drawGoalNet("left");
      drawGoalNet("right");

      // 4. Pitch Chalk Lines
      ctx.save();
      ctx.strokeStyle = palette.lines;
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.roundRect(PITCH.left, PITCH.top, pw, ph, PITCH.cornerRadius);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(PITCH.centerX, PITCH.top);
      ctx.lineTo(PITCH.centerX, PITCH.bottom);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(PITCH.centerX, PITCH.centerY, 72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(PITCH.centerX, PITCH.centerY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.lines;
      ctx.fill();

      ctx.strokeRect(PITCH.left, PITCH.centerY - 125, 130, 250);
      ctx.strokeRect(PITCH.left, PITCH.centerY - 68, 48, 136);
      ctx.beginPath();
      ctx.arc(PITCH.left + 96, PITCH.centerY, 52, -0.78, 0.78);
      ctx.stroke();

      ctx.strokeRect(PITCH.right - 130, PITCH.centerY - 125, 130, 250);
      ctx.strokeRect(PITCH.right - 48, PITCH.centerY - 68, 48, 136);
      ctx.beginPath();
      ctx.arc(PITCH.right - 96, PITCH.centerY, 52, Math.PI - 0.78, Math.PI + 0.78);
      ctx.stroke();

      // Penalty spots
      ctx.beginPath();
      ctx.arc(PITCH.left + 96, PITCH.centerY, 3.5, 0, Math.PI * 2);
      ctx.arc(PITCH.right - 96, PITCH.centerY, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4b. Arcade Power-Up Orbs
      if (!isGoalReplayWindow && s.powerUps && s.powerUps.length > 0) {
        for (const pu of s.powerUps) {
          const pulse = 1 + Math.sin(s.tick * 0.14) * 0.1;
          const color =
            pu.kind === "fire_shot"
              ? "#F59E0B"
              : pu.kind === "speed_boost"
              ? "#10B981"
              : "#38BDF8";
          const label =
            pu.kind === "fire_shot"
              ? "TIR+"
              : pu.kind === "speed_boost"
              ? "TURBO"
              : "GEL";

          ctx.save();
          ctx.beginPath();
          ctx.arc(pu.x, pu.y, 17 * pulse, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(11, 17, 24, 0.85)";
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = color;
          ctx.stroke();

          ctx.fillStyle = color;
          ctx.font = '800 10px "Barlow Condensed", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, pu.x, pu.y + 0.5);
          ctx.restore();
        }
      }

      // 5. Ball Power Trail
      if (renderBall.powerTimer > 0) {
        trailRef.current.push({ x: renderBall.x, y: renderBall.y, alpha: 0.75 });
      }
      trailRef.current = trailRef.current
        .map((pt) => ({ ...pt, alpha: pt.alpha - 0.06 }))
        .filter((pt) => pt.alpha > 0.04);

      for (const pt of trailRef.current) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, BALL_RADIUS * pt.alpha, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245, 158, 11, ${pt.alpha * 0.5})`;
        ctx.fill();
      }

      // 6. Players
      const localSet = new Set(localIdsRef.current);

      for (const p of renderPlayers) {
        const isLocal = localSet.has(p.id) || (p.ownerClientId ? localSet.has(p.ownerClientId) && !p.isBot : false);
        const baseColor = p.team === "blue" ? appearance.blueColor : appearance.redColor;
        const teamBorder = p.isGoalie ? "#FDE047" : "#F8FAFC";

        // Slide tackle dust streak
        if (p.slideTimer > 0) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.facingX * 28, p.y - p.facingY * 28);
          ctx.strokeStyle = "rgba(248, 250, 252, 0.38)";
          ctx.lineWidth = 10;
          ctx.lineCap = "round";
          ctx.stroke();
        }

        // Shadow
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + PLAYER_RADIUS - 2, PLAYER_RADIUS * 0.9, 6, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.fill();

        // Active Buff or Freeze Aura
        if (p.buffKind) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 8, 0, Math.PI * 2);
          ctx.strokeStyle =
            p.buffKind === "fire_shot"
              ? "rgba(245, 158, 11, 0.78)"
              : "rgba(16, 185, 129, 0.78)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else if (p.slowTimer > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 6, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.8)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Kick shockwave ring
        if (p.justKickedTimer > 0) {
          const progress = 1 - p.justKickedTimer / 10;
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 4 + progress * 16, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(248, 250, 252, ${0.65 * (1 - progress)})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Kick charge arc
        if (p.kickCharge > 0.05) {
          ctx.beginPath();
          ctx.arc(
            p.x,
            p.y,
            PLAYER_RADIUS + 6,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * p.kickCharge
          );
          ctx.strokeStyle = p.kickCharge > 0.55 ? "#F59E0B" : "#10B981";
          ctx.lineWidth = 3.5;
          ctx.stroke();
        }

        // Local player highlight ring
        if (isLocal) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER_RADIUS + 4, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(250, 204, 21, 0.9)";
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        // Facing directional nose indicator
        const noseX = p.x + p.facingX * (PLAYER_RADIUS + 3);
        const noseY = p.y + p.facingY * (PLAYER_RADIUS + 3);
        ctx.beginPath();
        ctx.arc(noseX, noseY, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = "#F8FAFC";
        ctx.fill();

        // Jersey circle
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = teamBorder;
        ctx.stroke();

        // Jersey number
        ctx.fillStyle = "#FFFFFF";
        ctx.font = '700 14px "Barlow Condensed", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.isGoalie ? "G" : String(p.number), p.x, p.y + 1);

        if (!p.isGoalie && p.stamina < 96) {
          const barW = 28;
          const barH = 3.5;
          const bx = p.x - barW / 2;
          const by = p.y + PLAYER_RADIUS + 7;
          ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
          ctx.fillRect(bx, by, barW, barH);
          ctx.fillStyle = p.stamina > 25 ? "#10B981" : "#F59E0B";
          ctx.fillRect(bx, by, barW * (p.stamina / 100), barH);
        }

        if (!p.isGoalie) {
          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = isLocal
            ? appearance.stadium === "snow"
              ? "#B45309"
              : "#FDE047"
            : palette.nameColor;
          const labelY = p.stamina < 96 ? p.y + PLAYER_RADIUS + 20 : p.y + PLAYER_RADIUS + 15;
          ctx.fillText(p.name, p.x, labelY);
        }
      }

      // 6b. Penalty Aim Reticle (visible only when appropriate)
      if (s.phase === "PENALTIES" && s.penalty && s.penalty.subPhase === "AIMING") {
        const pen = s.penalty;
        const shooter = s.players.find((p) => p.id === pen.shooterId);
        const shooterIsLocal =
          shooter &&
          !shooter.isBot &&
          (localSet.has(shooter.id) || (shooter.ownerClientId && localSet.has(shooter.ownerClientId)));

        if (shooterIsLocal && !hideAimRef.current) {
          ctx.save();
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(renderBall.x, renderBall.y);
          ctx.lineTo(PITCH.right, pen.aimY);
          ctx.strokeStyle = "rgba(250, 204, 21, 0.55)";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(PITCH.right - 2, pen.aimY, 8, 0, Math.PI * 2);
          ctx.strokeStyle = pen.shooterLocked ? "#10B981" : "#FACC15";
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
      }

      // 7. Soccer Ball
      const b = renderBall;
      if (b.carrierId) {
        const carrier = renderPlayers.find((p) => p.id === b.carrierId);
        if (carrier) {
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_RADIUS + 4, 0, Math.PI * 2);
          ctx.strokeStyle =
            carrier.team === "blue" ? appearance.blueColor : appearance.redColor;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.ellipse(b.x + 2, b.y + BALL_RADIUS - 1, BALL_RADIUS * 0.9, 4.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fill();

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spinAngle);

      ctx.beginPath();
      ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = "#F8FAFC";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = b.powerTimer > 0 ? "#F59E0B" : "#0F172A";
      ctx.stroke();

      ctx.fillStyle = "#1E293B";
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = Math.cos(ang) * 5;
        const py = Math.sin(ang) * 5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 10.5, Math.sin(ang) * 10.5, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 8. Solid Goalposts
      const posts = [
        { x: PITCH.left, y: PITCH.goalTop },
        { x: PITCH.left, y: PITCH.goalBottom },
        { x: PITCH.right, y: PITCH.goalTop },
        { x: PITCH.right, y: PITCH.goalBottom },
      ];
      for (const post of posts) {
        ctx.beginPath();
        ctx.arc(post.x, post.y, PITCH.postRadius, 0, Math.PI * 2);
        ctx.fillStyle = "#F8FAFC";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#334155";
        ctx.stroke();
      }

      // 8b. Gentle snow particles for polar theme
      if (appearance.stadium === "snow") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        for (const f of snowFlakesRef.current) {
          f.x = (f.x + f.vx + PITCH.width) % PITCH.width;
          f.y = (f.y + f.vy) % PITCH.height;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 9. Broadcast Banners (Countdown, Goal Celebration, Replay, Penalties)
      if (s.phase === "COUNTDOWN") {
        ctx.fillStyle = "rgba(11, 17, 24, 0.52)";
        ctx.fillRect(0, 0, PITCH.width, PITCH.height);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = '800 88px "Barlow Condensed", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(Math.max(1, s.countdownSec)), PITCH.centerX, PITCH.centerY - 12);

        ctx.fillStyle = "#10B981";
        ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
        ctx.fillText("COUP D'ENVOI", PITCH.centerX, PITCH.centerY + 46);
      } else if (isGoalReplayWindow) {
        // Subtle Replay vignette & badge
        ctx.save();
        ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, PITCH.width - 4, PITCH.height - 4);

        ctx.fillStyle = "rgba(11, 17, 24, 0.86)";
        ctx.beginPath();
        ctx.roundRect(18, 16, 138, 32, 6);
        ctx.fill();
        ctx.fillStyle = "#F59E0B";
        ctx.font = '800 15px "Barlow Condensed", sans-serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("RALENTI DU BUT", 30, 33);
        ctx.restore();
      } else if (s.phase === "GOAL_CELEBRATION") {
        const bannerColor =
          s.lastGoalTeam === "blue" ? appearance.blueColor : appearance.redColor;
        ctx.save();
        ctx.fillStyle = "rgba(11, 17, 24, 0.82)";
        ctx.beginPath();
        ctx.roundRect(PITCH.centerX - 185, PITCH.centerY - 58, 370, 116, 12);
        ctx.fill();
        ctx.strokeStyle = bannerColor;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#FFFFFF";
        ctx.font = '800 54px "Barlow Condensed", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("BUT !", PITCH.centerX, PITCH.centerY - 12);

        ctx.fillStyle = "#E2E8F0";
        ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          `${s.lastScorerName || "But"} · ${s.lastGoalTeam === "blue" ? "Équipe Bleue" : "Équipe Rouge"}`,
          PITCH.centerX,
          PITCH.centerY + 30
        );
        ctx.restore();
      } else if (s.phase === "PENALTIES" && s.penalty) {
        const pen = s.penalty;
        ctx.save();
        ctx.fillStyle = "rgba(11, 17, 24, 0.88)";
        ctx.beginPath();
        ctx.roundRect(PITCH.centerX - 230, 14, 460, 64, 10);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = "#F8FAFC";
        ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(
          `Tirs au But · Manche ${pen.round} · ${pen.shooterName} vs ${pen.keeperName}`,
          PITCH.centerX,
          34
        );

        // Penalty tally dots
        const drawSeries = (results: Array<"goal" | "miss">, startX: number, color: string) => {
          for (let i = 0; i < Math.max(5, results.length); i++) {
            const x = startX + i * 16;
            const res = results[i];
            ctx.beginPath();
            ctx.arc(x, 58, 5, 0, Math.PI * 2);
            if (res === "goal") {
              ctx.fillStyle = "#10B981";
              ctx.fill();
            } else if (res === "miss") {
              ctx.fillStyle = "#EF4444";
              ctx.fill();
            } else {
              ctx.strokeStyle = color;
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }
        };

        drawSeries(pen.blueResults, PITCH.centerX - 180, appearance.blueColor);
        drawSeries(pen.redResults, PITCH.centerX + 100, appearance.redColor);

        if (pen.subPhase === "ROUND_RESULT" && pen.outcome) {
          ctx.fillStyle = "rgba(11, 17, 24, 0.85)";
          ctx.beginPath();
          ctx.roundRect(PITCH.centerX - 135, PITCH.centerY - 34, 270, 68, 10);
          ctx.fill();
          ctx.fillStyle = pen.outcome === "goal" ? "#10B981" : "#F59E0B";
          ctx.font = '800 34px "Barlow Condensed", sans-serif';
          ctx.textBaseline = "middle";
          ctx.fillText(
            pen.outcome === "goal" ? "BUT !" : pen.outcome === "post" ? "POTEAU !" : "ARRÊT !",
            PITCH.centerX,
            PITCH.centerY
          );
        }
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-auto block rounded-xl border border-white/10 shadow-2xl bg-[#091017] select-none touch-none"
      style={{ aspectRatio: "1000 / 600" }}
    />
  );
};
