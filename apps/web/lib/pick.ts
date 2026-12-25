/** The items with these ids, in the order of `ids`. An unknown id is a content error. */
export function pick<T extends { id: string }>(items: readonly T[], ids: readonly string[]): T[] {
  return ids.map((id) => {
    const item = items.find((i) => i.id === id);
    if (!item) throw new Error(`pick: no item "${id}"`);
    return item;
  });
}
