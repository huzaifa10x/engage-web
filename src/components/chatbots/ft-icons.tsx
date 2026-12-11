/** Line icons for Flow templates, drawn exactly as in the approved design (24 px grid, 1.7 stroke). */
const PATHS = {
    flow: (
        <>
            <rect x="9" y="2" width="6" height="6" rx="1" />
            <rect x="2" y="16" width="6" height="6" rx="1" />
            <rect x="16" y="16" width="6" height="6" rx="1" />
            <path d="M12 8v4M5 16v-4h14v4" />
        </>
    ),
    grid: (
        <>
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
        </>
    ),
    arrow: <path d="M3 12h17m-5-5 5 5-5 5" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    search: (
        <>
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4 4" />
        </>
    ),
    play: <path d="m9 5 11 7-11 7Z" />,
    eye: (
        <>
            <path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.5" />
        </>
    ),
    check: <path d="m5 12 5 5L20 7" />,
    down: <path d="m6 9 6 6 6-6" />,
    right: <path d="m9 5 7 7-7 7" />,
    scissors: (
        <>
            <circle cx="6" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="m8 8 12 12M8 16 20 4M13 11l2 2" />
        </>
    ),
    cake: (
        <path d="M3 13a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7H3zm0 2c2 0 2 2 4.5 2s2.5-2 4.5-2 2.5 2 4.5 2 2.5-2 4.5-2M8 11V7m4 4V7m4 4V7M8 4h.01M12 3h.01M16 4h.01" />
    ),
    building: <path d="M3 21V4h12v17m0-12h6v12M2 21h20M7 8h4m-4 4h4m-4 4h4m7-3h.01m0 4h.01" />,
    heart: (
        <>
            <path d="M20.8 8.4c0 4.4-8.8 10-8.8 10s-8.8-5.6-8.8-10a4.5 4.5 0 0 1 8.8-1.2 4.5 4.5 0 0 1 8.8 1.2Z" />
            <path d="M5 11h4l1.5-2.5 2 4.5 1.5-2h5" />
        </>
    ),
    home: <path d="m3 10 9-7 9 7M5 9v11h14V9m-9 11v-5h4v5m-5-9h.01m6 0h.01" />,
    car: <path d="m4 11 2-5h12l2 5M4 11h16a1 1 0 0 1 1 1v5H3v-5a1 1 0 0 1 1-1Zm1 6v2m14-2v2M6 14h2m8 0h2" />,
    sparkles: <path d="M10 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm8 11 1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" />,
};

export type FtIconName = keyof typeof PATHS;

export function FtIcon({ name, className = 'ft-icon' }: { name: FtIconName; className?: string }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {PATHS[name]}
        </svg>
    );
}

/** Each business category's tile: colour tone, icon and the short line under its name. */
const TONES: Record<string, { tone: string; icon: FtIconName; subtitle: string }> = {
    'Salons, services, consultants': { tone: 'salon', icon: 'scissors', subtitle: 'Hair, beauty, consulting' },
    'Bakery, sweets, food shops': { tone: 'bakery', icon: 'cake', subtitle: 'Cafés, confectioneries, restaurants' },
    'Brokers, developers': { tone: 'property', icon: 'building', subtitle: 'Real estate & agencies' },
    'Clinics, dental, medical centres': { tone: 'clinic', icon: 'heart', subtitle: 'Healthcare, wellness & dental' },
    'Cleaning, maintenance, home services': { tone: 'home', icon: 'home', subtitle: 'Home services & repairs' },
    'Car rental, leasing': { tone: 'car', icon: 'car', subtitle: 'Vehicles & transportation' },
    'Any business': { tone: 'general', icon: 'sparkles', subtitle: 'Custom & multi-purpose' },
};

export const categoryStyle = (industry: string) => TONES[industry] ?? { tone: 'general', icon: 'sparkles' as FtIconName, subtitle: '' };

/** Dialog surface shared by the preview and the set-up wizard (overrides the app dialog's padding, radius and shadow). */
export const FT_DIALOG = 'ft-dialog gap-0 overflow-hidden rounded-[17px] border-[#e4e9de] bg-white p-0 shadow-[0_22px_70px_#141c3238]';
