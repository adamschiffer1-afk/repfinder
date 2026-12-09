'use client';
import { useEffect, useState } from 'react';
import { isChristmasSeason } from '@/lib/seasonal';

/** Small Santa hat drawn over the logo during the holidays (position comes from className). */
export default function SantaHat({ className }) {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(isChristmasSeason()); }, []);
  if (!on) return null;
  return (
    <svg className={className} viewBox="0 0 40 30" aria-hidden="true" focusable="false">
      {/* hat body, folding to the right */}
      <path d="M6 21 C9 10 17 3 27 4 C33 5 36 10 37 16 C33 12 29 11 26 13 C29 16 31 19 32 22 Z" fill="#e5242f" />
      <path d="M14 9 C18 6 23 5 27 6 C22 7 18 9 15 12 Z" fill="#ff5a5f" opacity=".55" />
      {/* fur trim */}
      <rect x="3" y="19" width="31" height="7" rx="3.5" fill="#f5f5f5" />
      <path d="M5 21.5 h27" stroke="#d9d9d9" strokeWidth="1" strokeLinecap="round" strokeDasharray="1 3" />
      {/* pompom */}
      <circle cx="36.5" cy="17" r="3.4" fill="#ffffff" />
    </svg>
  );
}
