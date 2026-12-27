import { useLayoutEffect, useRef } from 'react';

/** Follow the current cue without moving the entire editor or stealing keyboard focus. */
export function useActiveStrip(activeKey: string | number | undefined) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = strip.current;
    const button = list?.querySelector<HTMLElement>('[aria-current="step"],[aria-pressed="true"]');
    if (!list || !button) return;
    const follow = () => {
      const bounds = list.getBoundingClientRect();
      const target = button.getBoundingClientRect();
      if (target.left < bounds.left || target.right > bounds.right) {
        list.scrollLeft += target.left - bounds.left - (bounds.width - target.width) / 2;
      }
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeKey]);
  return strip;
}
