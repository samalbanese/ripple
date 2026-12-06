import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * Wraps a table that can be wider than a phone screen. When it overflows, it
 * says so in words and becomes a keyboard-scrollable region, so no column is
 * hidden without a cue.
 */
export default function WideTable({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const region = ref.current!;
    const update = () => setOverflows(region.scrollWidth > region.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(region);
    if (region.firstElementChild) observer.observe(region.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="wide-table">
      {overflows && (
        <p className="wide-table__hint" id={hintId}>
          Scroll sideways to see every column.
        </p>
      )}
      <div
        ref={ref}
        className="table-scroll"
        role="region"
        aria-label={label}
        aria-describedby={overflows ? hintId : undefined}
        tabIndex={overflows ? 0 : undefined}
      >
        {children}
      </div>
    </div>
  );
}
