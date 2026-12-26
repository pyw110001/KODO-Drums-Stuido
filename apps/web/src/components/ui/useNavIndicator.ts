import { useLayoutEffect, type RefObject } from 'react';
import gsap from 'gsap';

// A responsive navigation bar can be hidden on first paint or change size when
// the locale switches. Observe the rendered button, not just the selected ID.
export function useNavIndicator(
  indicator: RefObject<HTMLDivElement | null>,
  buttons: RefObject<Record<string, HTMLButtonElement | null>>,
  active: string,
  direction: 'horizontal' | 'vertical',
) {
  useLayoutEffect(() => {
    const marker = indicator.current;
    const button = buttons.current[active];
    if (!button || !marker) return;

    const observer = new ResizeObserver(() => {
      if (!button.offsetWidth) return;
      const horizontal = direction === 'horizontal';
      gsap.to(marker, {
        ...(horizontal
          ? { x: button.offsetLeft, width: button.offsetWidth }
          : { y: button.offsetTop + 8, height: button.offsetHeight - 16 }),
        opacity: 1,
        duration: horizontal ? 0.36 : 0.42,
        ease: 'power3.out',
        overwrite: true,
      });
    });
    observer.observe(button);
    if (button.parentElement) observer.observe(button.parentElement);
    return () => {
      observer.disconnect();
      gsap.killTweensOf(marker);
    };
  }, [active, buttons, direction, indicator]);
}
