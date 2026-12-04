/**
 * Which menu link is the current page. A link with a query (/settings?tab=inbox) matches only that
 * query; a plain link on the same page only when no other link of that page claims the current query;
 * a deeper page (/contacts/123) highlights its parent (/contacts) unless a closer link exists.
 */
export function navMatcher(pathname: string, search: string, allHrefs: string[]) {
    const current = new URLSearchParams(search);
    const matches = (h?: string): boolean => {
        if (!h) return false;
        const [b, q] = h.split('?');
        if (q) return pathname === b && [...new URLSearchParams(q)].every(([k, v]) => current.get(k) === v);
        if (pathname === b) return !allHrefs.some((o): boolean => o !== h && o.startsWith(`${b}?`) && matches(o));

        return (
            pathname.startsWith(`${b}/`) &&
            !allHrefs.some((o) => o !== h && !o.includes('?') && o.startsWith(`${b}/`) && (pathname === o || pathname.startsWith(`${o}/`)))
        );
    };

    return matches;
}
