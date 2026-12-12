'use client';
import { useEffect, useState } from 'react';
import { setCueListener } from '../lib/sfx';
import { useSettings } from '../lib/settings';

const LIFE_MS = 1800;
const MAX = 4;

export default function CueCaptions() {
  const { captions } = useSettings();
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!captions) {
      setCueListener(null);
      setItems([]);
      return undefined;
    }
    setCueListener((c) => {
      const now = Date.now();
      setItems((prev) => {
        const live = prev.filter((i) => i.until > now);
        const same = live.find((i) => i.text === c.text && i.side === c.side);
        if (same) return live.map((i) => (i === same ? { ...i, until: now + LIFE_MS } : i));
        return [...live, { ...c, id: `${now}${Math.random()}`, until: now + LIFE_MS }].slice(-MAX);
      });
    });
    const sweep = setInterval(() => setItems((prev) => (prev.some((i) => i.until <= Date.now()) ? prev.filter((i) => i.until > Date.now()) : prev)), 300);
    return () => {
      setCueListener(null);
      clearInterval(sweep);
    };
  }, [captions]);
  if (!captions || !items.length) return null;
  return (
    <div role="status" aria-live="polite" style={{ position: 'fixed', left: '50%', bottom: 124, transform: 'translateX(-50%)', zIndex: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, pointerEvents: 'none', maxWidth: 'calc(100vw - 24px)' }}>
      {items.map((i) => (
        <div key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(8, 12, 15, 0.82)', color: '#f4f1e8', border: '1px solid #4b606e', borderRadius: 2, padding: '4px 10px', fontSize: 14, fontStyle: 'italic' }}>
          <span style={{ width: 14, textAlign: 'center', color: '#f0b429' }}>{i.side < 0 ? '◄' : ''}</span>
          <span>{i.text}</span>
          <span style={{ width: 14, textAlign: 'center', color: '#f0b429' }}>{i.side > 0 ? '►' : ''}</span>
        </div>
      ))}
    </div>
  );
}
