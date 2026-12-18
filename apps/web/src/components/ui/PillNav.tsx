import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { cn } from '../../lib/cn';

gsap.registerPlugin(useGSAP);

export interface PillNavOption<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

interface PillNavProps<T extends string = string> {
  options: PillNavOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function PillNav<T extends string = string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
}: PillNavProps<T>) {
  const scopeRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useGSAP(
    () => {
      const btn = btnRefs.current[value];
      const pill = pillRef.current;
      if (!btn || !pill) return;

      gsap.to(pill, {
        x: btn.offsetLeft,
        width: btn.offsetWidth,
        opacity: 1,
        duration: 0.36,
        ease: 'power3.out',
      });
    },
    { scope: scopeRef, dependencies: [value, options.length] }
  );

  return (
    <div
      ref={scopeRef}
      className={cn(
        'relative inline-flex items-center rounded-full border border-white/[0.08] bg-[#0B0B10]/90 p-1 backdrop-blur-md select-none',
        className
      )}
    >
      {/* Animated active capsule */}
      <div
        ref={pillRef}
        className="pointer-events-none absolute left-0 top-1 bottom-1 rounded-full opacity-0"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(var(--accent-rgb), 0.16) 100%)',
          border: '1px solid rgba(var(--accent-rgb), 0.42)',
          boxShadow: '0 0 18px rgba(var(--accent-rgb), 0.18)',
        }}
      />

      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[opt.id] = el;
            }}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn(
              'relative z-10 inline-flex items-center gap-1.5 rounded-full font-medium transition-colors duration-200 cursor-pointer whitespace-nowrap',
              size === 'sm' ? 'px-3 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs',
              active ? 'text-[#F4F4F6]' : 'text-[#8A8A96] hover:text-[#D8D8E0]'
            )}
          >
            {opt.icon && <span className="opacity-85">{opt.icon}</span>}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
