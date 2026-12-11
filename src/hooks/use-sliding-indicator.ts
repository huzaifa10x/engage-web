'use client';

import { useLayoutEffect, useRef } from 'react';

/**
 * One indicator that slides to the selected item (a tab's underline, the sidebar's current page)
 * instead of jumping. It is positioned with transform, writes straight to the DOM (no re-render),
 * and follows the item when it changes, the list folds or the container resizes. The first
 * placement does not animate. While it is placed, the container has data-indicator, so items can
 * drop their own selected style; without JavaScript they keep it.
 */
/**
 * Returns the refs for the container and the indicator element. `shown`: false while the container
 * is not rendered (e.g. the sidebar in its icon rail).
 */
export function useSlidingIndicator<C extends HTMLElement = HTMLDivElement>(selector: string, shown = true) {
    const container = useRef<C>(null);
    const indicator = useRef<HTMLSpanElement>(null);

    useLayoutEffect(() => {
        const box = container.current;
        const bar = indicator.current;
        if (!shown || !box || !bar) return;

        const place = () => {
            const target = box.querySelector<HTMLElement>(selector);
            if (!target) {
                bar.style.opacity = '0';
                delete box.dataset.indicator;
                return;
            }
            const c = box.getBoundingClientRect();
            const r = target.getBoundingClientRect();
            bar.style.width = `${r.width}px`;
            bar.style.height = `${r.height}px`;
            bar.style.transform = `translate(${r.left - c.left + box.scrollLeft}px, ${r.top - c.top + box.scrollTop}px)`;
            bar.style.opacity = '1';
            if (!bar.dataset.ready) {
                void bar.offsetWidth; // apply the first position before transitions switch on
                bar.dataset.ready = 'true';
            }
            box.dataset.indicator = 'true';
        };

        // While a fold in the list opens or shuts (grid rows, see <Fold>), the items under it move every
        // frame: the bar follows them frame by frame instead of trailing behind on its own transition.
        let frame = 0;
        let folding = 0;
        const follow = () => {
            place();
            frame = requestAnimationFrame(follow);
        };
        const foldStart = (e: TransitionEvent) => {
            if (e.propertyName !== 'grid-template-rows') return;
            if (folding++ === 0) {
                bar.style.transition = 'opacity 240ms';
                follow();
            }
        };
        const foldEnd = (e: TransitionEvent) => {
            if (e.propertyName !== 'grid-template-rows' || folding === 0) return;
            if (--folding === 0) {
                cancelAnimationFrame(frame);
                place();
                bar.style.transition = '';
            }
        };
        box.addEventListener('transitionrun', foldStart);
        box.addEventListener('transitionend', foldEnd);
        box.addEventListener('transitioncancel', foldEnd);

        place();
        const resize = new ResizeObserver(place);
        resize.observe(box);
        const changes = new MutationObserver(place);
        changes.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'aria-current', 'inert'] });

        return () => {
            cancelAnimationFrame(frame);
            box.removeEventListener('transitionrun', foldStart);
            box.removeEventListener('transitionend', foldEnd);
            box.removeEventListener('transitioncancel', foldEnd);
            bar.style.transition = '';
            resize.disconnect();
            changes.disconnect();
            delete box.dataset.indicator;
        };
    }, [selector, shown]);

    return { container, indicator };
}
