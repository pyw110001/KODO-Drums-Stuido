import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { cn } from '../../lib/cn';

gsap.registerPlugin(useGSAP);

interface RollingCounterProps {
  value: number;
  decimals?: number;
  padLength?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}

function formatCounterValue(val: number, decimals: number, padLength: number): string {
  if (padLength > 0 && decimals === 0) {
    return String(Math.round(val)).padStart(padLength, '0');
  }
  return val.toFixed(decimals);
}

/**
 * Ported React Bits Counter:
 * Smooth GSAP-interpolated tabular numeric readout for BPM, Measure, Render Progress %, FPS.
 * Writes directly to textContent inside onUpdate so animation causes zero React re-renders.
 */
export const RollingCounter: React.FC<RollingCounterProps> = ({
  value,
  decimals = 0,
  padLength = 0,
  prefix = '',
  suffix = '',
  duration = 0.45,
  className,
}) => {
  const scopeRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const proxyRef = useRef({ val: value });
  const initialTextRef = useRef(formatCounterValue(value, decimals, padLength));

  useGSAP(
    () => {
      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reducedMotion || duration <= 0 || Math.abs(proxyRef.current.val - value) < 1e-9) {
        gsap.killTweensOf(proxyRef.current);
        proxyRef.current.val = value;
        if (textRef.current) {
          textRef.current.textContent = formatCounterValue(value, decimals, padLength);
        }
        return;
      }

      gsap.to(proxyRef.current, {
        val: value,
        duration,
        ease: 'power2.out',
        overwrite: 'auto',
        onUpdate: () => {
          if (textRef.current) {
            textRef.current.textContent = formatCounterValue(
              proxyRef.current.val,
              decimals,
              padLength
            );
          }
        },
        onComplete: () => {
          if (textRef.current) {
            textRef.current.textContent = formatCounterValue(value, decimals, padLength);
          }
        },
      });
    },
    { scope: scopeRef, dependencies: [value, duration, decimals, padLength] }
  );

  return (
    <span ref={scopeRef} className={cn('font-mono-num inline-block', className)}>
      {prefix}
      <span ref={textRef}>{initialTextRef.current}</span>
      {suffix}
    </span>
  );
};
