import { useEffect, useState } from 'react';

/** Smaller differences come from address bars and pinch zoom, not from a keyboard. */
const SMALLEST_KEYBOARD = 120;

/**
 * How much of the page the on-screen keyboard covers. Zero where the browser shrinks the page
 * instead, as Android does with the viewport setting in index.html. iPhones cover it.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      setHeight(covered >= SMALLEST_KEYBOARD && viewport.scale === 1 ? Math.round(covered) : 0);
    };
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);

  return height;
}
