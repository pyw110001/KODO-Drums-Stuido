import React, { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { cn } from '../../lib/cn';

gsap.registerPlugin(useGSAP);

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface ElasticSliderProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  precision?: number;
  onChange: (value: number) => void;
  className?: string;
  compact?: boolean;
}

/**
 * Tactile dark slider with subtle GSAP elastic stretch & scale feedback + crisp mono numeric readout.
 */
export const ElasticSlider: React.FC<ElasticSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  precision,
  onChange,
  className,
  compact = false,
}) => {
  const scopeRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const { contextSafe } = useGSAP({ scope: scopeRef });

  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(0.0001, max - min)) * 100));

  const formatValue = (v: number) => {
    const decimals =
      precision !== undefined
        ? precision
        : step < 0.01
          ? 3
          : step < 0.1
            ? 2
            : step < 1
              ? 1
              : 0;
    return `${v.toFixed(decimals)}${unit}`;
  };

  const animatePress = contextSafe(() => {
    if (prefersReducedMotion()) return;
    if (thumbRef.current) {
      gsap.to(thumbRef.current, {
        scale: 1.32,
        duration: 0.22,
        ease: 'back.out(2.4)',
      });
    }
    if (trackRef.current) {
      gsap.to(trackRef.current, {
        scaleY: 1.45,
        duration: 0.22,
        ease: 'power2.out',
      });
    }
  });

  const animateRelease = contextSafe(() => {
    if (prefersReducedMotion()) return;
    if (thumbRef.current) {
      gsap.to(thumbRef.current, {
        scale: 1,
        duration: 0.45,
        ease: 'elastic.out(1.2, 0.45)',
      });
    }
    if (trackRef.current) {
      gsap.to(trackRef.current, {
        scaleY: 1,
        duration: 0.45,
        ease: 'elastic.out(1.2, 0.45)',
      });
    }
  });

  const animateBoundaryStretch = contextSafe((dir: -1 | 1) => {
    if (!trackRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      trackRef.current,
      { scaleX: 1.035, transformOrigin: dir > 0 ? 'left center' : 'right center' },
      { scaleX: 1, duration: 0.42, ease: 'elastic.out(1.1, 0.4)' }
    );
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (next <= min && value > min) animateBoundaryStretch(-1);
    if (next >= max && value < max) animateBoundaryStretch(1);
    onChange(next);
  };

  return (
    <div ref={scopeRef} className={cn('flex flex-col select-none', compact ? 'gap-1' : 'gap-1.5', className)}>
      {(label || unit !== undefined) && (
        <div className="flex items-center justify-between text-[11px]">
          {label ? <span className="text-[#9A9AA8] font-medium truncate">{label}</span> : <span />}
          <span
            className={cn(
              'shrink-0 whitespace-nowrap pl-1 font-mono-num text-[11px] transition-colors',
              dragging ? 'text-white' : 'text-[#D4D4DE]'
            )}
          >
            {formatValue(value)}
          </span>
        </div>
      )}

      <div className="relative flex h-5 items-center rounded focus-within:ring-1 focus-within:ring-white/50">
        {/* Visual Track */}
        <div
          ref={trackRef}
          className="relative h-[4px] w-full overflow-hidden rounded-full bg-white/[0.09] will-change-transform"
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, rgba(var(--accent-rgb), 0.72), var(--accent))',
              boxShadow: dragging ? '0 0 12px var(--accent)' : 'none',
            }}
          />
        </div>

        {/* Elastic Thumb */}
        <div
          ref={thumbRef}
          className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60 bg-[#0A0A0E] shadow-lg will-change-transform"
          style={{
            left: `${pct}%`,
            boxShadow: dragging
              ? '0 0 0 3px rgba(var(--accent-rgb), 0.25), 0 0 12px var(--accent)'
              : '0 0 8px rgba(0,0,0,0.8)',
          }}
        >
          <span
            className="absolute inset-[3px] rounded-full"
            style={{ background: dragging ? 'var(--accent)' : '#F4F4F6' }}
          />
        </div>

        {/* Native accessible range input overlay */}
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={handleChange}
          onPointerDown={() => {
            setDragging(true);
            animatePress();
          }}
          onPointerUp={() => {
            setDragging(false);
            animateRelease();
          }}
          onPointerCancel={() => {
            setDragging(false);
            animateRelease();
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
};
