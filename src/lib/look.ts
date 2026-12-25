import { useData } from './store.ts';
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
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
const UNKNOWN: Category = { id: '', name: 'Uncategorised', icon: 'pricetag', color: 'blue', order: 999, archived: true, limits: [] };

export function useCategories() {
  const { categories } = useData();
  return {
    active: categories.filter((c) => !c.archived).sort(byOrder),
    find: (id: string): Category => categories.find((c) => c.id === id) ?? UNKNOWN,
  };
}
export function useAccounts() {
  const { accounts } = useData();
  return {
    active: accounts.filter((a) => !a.archived).sort(byOrder),
    find: (id: string | null): Account | null => accounts.find((a) => a.id === id) ?? null,
  };
}
