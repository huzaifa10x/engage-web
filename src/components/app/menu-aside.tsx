'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

import { Sidebar } from './sidebar';

export type MenuMode = 'full' | 'rail' | 'hidden';

/**
 * The main menu column (computers). One column that stays on the page and changes width smoothly
 * between the full menu (256 px), the icon rail (64 px) and hidden (0), so the page beside it
 * glides instead of jumping, whether the person toggles it or moves between sections.
 *
 * Inside it the two menus cross-fade: the one being left fades out quickly (its labels are gone
 * within ~100 ms, clipped and never squashed), the new one fades in just behind. Both are pinned to
 * the left edge, so the icons stay where they are. The one fading out is inert (no focus, not read
 * out). Reduced motion (the phone's setting or More › Reduce motion) makes it instant.
 */
export function MenuAside({ mode }: { mode: MenuMode }) {
    // The menu being left stays drawn while it fades out; `changed` lets later menus fade in
    // (the first one, on load, is simply there).
    const [shown, setShown] = useState(mode);
    const [leaving, setLeaving] = useState<MenuMode | null>(null);
    const [changed, setChanged] = useState(false);
    if (shown !== mode) {
        setLeaving(shown);
        setShown(mode);
        setChanged(true);
    }
    useEffect(() => {
        if (leaving === null) return;
        const t = setTimeout(() => setLeaving(null), 300);

        return () => clearTimeout(t);
    }, [leaving]);

    const layer = (m: MenuMode, current: boolean) =>
        m === 'hidden' ? null : (
            <div
                key={m}
                inert={!current}
                className={cn(
                    'absolute inset-y-0 left-0 transition-opacity',
                    m === 'full' ? 'w-64' : 'w-16',
                    current
                        ? cn('opacity-100 delay-[40ms] duration-[180ms] ease-[var(--ease-out)]', changed && 'starting:opacity-0')
                        : 'pointer-events-none opacity-0 duration-[100ms] ease-[var(--ease-in)]',
                )}
            >
                <Sidebar rail={m === 'rail'} />
            </div>
        );

    return (
        <aside
            data-menu={mode}
            className={cn(
                'sticky top-0 hidden h-dvh shrink-0 overflow-hidden bg-sidebar transition-[width] duration-[240ms] ease-[var(--ease-out)] lg:block',
                mode === 'full' ? 'w-64' : mode === 'rail' ? 'w-16' : 'w-0',
            )}
        >
            {leaving !== null && leaving !== mode && layer(leaving, false)}
            {layer(mode, true)}
        </aside>
    );
}
