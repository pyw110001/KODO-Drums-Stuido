import React, { useRef, useState } from 'react';
import { cn } from '../../lib/cn';

interface BorderGlowProps extends React.HTMLAttributes<HTMLDivElement> {
  glowColor?: string;
  active?: boolean;
  roundedClass?: string;
  children: React.ReactNode;
}

/**
 * Razor-thin obsidian luminous border wrapper with cursor-tracking rim glow.
 */
export const BorderGlow: React.FC<BorderGlowProps> = ({
  glowColor = 'var(--accent)',
  active = false,
  roundedClass = 'rounded-2xl',
  className,
  children,
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ x: 50, y: 50, hovering: false });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (rect) {
      setCoords({
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
        hovering: true,
      });
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    setCoords((prev) => ({ ...prev, hovering: false }));
    onMouseLeave?.(e);
  };

  return (
    <div
      ref={wrapperRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={cn('relative p-[1px] transition-all duration-300', roundedClass, className)}
      style={{
        background:
          coords.hovering || active
            ? `radial-gradient(280px circle at ${coords.x}% ${coords.y}%, ${glowColor}, rgba(255,255,255,0.08) 55%, rgba(255,255,255,0.04) 100%)`
            : 'linear-gradient(145deg, rgba(255,255,255,0.11), rgba(255,255,255,0.04))',
        boxShadow: active ? `0 0 28px -10px ${glowColor}` : undefined,
      }}
      {...rest}
    >
      <div className={cn('h-full w-full bg-[#0A0A0E]', roundedClass)}>{children}</div>
    </div>
  );
};
