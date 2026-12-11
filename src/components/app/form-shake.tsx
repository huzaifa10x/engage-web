'use client';

import { useEffect } from 'react';

/**
 * A form sent with mistakes: each field marked invalid gives one short sideways shake (6 px, about
 * 200 ms), so the eye finds what to fix. Only on a submit, never while typing; none with reduced
 * motion (the phone's setting or More › Reduce motion). Mounted once for the whole app.
 */
export function FormShake() {
    useEffect(() => {
        const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
        const timers = new Set<ReturnType<typeof setTimeout>>();
        const onSubmit = (e: Event) => {
            const form = e.target;
            if (!(form instanceof HTMLFormElement) || calm()) return;
            // Validation runs after the submit event (async resolvers): look once it has marked the fields.
            const t = setTimeout(() => {
                timers.delete(t);
                for (const el of form.querySelectorAll<HTMLElement>('[aria-invalid="true"]')) {
                    el.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], {
                        duration: 220,
                        easing: 'ease-out',
                    });
                }
            }, 80);
            timers.add(t);
        };
        document.addEventListener('submit', onSubmit, true);

        return () => {
            document.removeEventListener('submit', onSubmit, true);
            timers.forEach(clearTimeout);
        };
    }, []);

    return null;
}
