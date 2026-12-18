import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { cn } from '../../lib/cn';

gsap.registerPlugin(useGSAP);

export interface LineSidebarItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | string;
}

interface LineSidebarProps {
  items: LineSidebarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  footerItems?: LineSidebarItem[];
  onFooterSelect?: (id: string) => void;
  brandSlot?: React.ReactNode;
  className?: string;
}

export const LineSidebar: React.FC<LineSidebarProps> = ({
  items,
  activeId,
  onSelect,
  footerItems = [],
  onFooterSelect,
  brandSlot,
  className,
}) => {
  const containerRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useGSAP(
    () => {
      const target = itemRefs.current[activeId];
      const indicator = indicatorRef.current;
      if (!target || !indicator) return;

      gsap.to(indicator, {
        y: target.offsetTop + 8,
        height: target.offsetHeight - 16,
        opacity: 1,
        duration: 0.42,
        ease: 'power3.out',
      });
    },
    { scope: containerRef, dependencies: [activeId, items.length] }
  );

  return (
    <aside
      ref={containerRef}
      className={cn(
        'relative flex h-full w-[68px] shrink-0 flex-col items-center justify-between border-r border-white/[0.08] bg-[#08080C]/95 py-4 select-none z-30',
        className
      )}
    >
      {/* Brand mark */}
      <div className="flex flex-col items-center gap-5 w-full">
        {brandSlot}

        {/* Primary nav rail */}
        <nav className="relative flex flex-col items-center gap-1.5 w-full px-2">
          {/* Glowing hairline active indicator */}
          <div
            ref={indicatorRef}
            className="pointer-events-none absolute left-0 top-0 w-[2px] rounded-r-full opacity-0"
            style={{
              background: 'var(--accent)',
              boxShadow: '0 0 14px var(--accent), 0 0 4px #fff',
            }}
          />

          {items.map((item) => {
            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[item.id] = el;
                }}
                type="button"
                onClick={() => onSelect(item.id)}
                title={item.label}
                className={cn(
                  'group relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors duration-200 cursor-pointer',
                  active
                    ? 'bg-white/[0.07] text-[#F4F4F6]'
                    : 'text-[#8A8A96] hover:bg-white/[0.04] hover:text-[#F4F4F6]'
                )}
              >
                <span className="relative z-10 transition-transform duration-200 group-hover:scale-105">
                  {item.icon}
                </span>

                {item.badge !== undefined && item.badge !== 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-mono-num font-semibold text-black"
                    style={{ background: 'var(--accent)' }}
                  >
                    {item.badge}
                  </span>
                )}

                {/* Minimal tooltip */}
                <span className="pointer-events-none absolute left-[58px] whitespace-nowrap rounded-md border border-white/[0.1] bg-[#101016]/95 px-2.5 py-1 text-[11px] font-medium tracking-wide text-[#F4F4F6] opacity-0 shadow-2xl backdrop-blur-md transition-all duration-150 translate-x-[-4px] group-hover:translate-x-0 group-hover:opacity-100 z-50">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer utility rail */}
      {footerItems.length > 0 && (
        <div className="flex flex-col items-center gap-2 w-full px-2 pt-3 border-t border-white/[0.06]">
          {footerItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onFooterSelect?.(item.id)}
              title={item.label}
              className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-[#8A8A96] transition-colors duration-200 hover:bg-white/[0.05] hover:text-[#F4F4F6] cursor-pointer"
            >
              {item.icon}
              {item.badge !== undefined && item.badge !== 0 && (
                <span
                  className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-mono-num font-bold text-black animate-kodo-pulse"
                  style={{ background: 'var(--accent)' }}
                >
                  {item.badge}
                </span>
              )}
              <span className="pointer-events-none absolute left-[58px] whitespace-nowrap rounded-md border border-white/[0.1] bg-[#101016]/95 px-2.5 py-1 text-[11px] font-medium text-[#F4F4F6] opacity-0 shadow-2xl backdrop-blur-md transition-all duration-150 translate-x-[-4px] group-hover:translate-x-0 group-hover:opacity-100 z-50">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
};
