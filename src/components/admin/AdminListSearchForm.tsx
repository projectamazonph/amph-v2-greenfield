/**
 * AdminListSearchForm — the search box every admin list page renders.
 *
 * A plain GET form, so the search term lives in the URL: the list can be
 * shared as a link and still works without JavaScript. The form carries
 * the page's existing filters as hidden inputs and deliberately omits
 * `page`, so submitting a new search always lands back on page 1.
 *
 * The input carries a real `<label>` (visually hidden) rather than a
 * bare placeholder, so the control has an accessible name.
 */

import styles from "./adminList.module.css";

export interface AdminListSearchFormProps {
  /** Path the form submits to, for example "/admin/discount-codes". */
  action: string;
  /** The current search term. */
  search?: string;
  /** Accessible name for the input, for example "Search discount codes". */
  label: string;
  /** Placeholder copy. Defaults to the label. */
  placeholder?: string;
  /** Existing filters that must survive a search, for example { status: "active" }. */
  preservedParams?: Readonly<Record<string, string | undefined>>;
}

/** Stable, collision-free input id derived from the form target. */
function inputIdFor(action: string): string {
  const slug = action.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `admin-list-search-${slug}`;
}

export function AdminListSearchForm({
  action,
  search,
  label,
  placeholder,
  preservedParams,
}: AdminListSearchFormProps) {
  const inputId = inputIdFor(action);
  return (
    <form method="get" action={action} className={styles.filters}>
      <label className="sr-only" htmlFor={inputId}>
        {label}
      </label>
      <input
        id={inputId}
        type="search"
        name="search"
        defaultValue={search ?? ""}
        placeholder={placeholder ?? label}
        className={styles.searchInput}
      />
      {Object.entries(preservedParams ?? {}).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      <button type="submit" className={styles.filterButton}>
        Search
      </button>
    </form>
  );
}
