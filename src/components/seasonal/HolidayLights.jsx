'use client';
import { useEffect, useRef, useState } from 'react';
import { isChristmasSeason } from '@/lib/seasonal';
import styles from '@/styles/HolidayLights.module.css';

const COLORS = ['#ff5a5a', '#ffd54a', '#4ade80', '#60a5fa', '#f472b6'];

/**
 * A thin string of small coloured bulbs hanging under the navbar (holiday season only).
 * The wire sags between bulbs; bulbs twinkle slowly (no animation with reduced motion).
 */
export default function HolidayLights({ hidden = false }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => { setOn(isChristmasSeason()); }, []);

  useEffect(() => {
    if (!on || !ref.current) return;
    const el = ref.current;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);

  if (!on) return null;

  const gap = width < 640 ? 34 : 44;
  const count = width ? Math.max(4, Math.floor((width - gap) / gap) + 1) : 0;
  const step = count > 1 ? (width - gap) / (count - 1) : 0;
  const xs = Array.from({ length: count }, (_, i) => gap / 2 + i * step);
  const top = 2;   // where the wire is attached
  const sag = 6;   // how far it hangs between bulbs
  const wire = xs.length
    ? `M0 ${top} ` + [...xs, width].map((x, i) => {
        const prev = i === 0 ? 0 : xs[i - 1];
        return `Q ${(prev + x) / 2} ${top + sag * 2} ${x} ${top}`;
      }).join(' ')
    : '';

  return (
    <div ref={ref} className={`${styles.lights} ${hidden ? styles.hidden : ''}`} aria-hidden="true">
      {width > 0 && (
        <>
          <svg className={styles.wire} width={width} height="18" viewBox={`0 0 ${width} 18`} preserveAspectRatio="none">
            <path d={wire} fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="1" />
          </svg>
          {xs.map((x, i) => (
            <span
              key={i}
              className={styles.bulb}
              style={{
                left: x,
                '--c': COLORS[i % COLORS.length],
                animationDelay: `${(i * 0.37) % 2.4}s`,
                animationDuration: `${2.2 + (i % 3) * 0.6}s`,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
