// What Home shows, and in which order.
export type HomePart = 'graph' | 'forecast' | 'trip' | 'due' | 'limits' | 'recent' | 'accounts' | 'goals' | 'friends';
export interface HomeRow { id: HomePart; on: boolean }
export const HOME_PARTS: { id: HomePart; label: string; on: boolean }[] = [
  { id: 'graph', label: 'Spending graph', on: true },
  { id: 'forecast', label: 'Month forecast', on: true },
  { id: 'trip', label: 'Current trip', on: true },
  { id: 'due', label: 'Bills due', on: true },
  { id: 'limits', label: 'Category limits', on: true },
  { id: 'recent', label: 'Recent expenses', on: true },
  { id: 'accounts', label: 'Balances', on: false },
  { id: 'friends', label: 'Friends', on: false },
  { id: 'goals', label: 'Goals', on: false },
];
export const defaultHome = (): HomeRow[] => HOME_PARTS.map(({ id, on }) => ({ id, on }));
/** Keeps the person's order and choices. Drops what this version doesn't know, and adds what a later version brought, right after what it normally follows. */
export function cleanHome(v: unknown): HomeRow[] {
  const rows: HomeRow[] = [];
  if (Array.isArray(v)) for (const x of v as Partial<HomeRow>[]) {
    const known = HOME_PARTS.find((p) => p.id === x?.id);
    if (known && !rows.some((r) => r.id === known.id)) rows.push({ id: known.id, on: x.on === true });
  }
  HOME_PARTS.forEach((p, i) => { if (!rows.some((r) => r.id === p.id)) rows.splice(rows.length && i ? rows.findIndex((r) => r.id === HOME_PARTS[i - 1]!.id) + 1 : rows.length, 0, { id: p.id, on: p.on }); });
  return rows;
}
export function moveRow<T>(rows: T[], from: number, to: number): T[] {
  const next = [...rows]; const [row] = next.splice(from, 1);
  if (row !== undefined) next.splice(to, 0, row);
  return next;
}

/** The number at the top of Home. */
export type Hero = 'safe' | 'left' | 'spent';
export const HEROES: { id: Hero; label: string }[] = [{ id: 'safe', label: 'Safe today' }, { id: 'left', label: 'Left' }, { id: 'spent', label: 'Spent' }];
