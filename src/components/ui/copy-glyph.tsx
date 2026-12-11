'use client';

import { CheckIcon, CopyIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

/**
 * Copy buttons: after a copy, the copy icon turns into a tick (it pops in) for 1.5 s, then back.
 * `mark(key)` records which of several copy buttons was used; `copied` is that key, or null.
 */
export function useCopied(ms = 1500) {
    const [copied, setCopied] = useState<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    const mark = (key = 'copy') => {
        clearTimeout(timer.current);
        setCopied(key);
        timer.current = setTimeout(() => setCopied(null), ms);
    };

    return { copied, mark };
}

/** The copy icon, or a tick that pops in while `copied`. */
export function CopyGlyph({ copied, className }: { copied: boolean; className?: string }) {
    return copied ? (
        <CheckIcon key="copied" className={cn('animate-icon-pop text-good', className)} aria-hidden />
    ) : (
        <CopyIcon key="copy" className={className} aria-hidden />
    );
}
