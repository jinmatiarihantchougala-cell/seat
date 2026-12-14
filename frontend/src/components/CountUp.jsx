import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

export default function CountUp({ value = 0, duration = 600 }) {
  const [display, setDisplay] = useState(0);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const target = Number(value) || 0;
    if (prefersReduced || target === 0) {
      setDisplay(target);
      return;
    }

    let start = 0;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (target - start) * eased));
      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };

    const raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, prefersReduced]);

  return <span>{display}</span>;
}
