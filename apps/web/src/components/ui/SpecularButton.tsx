import React from 'react';
import { cn } from '../../lib/cn';

interface SpecularButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'accent' | 'obsidian' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
}

/**
 * Dark minimalist CTA with metallic specular light sweep on hover.
 */
export const SpecularButton: React.FC<SpecularButtonProps> = ({
  variant = 'obsidian',
  size = 'md',
  icon,
  children,
  className,
  disabled,
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'h-8 px-3 text-xs gap-1.5'
      : size === 'lg'
        ? 'h-11 px-5 text-sm gap-2'
        : 'h-9 px-4 text-xs gap-2';

  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        'group relative inline-flex items-center justify-center overflow-hidden rounded-xl font-medium tracking-wide transition-all duration-200 select-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]',
        sizeClass,
        variant === 'accent' && 'text-[#060608] font-semibold',
        variant === 'obsidian' &&
          'border border-white/[0.11] bg-[#13131A] text-[#F4F4F6] hover:border-white/[0.22] hover:bg-[#191922]',
        variant === 'ghost' &&
          'border border-transparent bg-transparent text-[#B8B8C4] hover:bg-white/[0.05] hover:text-[#F4F4F6]',
        className
      )}
      style={
        variant === 'accent'
          ? {
              background:
                'linear-gradient(135deg, var(--accent) 0%, var(--accent-secondary) 100%)',
              boxShadow: '0 8px 26px -8px rgba(var(--accent-rgb), 0.72)',
            }
          : undefined
      }
      {...rest}
    >
      <span className="specular-sheen" />
      {icon && <span className="relative z-10 flex items-center">{icon}</span>}
      <span className="relative z-10">{children}</span>
    </button>
  );
};
