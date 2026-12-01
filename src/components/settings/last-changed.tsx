import { fmtWhen } from '@/lib/inbox';
import type { LastChanged } from '@/lib/types';

/** "Last changed by Waqar, 3 Dec 14:05" under a settings page's title (handoff XII). */
export function LastChangedLine({ last }: { last: LastChanged | null | undefined }) {
    if (!last) return null;

    return (
        <span className="block text-[12.5px] text-muted-foreground">
            Last changed by {last.by ?? 'a teammate'}, {fmtWhen(last.at)}
        </span>
    );
}
