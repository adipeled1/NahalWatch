import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ForecastLine, ForecastStrip, TypicalLevelText } from './ForecastStrip';

afterEach(cleanup);

const forecast = {
  k: 100,
  n0: 2400,
  fromDate: '2026-11-23',
  points: [
    { date: '2026-11-25', value: 191 },
    { date: '2026-11-26', value: 140 },
    { date: '2026-11-27', value: 120 },
    { date: '2026-11-28', value: 110 },
  ],
};

describe('ForecastStrip', () => {
  it('never shows "תקין" under a red verdict, even when the model predicts a drop', () => {
    render(<ForecastStrip forecast={forecast} status="danger" />);
    expect(screen.queryByText('תקין')).toBeNull();
    expect(screen.getAllByText('אזהרה')).toHaveLength(4);
    expect(screen.getByText(/רק דגימה חדשה יכולה לבטל אזהרה/)).toBeTruthy();
  });

  it('one-line version: the 3-day range, never better than the measured status', () => {
    render(<ForecastLine forecast={forecast} status="danger" />);
    expect(screen.getByText('110–140')).toBeTruthy();
    expect(screen.getByText('אזהרה')).toBeTruthy();
    cleanup();
    render(<ForecastLine forecast={forecast} status="safe" />);
    expect(screen.getByText('תקין')).toBeTruthy();
  });

  it('shows the modelled color when the measured status is green', () => {
    render(<ForecastStrip forecast={forecast} status="safe" />);
    expect(screen.getAllByText('תקין')).toHaveLength(4);
    expect(screen.queryByText(/רק דגימה חדשה/)).toBeNull();
  });

  it('without a recent sample: the typical level, compared with the bathing limit', () => {
    render(<TypicalLevelText typical={{ value: 1200, basis: 'month' }} />);
    expect(screen.getByText(/מעל סף הרחצה/)).toBeTruthy();
    expect(screen.queryByText(/תחזית/)).toBeNull();
  });
});
