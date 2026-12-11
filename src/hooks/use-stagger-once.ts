'use client';

import { useEffect, useState } from 'react';

/**
 * First load only: returns `stagger-in` (the first ~8 items rise 6 px and fade in, 20 ms apart)
 * until shortly after the list first has items, then nothing, so refetches, pagination and new
 * rows never replay it.
 */
export function useStaggerOnce(ready: boolean): string | undefined {
    const [done, setDone] = useState(false);
    useEffect(() => {
        if (!ready || done) return;
        const t = setTimeout(() => setDone(true), 450);
        return () => clearTimeout(t);
    }, [ready, done]);

    return ready && !done ? 'stagger-in' : undefined;
}
