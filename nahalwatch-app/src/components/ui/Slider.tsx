import { fmt } from '@/lib/quality';

export function Slider({ label, value, min, max, step, onChange, display }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-xs">
        <span className="font-semibold text-muted">{label}</span>
        <span className="num font-bold">{display ?? fmt(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-[var(--accent)]" dir="ltr" />
    </label>
  );
}
