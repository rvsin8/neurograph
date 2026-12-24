'use client';

import { useId, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

export function Button({ kind = 'plain', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'primary' | 'quiet' }) {
  return <button type="button" className={`button button-${kind} ${className}`} {...rest} />;
}

export function IconButton({ label, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function Icon({ name }: { name: 'play' | 'pause' | 'step' | 'restart' | 'close' | 'search' | 'back' }) {
  const paths: Record<typeof name, ReactNode> = {
    play: <path d="M6 3.6v12.8L16.2 10z" fill="currentColor" stroke="none" />,
    pause: <path d="M6.6 4v12M13.4 4v12" strokeWidth="2.6" />,
    step: (
      <>
        <path d="M4.5 4.6v10.8L12.6 10z" fill="currentColor" stroke="none" />
        <path d="M15.4 4.6v10.8" strokeWidth="1.8" />
      </>
    ),
    restart: <path d="M15.8 10a5.8 5.8 0 1 1-1.9-4.3M14.2 2.6v3.4h-3.4" />,
    close: <path d="M5 5l10 10M15 5L5 15" />,
    search: (
      <>
        <circle cx="8.6" cy="8.6" r="4.9" />
        <path d="M12.3 12.3L16.6 16.6" />
      </>
    ),
    back: <path d="M12.4 4.4L6.6 10l5.8 5.6" />,
  };
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  /** Report every movement instead of waiting for release */
  live?: boolean;
  disabled?: boolean;
  /** Value that means "unchanged", marked on the track */
  mark?: number;
}

export function Slider({ label, value, min, max, step, format, onChange, live = false, disabled, mark }: SliderProps) {
  const id = useId();
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  const at = (v: number): number => (v - min) / (max - min);
  // A signed value is drawn from its mark, which stands at zero.
  const from = min < 0 && mark !== undefined ? at(mark) : 0;
  const commit = (): void => {
    if (draft === null) return;
    onChange(draft);
    setDraft(null);
  };
  return (
    <div className="slider" data-disabled={disabled || undefined}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(shown)}</output>
      <div className="slider-track" style={{ '--from': Math.min(from, at(shown)), '--at': Math.max(from, at(shown)), ...(mark === undefined ? {} : { '--mark': at(mark) }) } as CSSProperties} data-marked={mark !== undefined || undefined} data-signed={from > 0 || undefined}>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          disabled={disabled}
          aria-valuetext={format(shown)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (live) onChange(v);
            else setDraft(v);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
      </div>
    </div>
  );
}

export function Toggle({ label, detail, checked, onChange }: { label: string; detail?: string; checked: boolean; onChange: () => void }) {
  const id = useId();
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" aria-labelledby={`${id}-name`} aria-describedby={detail ? `${id}-detail` : undefined} checked={checked} onChange={onChange} />
      <span className="toggle-mark" aria-hidden="true" />
      <span>
        <span id={`${id}-name`}>{label}</span>
        {detail && <small id={`${id}-detail`}>{detail}</small>}
      </span>
    </label>
  );
}

export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="segments" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Disclosure({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="disclosure" open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

export function PanelHeader({ title, onClose, children }: { title: string; onClose: () => void; children?: ReactNode }) {
  return (
    <header className="panel-header">
      <h2>{title}</h2>
      {children}
      <IconButton label={`Close ${title}`} onClick={onClose}>
        <Icon name="close" />
      </IconButton>
    </header>
  );
}
