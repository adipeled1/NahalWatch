import { AlertTriangle, CheckCircle2, CircleHelp, OctagonAlert } from 'lucide-react';
import type { Finding, Status } from '@/lib/quality';
import { STATUS_LABEL } from '@/lib/quality';

const TONE: Record<Status, { text: string; bg: string; border: string; Icon: typeof CheckCircle2 }> = {
  safe: { text: 'text-safe', bg: 'bg-safe-soft', border: 'border-safe/30', Icon: CheckCircle2 },
  caution: { text: 'text-caution', bg: 'bg-caution-soft', border: 'border-caution/30', Icon: AlertTriangle },
  danger: { text: 'text-danger', bg: 'bg-danger-soft', border: 'border-danger/30', Icon: OctagonAlert },
  unknown: { text: 'text-unknown', bg: 'bg-unknown-soft', border: 'border-unknown/30', Icon: CircleHelp },
};
export const statusTone = (s: Status) => TONE[s];

/** Pill with icon + text — status is never conveyed by color alone (WCAG 1.4.1). */
export function StatusBadge({ status, size = 'sm', label }: { status: Status; size?: 'sm' | 'md'; label?: string }) {
  const t = TONE[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${t.text} ${t.bg} ${t.border} ${
        size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <t.Icon className={size === 'md' ? 'size-4' : 'size-3.5'} aria-hidden />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}

export function StatusDot({ status }: { status: Status }) {
  const t = TONE[status];
  return <t.Icon className={`size-5 shrink-0 ${t.text}`} aria-label={STATUS_LABEL[status]} />;
}

/**
 * The red/yellow "why" list: one line per exceeded parameter.
 * - full (station page): tinted rows with the English name and the official source, e.g.
 *   "קוליפורמים צואתיים (Fecal coliforms): 2,400 cfu/100ml — מעל הסף של 400 (משרד הבריאות)".
 * - plain (map card, lists): plain text with a colored icon, Hebrew name and the limit only, e.g.
 *   "קוליפורמים צואתיים 2,400 cfu/100ml · סף 400". Every parameter is still listed.
 */
export function FindingList({ findings, variant = 'full' }: { findings: Finding[]; variant?: 'full' | 'plain' }) {
  if (!findings.length) return null;
  if (variant === 'plain') {
    return (
      <ul className="flex flex-col gap-1">
        {findings.map((f) => {
          const danger = f.severity === 'danger';
          const Icon = danger ? OctagonAlert : AlertTriangle;
          return (
            <li key={f.key} className="flex items-start gap-2 text-sm">
              <Icon className={`mt-0.5 size-4 shrink-0 ${danger ? 'text-danger' : 'text-caution'}`} aria-label={danger ? 'מעל הערך המרבי' : 'מעל היעד'} />
              <span>
                {f.name} <bdi dir="ltr" className="num font-bold whitespace-nowrap">{f.valueText}</bdi>
                <span className="text-muted"> · {f.limitText}</span>
              </span>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {findings.map((f) => {
        const danger = f.severity === 'danger';
        const Icon = danger ? OctagonAlert : AlertTriangle;
        return (
          <li
            key={f.key}
            className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium ${
              danger ? 'bg-danger-soft text-danger' : 'bg-caution-soft text-caution'
            }`}
          >
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {f.label}: <bdi dir="ltr" className="num font-bold whitespace-nowrap">{f.valueText}</bdi> — {f.verdict}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
