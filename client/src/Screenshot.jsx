import { useEffect, useRef } from 'react';

export default function Screenshot({ src, alt, issues, selected, onSelect, loading }) {
  const active = issues[selected];
  const scroller = useRef(null);

  // Bring the selected problem into view when the screenshot is taller than its frame.
  useEffect(() => {
    const el = scroller.current;
    if (!active || el.scrollHeight <= el.clientHeight) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = (active.box.y / 100) * el.scrollHeight - el.clientHeight / 4;
    el.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  }, [active?.box.y, src]);
  return (
    <div ref={scroller} className={loading ? 'shot is-loading' : 'shot'}>
      <div className="shot-frame">
        <img src={src} alt={alt} />
        {active && (
          <div
            className="region"
            aria-hidden="true"
            style={{
              left: `${active.box.x}%`,
              top: `${active.box.y}%`,
              width: `${active.box.w}%`,
              height: `${active.box.h}%`,
            }}
          />
        )}
        {issues.map((issue, i) => (
          <button
            key={i}
            type="button"
            className={`pin pin-${issue.severity}`}
            aria-label={`Problem ${i + 1}: ${issue.title}`}
            aria-pressed={i === selected}
            onClick={() => {
              onSelect(i);
              document.getElementById(`issue-${i}`)?.scrollIntoView({ block: 'nearest' });
            }}
            // Tags stand on the top edge of their box, alternating ends so neighbors don't collide.
            style={{ left: `${issue.box.x + issue.box.w * (i % 2 ? 0.12 : 0.88)}%`, top: `${issue.box.y}%` }}
          >
            <span>{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
