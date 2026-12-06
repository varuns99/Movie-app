import { useEffect, useRef, useState } from "react";

const MIN_FILL_MS = 1200;
const FADE_MS = 320;
const LOOP = "M120 122C94 62 34 57 30 105C24 153 78 169 120 122C168 69 224 80 226 140C228 203 161 210 120 122Z";

type Props = { ready: boolean; onDone: () => void };

export function SplashScreen({ ready, onDone }: Props) {
  const readyRef = useRef(ready);
  const fillRef = useRef<SVGPathElement>(null);
  const [fading, setFading] = useState(false);

  useEffect(() => { readyRef.current = ready; }, [ready]);

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const elapsed = now - started;
      const progress = Math.min(elapsed / MIN_FILL_MS, readyRef.current ? 1 : 0.9);
      fillRef.current?.style.setProperty("stroke-dashoffset", String(1 - progress));
      if (progress >= 1) {
        setFading(true);
        timer = window.setTimeout(onDone, FADE_MS);
      } else {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [onDone]);

  return (
    <div className={fading ? "splash fading" : "splash"} role="status" aria-label="Loading Wumi">
      <svg className="splash-logo" viewBox="0 0 256 256" fill="none" aria-hidden="true">
        <path d={LOOP} stroke="var(--accent)" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" opacity="0.2" />
        <path ref={fillRef} d={LOOP} stroke="var(--accent)" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
      </svg>
    </div>
  );
}
