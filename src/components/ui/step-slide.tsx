'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Steps in a multi-step dialog: when `step` changes, the new step slides 12 px in the direction of
 * travel (from the right going forward, from the left going back) and fades in, 180 ms. Nothing is
 * remounted, so what was typed in a step is kept. None with reduced motion (the phone's setting or
 * More › Reduce motion).
 */
export function StepSlide({ step, children, className }: { step: number; children: ReactNode; className?: string }) {
    const box = useRef<HTMLDivElement>(null);
    const last = useRef(step);

    useLayoutEffect(() => {
        const prev = last.current;
        last.current = step;
        const el = box.current;
        if (!el || prev === step) return;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion')) return;
        const from = step > prev ? '12px' : '-12px';
        el.animate(
            [
                { translate: `${from} 0`, opacity: 0 },
                { translate: '0 0', opacity: 1 },
            ],
            { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
    }, [step]);

    return (
        <div ref={box} className={cn(className)}>
            {children}
        </div>
    );
}
