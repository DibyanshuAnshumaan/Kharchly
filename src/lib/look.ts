import { find, once } from './index.ts';
import { usePick } from './store.ts';
import type { Account, Category, Color } from './types.ts';

/** The colour an icon's well is made of. Full class names, so Tailwind can find them. */
export const atOf: Record<Color, string> = {
  blue: '[--at:var(--c-blue)]', orange: '[--at:var(--c-orange)]', aqua: '[--at:var(--c-aqua)]', yellow: '[--at:var(--c-yellow)]',
  magenta: '[--at:var(--c-magenta)]', green: '[--at:var(--c-green)]', violet: '[--at:var(--c-violet)]', red: '[--at:var(--c-red)]',
};
export const bgOf: Record<Color, string> = {
  blue: 'bg-c-blue', orange: 'bg-c-orange', aqua: 'bg-c-aqua', yellow: 'bg-c-yellow',
  magenta: 'bg-c-magenta', green: 'bg-c-green', violet: 'bg-c-violet', red: 'bg-c-red',
};
export const colorName: Record<Color, string> = {
  blue: 'Blue', orange: 'Orange', aqua: 'Teal', yellow: 'Yellow', magenta: 'Pink', green: 'Green', violet: 'Violet', red: 'Red',
};
const inOrder = once((rows: { order: number; archived: boolean }[]) => rows.filter((r) => !r.archived).sort((a, b) => a.order - b.order));
export const UNKNOWN: Category = { id: '', name: 'Uncategorised', icon: 'pricetag', color: 'blue', order: 999, archived: true, limits: [] };

export function useCategories() {
  const categories = usePick((s) => s.data.categories);
  return {
    active: inOrder(categories) as Category[],
    find: (id: string): Category => find(categories, id) ?? UNKNOWN,
  };
}
export function useAccounts() {
  const accounts = usePick((s) => s.data.accounts);
  return {
    active: inOrder(accounts) as Account[],
    find: (id: string | null): Account | null => find(accounts, id) ?? null,
  };
}
