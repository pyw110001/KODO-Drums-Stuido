import React, { useRef, useState } from 'react';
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

/**
 * Ported React Bits Counter:
 * Smooth GSAP-interpolated tabular numeric readout for BPM, Measure, Render Progress %, FPS.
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
  const proxyRef = useRef({ val: value });
  const [display, setDisplay] = useState(value);

  useGSAP(
    () => {
      gsap.to(proxyRef.current, {
        val: value,
        duration,
        ease: 'power2.out',
        overwrite: 'auto',
        onUpdate: () => {
          setDisplay(proxyRef.current.val);
        },
      });
    },
    { scope: scopeRef, dependencies: [value, duration] }
  );

  const formatted = (() => {
    const fixed = display.toFixed(decimals);
    if (padLength > 0 && decimals === 0) {
      return String(Math.round(display)).padStart(padLength, '0');
    }
    return fixed;
  })();

  return (
    <span ref={scopeRef} className={cn('font-mono-num inline-block', className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};
