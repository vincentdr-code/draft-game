const TIME_ZONE = 'America/New_York';
const ROLLOVER_HOUR = 6;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The market week containing `date`: the Monday (YYYY-MM-DD) whose 06:00 New York time starts it. */
export function weekKey(date: Date): string {
  const shifted = new Date(date.getTime() - ROLLOVER_HOUR * 3_600_000);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    })
      .formatToParts(shifted)
      .map((p) => [p.type, p.value]),
  );
  const daysSinceMonday = WEEKDAYS.indexOf(parts.weekday);
  const localMidnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  return new Date(localMidnight - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export function previousWeek(week: string): string {
  return new Date(Date.parse(`${week}T00:00:00Z`) - 7 * DAY_MS).toISOString().slice(0, 10);
}
