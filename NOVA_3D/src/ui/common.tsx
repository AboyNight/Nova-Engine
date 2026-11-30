import React from 'react';

export function useForce(): () => void {
  const [, setTick] = React.useReducer((x: number) => x + 1, 0);
  return setTick as unknown as () => void;
}

interface BtnProps {
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export function Btn({ children, onClick, active, primary, danger, disabled, title, className }: BtnProps): React.ReactElement {
  const cls = [
    'n-btn',
    active ? 'n-btn-active' : '',
    primary ? 'n-btn-primary' : '',
    danger ? 'n-btn-danger' : '',
    className || ''
  ].join(' ');
  return (
    <button className={cls} onClick={onClick} disabled={disabled} title={title || undefined}>
      {children}
    </button>
  );
}

export function Slider({ label, value, min, max, step, onChange, format }: {
  label: string; value: number; min: number; max: number; step?: number;
  onChange: (v: number) => void; format?: (v: number) => string;
}): React.ReactElement {
  return (
    <label className="n-slider">
      <span className="n-slider-label">
        {label}
        <em>{format ? format(value) : value.toFixed(2)}</em>
      </span>
      <input
        type="range" min={min} max={max} step={step || 0.01} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

export function Section({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }): React.ReactElement {
  return (
    <div className="n-section">
      <div className="n-section-title" title={hint}>{title}</div>
      {children}
    </div>
  );
}

export function Toggle({ label, value, onChange, hint }: {
  label: string; value: boolean; onChange: (v: boolean) => void; hint?: string;
}): React.ReactElement {
  return (
    <button className={`n-toggle ${value ? 'n-toggle-on' : ''}`} onClick={() => onChange(!value)} title={hint}>
      <span className={`n-toggle-dot ${value ? 'on' : ''}`} />
      {label}
    </button>
  );
}

export function NumberInput({ label, value, onChange, step }: {
  label: string; value: number; onChange: (v: number) => void; step?: number;
}): React.ReactElement {
  return (
    <label className="n-num">
      <span>{label}</span>
      <input
        type="number" step={step || 0.1} value={Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      />
    </label>
  );
}
