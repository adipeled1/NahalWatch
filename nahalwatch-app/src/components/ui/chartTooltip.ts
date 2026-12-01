/**
 * Recharts tooltip styling shared by every chart, from the theme tokens (light + dark).
 * Recharts defaults to black text and a grey (#ccc) highlight behind the hovered bar, which
 * look wrong on the dark theme; spread TOOLTIP onto <Tooltip>, plus BAR_CURSOR or LINE_CURSOR.
 */
export const TOOLTIP = {
  contentStyle: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    fontSize: 12,
    direction: 'rtl' as const,
    color: 'var(--fg)',
  },
  labelStyle: { color: 'var(--fg)', fontWeight: 600 },
  itemStyle: { color: 'var(--fg)' },
};

/** Highlight behind the hovered bar. */
export const BAR_CURSOR = { fill: 'var(--surface-hover)', stroke: 'none' };
/** Vertical guide line on line charts. */
export const LINE_CURSOR = { stroke: 'var(--border-strong)' };
