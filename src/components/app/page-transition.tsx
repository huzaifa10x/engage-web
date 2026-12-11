'use client';

import { useRouter } from 'next/navigation';
import { flushSync } from 'react-dom';

type Direction = 'forward' | 'back';
type ViewTransitionDocument = Document & {
    startViewTransition?: (options: { update: () => Promise<void>; types: string[] }) => unknown;
};

/**
 * No view transition: a phone (it has its own motion), reduced motion (the phone or computer
 * setting, or More › Reduce motion), or a browser without view transitions. Then changes are instant.
 */
function calm(doc: ViewTransitionDocument) {
    return (
        !window.matchMedia('(min-width: 1024px)').matches ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.classList.contains('reduce-motion') ||
        typeof doc.startViewTransition !== 'function'
    );
}

/**
 * Runs a state change (e.g. the menu folding to icons) as a typed view transition: the browser
 * snapshots the screen, the change is applied synchronously, and CSS for that type animates between.
 * Without support (or a browser with view transitions but no types) the change is applied instantly.
 */
export function withViewTransition(type: string, update: () => void) {
    const doc = document as ViewTransitionDocument;
    if (calm(doc)) return update();
    try {
        doc.startViewTransition?.({
            types: [type],
            update: () => {
                flushSync(update);
                return Promise.resolve();
            },
        });
    } catch {
        update();
    }
}

/**
 * Phase 5 motion (computers only): going into a record (list → detail) the page area slides a
 * little to the left, coming back out it slides to the right; the menu, header and banners stay
 * still. It uses the browser's view transitions directly: the old page is snapshotted, the route
 * changes, and the new page animates in as soon as the address has changed (at most 400 ms of
 * waiting, then it shows whatever is there). Phones keep their own screen slide; reduced motion,
 * a browser without typed view transitions, or a modified click (new tab) simply navigates.
 */
export function useTransitionNav() {
    const router = useRouter();

    return (href: string, direction: Direction) => {
        const doc = document as ViewTransitionDocument;
        if (calm(doc)) return router.push(href);

        const from = location.pathname + location.search;
        try {
            doc.startViewTransition?.({
                types: [`nav-${direction}`],
                update: () =>
                    new Promise<void>((resolve) => {
                        router.push(href);
                        const started = performance.now();
                        // Rendering is paused during the update, so poll with timers, not frames.
                        const check = () => {
                            if (location.pathname + location.search !== from) setTimeout(resolve, 30);
                            else if (performance.now() - started > 400) resolve();
                            else setTimeout(check, 16);
                        };
                        setTimeout(check, 16);
                    }),
            });
        } catch {
            router.push(href); // an older browser: view transitions without types
        }
    };
}

/** Plain left click (not a new tab / window): handled by the transition instead of the link. */
export function plainClick(e: React.MouseEvent) {
    return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
