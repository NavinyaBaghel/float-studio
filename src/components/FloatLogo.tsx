import React, { useState } from 'react';
import { cn } from '../lib/utils';

interface FloatLogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Crisp inline SVG vector mark matching the accepted 3-face Float Cube logo
 * (satin silver top, slate-grey left, obsidian right, soft violet Y-seam).
 */
export function FloatLogoMark({ size = 18, className }: FloatLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn('shrink-0', className)}
      aria-label="Float Logo"
    >
      <defs>
        <linearGradient id="flTop" x1="16" y1="8" x2="48" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id="flLeft" x1="10" y1="22" x2="32" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id="flRight" x1="32" y1="32" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#090D14" />
        </linearGradient>
      </defs>
      <path d="M32 9L54 21L32 33L10 21L32 9Z" fill="url(#flTop)" />
      <path d="M10 21L32 33V55L10 43V21Z" fill="url(#flLeft)" />
      <path d="M32 33L54 21V43L32 55V33Z" fill="url(#flRight)" />
      <path
        d="M11 21.5L32 33M53 21.5L32 33M32 33V54"
        stroke="#8B5CF6"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11 21.5L32 33M53 21.5L32 33M32 33V54"
        stroke="#C4B5FD"
        strokeWidth="0.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface FloatCubeLogoProps {
  size?: number;
  interactive?: boolean;
  className?: string;
}

/**
 * Interactive 3D animated CSS perspective Float Cube matching the accepted
 * 3-face violet-seam cube aesthetic, with smooth continuous rotation and pointer tilt.
 */
export function FloatCubeLogo({ size = 56, interactive = true, className }: FloatCubeLogoProps) {
  const [tilt, setTilt] = useState<{ rx: number; ry: number } | null>(null);
  const half = size / 2;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: -28 - ny * 42,
      ry: 40 + nx * 56,
    });
  };

  const handleMouseLeave = () => {
    if (interactive) setTilt(null);
  };

  const faceStyle: React.CSSProperties = {
    position: 'absolute',
    width: size,
    height: size,
    borderRadius: Math.max(3, Math.round(size * 0.12)),
    backfaceVisibility: 'visible',
    border: '1px solid rgba(139, 92, 246, 0.48)',
    boxShadow: 'inset 0 0 10px rgba(139, 92, 246, 0.22)',
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={cn(
        'relative inline-flex items-center justify-center select-none',
        interactive && 'cursor-pointer',
        className
      )}
      style={{
        width: size * 1.45,
        height: size * 1.45,
        perspective: size * 7,
      }}
      aria-label="Float 3D Animated Logo"
    >
      {/* Subtle violet ambient backlight */}
      <div
        className="absolute rounded-full pointer-events-none blur-xl opacity-45"
        style={{
          width: size * 0.95,
          height: size * 0.95,
          background: 'radial-gradient(circle, rgba(139,92,246,0.55) 0%, rgba(139,92,246,0) 70%)',
        }}
      />

      <div
        className={tilt ? '' : 'float-cube-spin'}
        style={{
          position: 'relative',
          width: size,
          height: size,
          transformStyle: 'preserve-3d',
          transition: tilt ? 'transform 140ms ease-out' : 'transform 450ms ease-out',
          transform: tilt ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` : undefined,
        }}
      >
        {/* Top (satin silver-white) */}
        <div
          style={{
            ...faceStyle,
            transform: `rotateX(90deg) translateZ(${half}px)`,
            background: 'linear-gradient(135deg, #F8FAFC 0%, #CBD5E1 100%)',
            borderColor: 'rgba(167, 139, 250, 0.72)',
          }}
        />
        {/* Bottom */}
        <div
          style={{
            ...faceStyle,
            transform: `rotateX(-90deg) translateZ(${half}px)`,
            background: 'linear-gradient(135deg, #0F172A 0%, #05070B 100%)',
          }}
        />
        {/* Front (charcoal-obsidian) */}
        <div
          style={{
            ...faceStyle,
            transform: `translateZ(${half}px)`,
            background: 'linear-gradient(160deg, #1E293B 0%, #090D14 100%)',
          }}
        />
        {/* Back */}
        <div
          style={{
            ...faceStyle,
            transform: `rotateY(180deg) translateZ(${half}px)`,
            background: 'linear-gradient(160deg, #334155 0%, #0F172A 100%)',
          }}
        />
        {/* Left (cool slate grey) */}
        <div
          style={{
            ...faceStyle,
            transform: `rotateY(-90deg) translateZ(${half}px)`,
            background: 'linear-gradient(160deg, #94A3B8 0%, #475569 100%)',
            borderColor: 'rgba(167, 139, 250, 0.65)',
          }}
        />
        {/* Right */}
        <div
          style={{
            ...faceStyle,
            transform: `rotateY(90deg) translateZ(${half}px)`,
            background: 'linear-gradient(160deg, #475569 0%, #1E293B 100%)',
          }}
        />
      </div>
    </div>
  );
}
