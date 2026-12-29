import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { cn } from '../../lib/cn';

gsap.registerPlugin(useGSAP);

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface GlassDockProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Ported React Bits Glass Surface + Dock:
 * Frosted obsidian floating bar for transport, section quick-jump, and render triggers.
 */
export const GlassDock: React.FC<GlassDockProps> = ({ children, className }) => {
  const dockRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!dockRef.current || prefersReducedMotion()) return;
      gsap.fromTo(
        dockRef.current,
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.48, ease: 'power3.out' }
      );
    },
    { scope: dockRef }
  );

  return (
    <div
      ref={dockRef}
      className={cn(
        'relative flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/[0.11] bg-[#0B0B10]/82 px-2.5 py-1.5 backdrop-blur-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.08)]',
        className
      )}
    >
      {/* Subtle bottom hairline reflection */}
      <div
        className="pointer-events-none absolute inset-x-8 -top-[1px] h-[1px] opacity-70"
        style={{
          background:
            'linear-gradient(90deg, transparent, rgba(var(--accent-rgb), 0.7), transparent)',
        }}
      />
      {children}
    </div>
  );
};

interface GlassDockItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  accent?: boolean;
}

export const GlassDockItem: React.FC<GlassDockItemProps> = ({
  active = false,
  accent = false,
  className,
  children,
  ...rest
}) => {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-all duration-200 cursor-pointer whitespace-nowrap active:scale-95',
        accent
          ? 'text-[#060608] font-semibold hover:brightness-110'
          : active
            ? 'bg-white/[0.12] text-white border border-white/[0.16]'
            : 'text-[#A0A0AE] hover:bg-white/[0.06] hover:text-white border border-transparent',
        className
      )}
      style={
        accent
          ? {
              background:
                'linear-gradient(135deg, var(--accent) 0%, var(--accent-secondary) 100%)',
              boxShadow: '0 4px 18px -4px rgba(var(--accent-rgb), 0.65)',
            }
          : undefined
      }
      {...rest}
    >
      {children}
    </button>
  );
};
