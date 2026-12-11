'use client';

import { useState } from 'react';

/**
 * The value, or while it is null the last value it had: lets something that just went away (a
 * reply-to preview, an attachment chip) still be drawn while it folds shut.
 */
export function useLast<T>(value: T | null | undefined): T | null {
    const [last, setLast] = useState<T | null>(value ?? null);
    if (value != null && value !== last) setLast(value);

    return value ?? last;
}
