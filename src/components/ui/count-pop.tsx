'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

/** A count that pops (scale 1.15) when it goes up; not on first render, not when it goes down. */
export function CountPop({ value, max, className, ...props }: Omit<React.ComponentProps<'span'>, 'children'> & { value: number; max?: number }) {
    const [seen, setSeen] = useState({ value, bumps: 0 });
    if (seen.value !== value) setSeen({ value, bumps: value > seen.value ? seen.bumps + 1 : seen.bumps });

    return (
        <span key={seen.bumps} className={cn('inline-block', seen.bumps > 0 && 'animate-count-pop', className)} {...props}>
            {max !== undefined && value > max ? `${max}+` : value}
        </span>
    );
}
