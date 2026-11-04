"use client";

import * as React from "react";

export interface MunshiAvatarProps {
  size?: number;
  state?: "idle" | "thinking" | "done";
  className?: string;
}

/**
 * Munshi: Indisoftpro's AI assistant mascot.
 * A warm, trustworthy Indian accountant persona featuring round spectacles,
 * a neat turban/pagri wrap, and a ledger quill pen accent.
 *
 * Fully reactive vector SVG with pure CSS keyframe animations:
 * - idle: gentle subtle breathing and periodic blink.
 * - thinking: rhythmic floating bounce and focused gaze.
 * - done: cheerful nod.
 */
export function MunshiAvatar({
  size = 24,
  state = "idle",
  className = "",
}: MunshiAvatarProps) {
  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-label={`Munshi assistant (${state})`}
      role="img"
    >
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`transition-transform duration-300 ${
          state === "thinking"
            ? "animate-[munshiFloat_1.6s_ease-in-out_infinite]"
            : state === "done"
              ? "animate-[munshiNod_400ms_ease-out_1]"
              : ""
        }`}
      >
        <defs>
          {/* Subtle gradient for Munshi's pagri / turban wrap */}
          <linearGradient id="munshiPagriGrad" x1="8" y1="6" x2="40" y2="22" gradientUnits="userSpaceOnUse">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#4338ca" />
          </linearGradient>

          {/* Face gradient: warm complexion */}
          <linearGradient id="munshiSkinGrad" x1="12" y1="18" x2="36" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fde047" stopOpacity="0.35" />
            <stop offset="1" stopColor="#ca8a04" stopOpacity="0.25" />
          </linearGradient>

          {/* Glasses metallic sheen */}
          <linearGradient id="munshiGlassesGrad" x1="12" y1="24" x2="36" y2="28" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0f172a" />
            <stop offset="1" stopColor="#334155" />
          </linearGradient>

          <style>{`
            @keyframes munshiFloat {
              0%, 100% { transform: translateY(0); }
              50% { transform: translateY(-2px); }
            }
            @keyframes munshiNod {
              0% { transform: scale(1); }
              50% { transform: scale(1.08) translateY(-1px); }
              100% { transform: scale(1); }
            }
            @keyframes munshiBlink {
              0%, 94%, 100% { transform: scaleY(1); }
              97% { transform: scaleY(0.1); }
            }
            .munshi-pupil {
              transform-origin: center;
              animation: munshiBlink 4.2s infinite ease-in-out;
            }
          `}</style>
        </defs>

        {/* Pagri / Head wrap (layered turban folds) */}
        <path
          d="M10 20C10 12.268 16.268 6 24 6C31.732 6 38 12.268 38 20C38 20.8 37.9 21.6 37.7 22.3C35.5 19.5 30.5 18 24 18C17.5 18 12.5 19.5 10.3 22.3C10.1 21.6 10 20.8 10 20Z"
          fill="url(#munshiPagriGrad)"
        />
        {/* Turban frontal fold highlight */}
        <path
          d="M14 17C18 14.5 30 14.5 34 17C31 19 17 19 14 17Z"
          fill="#818cf8"
          opacity="0.9"
        />

        {/* Traditional Accountant Feather / Quill Pen behind ear */}
        <g transform="rotate(25 36 12)">
          <path
            d="M36 6C36 6 37.5 11 36 16C34.5 21 34 23 34 23L33 22.5C33 22.5 33.5 19.5 34.5 15C35.5 10.5 36 6 36 6Z"
            fill="#f59e0b"
          />
          <line x1="34" y1="10" x2="36" y2="10" stroke="#b45309" strokeWidth="0.8" />
        </g>

        {/* Head / Face Base */}
        <circle cx="24" cy="27" r="14" fill="currentColor" className="text-card" />
        <circle cx="24" cy="27" r="14" fill="url(#munshiSkinGrad)" />
        <circle cx="24" cy="27" r="14" stroke="currentColor" strokeWidth="1.5" className="text-border" />

        {/* Round Spectacles (Left Eye) */}
        <circle
          cx="18.5"
          cy="26.5"
          r="4.8"
          stroke="url(#munshiGlassesGrad)"
          strokeWidth="1.6"
          fill="currentColor"
          className="text-card/80"
        />
        {/* Round Spectacles (Right Eye) */}
        <circle
          cx="29.5"
          cy="26.5"
          r="4.8"
          stroke="url(#munshiGlassesGrad)"
          strokeWidth="1.6"
          fill="currentColor"
          className="text-card/80"
        />
        {/* Spectacles Bridge */}
        <path
          d="M23.3 26.5C23.6 25.8 24.4 25.8 24.7 26.5"
          stroke="url(#munshiGlassesGrad)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Eyes (Pupils with animated blink) */}
        <g className="munshi-pupil">
          {/* Left Pupil */}
          <circle cx="18.5" cy="26.5" r="1.8" fill="#1e293b" />
          <circle cx="17.9" cy="25.9" r="0.6" fill="#ffffff" />

          {/* Right Pupil */}
          <circle cx="29.5" cy="26.5" r="1.8" fill="#1e293b" />
          <circle cx="28.9" cy="25.9" r="0.6" fill="#ffffff" />
        </g>

        {/* Friendly Moustache / Smile */}
        <path
          d="M21 34.2C22.2 34.8 23.2 35 24 35C24.8 35 25.8 34.8 27 34.2"
          stroke="#475569"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Subtle Rosy Cheeks */}
        <ellipse cx="14" cy="30" rx="1.8" ry="1" fill="#f43f5e" opacity="0.35" />
        <ellipse cx="34" cy="30" rx="1.8" ry="1" fill="#f43f5e" opacity="0.35" />
      </svg>
    </div>
  );
}
