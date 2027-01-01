// Bounds for filtering only. Never display an invented month or day.
export function periodBounds(period, through = null) {
  const [year, part, day] = period.split('-');
  if (day) return [period, period];
  if (!part) return [year + '-01-01', (through || year) + '-12-31'];
  const quarter = part.startsWith('Q');
  const end = quarter ? Number(part[1]) * 3 : Number(part);
  const start = quarter ? end - 2 : end;
  const month = String(start).padStart(2, '0');
  return [year + '-' + month + '-01', new Date(Date.UTC(+year, end, 0)).toISOString().slice(0, 10)];
}
