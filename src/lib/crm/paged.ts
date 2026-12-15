// The database returns at most 1,000 rows per request, so bigger lists
// (a few thousand imported contacts) are read 1,000 at a time. `page` builds
// a fresh query for each range; it needs a stable order (end with .order("id")).
const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function pagedRows<T>(page: (from: number, to: number) => Page<T>, max = 20000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await page(from, Math.min(from + PAGE, max) - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}
