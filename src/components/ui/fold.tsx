'use client';

import { useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * A section that folds open and shut smoothly (grid rows 0fr → 1fr, see `.fold` in globals.css).
 * Shut, it is `inert`: nothing inside can be focused, tabbed to or read out. Its content is first
 * rendered when it first opens and then kept, so folding shut can animate. Reduced motion (the
 * phone's setting or More › Reduce motion) makes it open and shut at once.
 */
export function Fold({
    open,
    children,
    className,
    innerClassName,
    id,
}: {
    open: boolean;
    children: ReactNode;
    className?: string;
    innerClassName?: string;
    id?: string;
}) {
    const [rendered, setRendered] = useState(open);
    if (open && !rendered) setRendered(true);

    return (
        <div id={id} className={cn('fold', className)} data-open={open ? '' : undefined} inert={!open}>
            {/* The clip box must stay free of padding and borders, or the fold cannot shut to 0. */}
            <div>{rendered && <div className={innerClassName}>{children}</div>}</div>
        </div>
    );
}
