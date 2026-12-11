'use client';

import { useLayoutEffect, useRef } from 'react';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');

/**
 * Items glide to their new place when the order changes (a deal dropped in another column, a list
 * re-sorted), "FLIP": the old position is remembered, the new one measured, and the difference
 * animated away with transform only. Items are marked data-flip="<id>". A new item fades in. Plain
 * re-renders and scrolling animate nothing; reduced motion makes every change instant.
 */
export function useFlip<C extends HTMLElement = HTMLDivElement>() {
    const container = useRef<C>(null);
    const last = useRef<{ order: string; rects: Map<string, DOMRect> } | null>(null);

    useLayoutEffect(() => {
        const box = container.current;
        if (!box) return;
        const items = [...box.querySelectorAll<HTMLElement>('[data-flip]')].slice(0, 300);
        const order = items.map((el) => el.dataset.flip).join('|');
        const rects = new Map(items.map((el) => [el.dataset.flip as string, el.getBoundingClientRect()]));
        const before = last.current;
        last.current = { order, rects };
        if (!before || before.order === order || still()) return;

        for (const el of items) {
            const was = before.rects.get(el.dataset.flip as string);
            const now = rects.get(el.dataset.flip as string) as DOMRect;
            if (!was) {
                el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
                continue;
            }
            const dx = was.left - now.left;
            const dy = was.top - now.top;
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
            el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
    });

    return container;
}
