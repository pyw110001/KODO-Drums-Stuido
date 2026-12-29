import React, { useRef } from 'react';
import { cn } from '../../lib/cn';

interface BorderGlowProps extends React.HTMLAttributes<HTMLDivElement> {
  glowColor?: string;
  active?: boolean;
  roundedClass?: string;
  children: React.ReactNode;
}

/**
 * Razor-thin obsidian luminous border wrapper with cursor-tracking rim glow.
 * Updates CSS custom properties directly on the DOM node so mouse movement
 * never triggers React re-renders.
 */
export const BorderGlow: React.FC<BorderGlowProps> = ({
  glowColor = 'var(--accent)',
  active = false,
  roundedClass = 'rounded-2xl',
  className,
  style,
  children,
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = wrapperRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el.style.setProperty('--bg-x', `${((e.clientX - rect.left) / rect.width) * 100}%`);
        el.style.setProperty('--bg-y', `${((e.clientY - rect.top) / rect.height) * 100}%`);
        el.style.setProperty('--bg-hover', '1');
      }
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    wrapperRef.current?.style.setProperty('--bg-hover', '0');
    onMouseLeave?.(e);
  };

  return (
    <div
      ref={wrapperRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={cn('relative p-[1px] transition-all duration-300', roundedClass, className)}
      style={{
        background: 'linear-gradient(145deg, rgba(255,255,255,0.11), rgba(255,255,255,0.04))',
        boxShadow: active ? `0 0 28px -10px ${glowColor}` : undefined,
        ...style,
      }}
      {...rest}
    >
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 transition-opacity duration-300',
          roundedClass
        )}
        style={{
          opacity: active ? 1 : ('var(--bg-hover, 0)' as unknown as number),
          background: `radial-gradient(280px circle at var(--bg-x, 50%) var(--bg-y, 50%), ${glowColor}, rgba(255,255,255,0.08) 55%, rgba(255,255,255,0.04) 100%)`,
        }}
      />
      <div className={cn('relative z-10 h-full w-full bg-[#0A0A0E]', roundedClass)}>{children}</div>
    </div>
  );
};
