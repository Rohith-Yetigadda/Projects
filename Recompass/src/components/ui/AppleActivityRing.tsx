import { Fragment, useId } from "react";
import type { RingData } from "@/lib/ringUtils";

interface AppleActivityRingProps {
  rings: RingData[];
  size?: number;
  strokeWidth?: number;
  ringGap?: number;
  className?: string;
  loading?: boolean;
  showCenterIcon?: boolean;
}

/**
 * Authentic Apple Activity Rings component (100% Capped).
 * Clean, solid, and reliable concentric progress rings:
 * - 0% to 100% cap (zero overfill clipping, zero shadow glitches).
 * - Smooth circular arcs with Apple-grade luminous linear gradients.
 * - Under-lap threshold to avoid 0% ghost dots.
 * - Solid 360-degree seamless closure when target is reached.
 */
export function AppleActivityRing({
  rings,
  size = 200,
  strokeWidth = 14,
  ringGap = 3.5,
  className = "",
  loading = false,
}: AppleActivityRingProps) {
  const compId = useId().replace(/:/g, "_");
  const viewBoxSize = 200;
  const center = viewBoxSize / 2;
  const outerPadding = 9;

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      style={/\bw-/.test(className) ? undefined : { width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
        className="w-full h-full overflow-visible"
        style={{ transform: "translateZ(0)" }}
      >
        <defs>
          {rings.map((ring, idx) => {
            const gradId = `ring-grad-${compId}-${idx}`;
            const glowId = `ring-glow-${compId}-${idx}`;
            return (
              <Fragment key={idx}>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={ring.gradientStart || "#FF2442"} />
                  <stop offset="100%" stopColor={ring.gradientEnd || ring.gradientStart || "#FF0055"} />
                </linearGradient>
                <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
                  <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor={ring.gradientStart || "#FF2442"} floodOpacity="0.4" />
                </filter>
              </Fragment>
            );
          })}
        </defs>

        {rings.map((ring, idx) => {
          const radius =
            center -
            outerPadding -
            strokeWidth / 2 -
            idx * (strokeWidth + ringGap);
          if (radius <= 0) return null;

          const circumference = 2 * Math.PI * radius;
          const ratio = ring.target > 0 ? ring.current / ring.target : 0;
          // Strictly capped at 1.0 (100%)
          const clampedRatio = Math.min(Math.max(0, ratio), 1.0);
          const isComplete = clampedRatio >= 0.999;
          const hasProgress = clampedRatio > 0.005;

          const gradUrl = `url(#ring-grad-${compId}-${idx})`;
          const glowUrl = `url(#ring-glow-${compId}-${idx})`;
          const ringColor = ring.gradientStart || "#FF2442";

          return (
            <g key={ring.id || idx}>
              {/* 1. Track Groove (Apple Fitness deep luminescent canal) */}
              <circle
                cx={center}
                cy={center}
                r={radius}
                stroke={ring.trackColor || ringColor}
                strokeWidth={strokeWidth}
                fill="none"
                opacity={0.16}
              />

              {/* 2. Concentric Ring (0% to 100% Capped with Neon Glow) */}
              {hasProgress && (
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  stroke={gradUrl}
                  strokeWidth={strokeWidth}
                  strokeLinecap={isComplete ? "butt" : "round"}
                  fill="none"
                  filter={glowUrl}
                  strokeDasharray={circumference}
                  strokeDashoffset={
                    loading
                      ? circumference
                      : isComplete
                      ? 0
                      : circumference * (1 - clampedRatio)
                  }
                  transform={`rotate(-90 ${center} ${center})`}
                  style={{
                    transition: "stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
