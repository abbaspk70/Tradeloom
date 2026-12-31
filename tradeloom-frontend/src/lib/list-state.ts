// A list's state in its address (docs/design/dashboard-redesign.md → Foundations 2): page,
// filters and the record open beside the list are query parameters, so back, reload and a
// shared or emailed link keep them. Pure, tested; `useListState` (use-list-state.ts) reads and
// writes them through the router.

/** One parameter: its value when the address lacks it, and the values it may take (others fall back) */
export interface ListParam {
  default: string;
  values?: readonly string[];
  /** The record open beside the list (`?lead=`): opening or closing it keeps the page */
  opens?: boolean;
}

export type ListSpec = Record<string, ListParam>;

export type ListState<S extends ListSpec> = { [K in keyof S]: string } & { page: number };

/** A change: any parameter, or the page */
export type ListChange<S extends ListSpec> = Partial<ListState<S>>;

/** The state the address holds; an unknown value or page falls back to its default */
export function readListState<S extends ListSpec>(spec: S, params: URLSearchParams): ListState<S> {
  const state = {} as Record<string, string>;
  for (const [key, param] of Object.entries(spec)) {
    const value = params.get(key);
    state[key] = value !== null && value !== '' && (!param.values || param.values.includes(value)) ? value : param.default;
  }
  const page = Number(params.get('page'));
  return { ...state, page: Number.isInteger(page) && page > 1 ? page : 1 } as ListState<S>;
}

/** The state after a change: a new filter starts at page 1; the page and the open record keep the rest */
export function changeListState<S extends ListSpec>(spec: S, state: ListState<S>, change: ListChange<S>): ListState<S> {
  const next = { ...state, ...change };
  const filterChanged = Object.keys(change).some((key) => key !== 'page' && !spec[key]?.opens && change[key] !== state[key]);
  return filterChanged && change.page === undefined ? ({ ...next, page: 1 } as ListState<S>) : next;
}

/** The query string for a state ('' or '?…'): defaults and page 1 are left out, the order is the spec's */
export function listQueryString<S extends ListSpec>(spec: S, state: ListState<S>): string {
  const params = new URLSearchParams();
  for (const [key, param] of Object.entries(spec)) {
    const value = state[key];
    if (value !== param.default) params.set(key, value);
  }
  if (state.page > 1) params.set('page', String(state.page));
  const query = params.toString();
  return query ? `?${query}` : '';
}
