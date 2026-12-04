'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { api } from '@/lib/api';
import { useContactFunnel, useEnquiryBoard, useSegments } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { CRM_NAV, CRM_SETTINGS_NAV, isVisible, type NavItem, type NavSection, roleAllows, type Section, SETTINGS_NAV } from './nav';
import { navMatcher } from './nav-match';
import { useSession } from './session';

type Counts = { overdue: number; today: number; upcoming: number; done: number };

/**
 * A section's own menu (prototype): a second column beside the icon rail, on every page of
 * Contacts & CRM and of Settings. Computers only; the phone keeps its tabs and More.
 */
export function SectionNav({ section }: { section: Section }) {
    return (
        <nav
            aria-label={section === 'crm' ? 'Contacts & CRM' : 'Settings'}
            className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] hidden h-[calc(100dvh-3.5rem)] w-[200px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r bg-card px-2 py-3 lg:flex"
        >
            <Suspense>{section === 'crm' ? <CrmMenu /> : <SettingsMenu />}</Suspense>
        </nav>
    );
}

function useAllowed() {
    const { can, membership } = useSession();
    const roleKey = membership.role?.key;
    const owner = membership.role?.key === 'owner' && !!membership.role.is_system;

    return (i: NavItem) =>
        !!i.href && !i.phoneOnly && isVisible(i) && (!i.permission || can(i.permission)) && (!i.ownerOnly || owner) && roleAllows(i, roleKey);
}

function useMatch(hrefs: string[]) {
    return navMatcher(usePathname(), useSearchParams().toString(), hrefs);
}

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
    <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{children}</p>
);
const Group = ({ children }: { children: React.ReactNode }) => (
    <p className="px-2.5 pt-2.5 pb-0.5 text-[12px] font-semibold text-muted-foreground">{children}</p>
);

function Item({ item, on, count, red }: { item: NavItem; on: boolean; count?: number | null; red?: number }) {
    return (
        <Link
            href={item.href!}
            aria-current={on ? 'page' : undefined}
            className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-[7px] text-[13.5px] font-medium text-ink-2 transition-colors hover:bg-background',
                on && 'bg-foreground text-white hover:bg-foreground',
            )}
        >
            <span className="flex-1 truncate">{item.label}</span>
            {!!red && (
                <span className="min-w-5 rounded-full bg-bad px-1.5 text-center text-[11.5px] text-white tabular-nums" title="Overdue">
                    {red}
                </span>
            )}
            {count != null && (
                <span
                    className={cn(
                        'min-w-5 rounded-full px-1.5 text-center text-[11.5px] tabular-nums',
                        on ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground',
                    )}
                >
                    {count}
                </span>
            )}
        </Link>
    );
}

function CrmMenu() {
    const allowed = useAllowed();
    const funnel = useContactFunnel();
    const board = useEnquiryBoard({});
    const segments = useSegments();
    const followUps = useQuery({
        queryKey: ['next-steps', 'counts'],
        queryFn: () => api<{ meta: { counts: Counts } }>('next-steps', { query: { bucket: 'overdue', who: 'mine' } }).then((r) => r.meta.counts),
        refetchInterval: 60_000,
    });
    const items = CRM_NAV.filter(allowed);
    const settings = CRM_SETTINGS_NAV.filter(allowed);
    const match = useMatch([...items, ...settings].map((i) => i.href!));
    const fu = followUps.data;
    const count: Record<string, number | null> = {
        '/contacts': funnel.data?.all ?? null,
        '/pipeline': board.data?.stats.open_count ?? null,
        '/next-steps': fu ? fu.overdue + fu.today + fu.upcoming : null,
        '/segments': segments.data?.length ?? null,
    };

    return (
        <>
            <Eyebrow>Contacts &amp; CRM</Eyebrow>
            {items.map((i) => (
                <Item key={i.href} item={i} on={match(i.href)} count={count[i.href!]} red={i.href === '/next-steps' ? fu?.overdue : 0} />
            ))}
            {settings.length > 0 && (
                <>
                    <Eyebrow>Settings</Eyebrow>
                    {settings.map((i) => (
                        <Item key={i.href} item={i} on={false} />
                    ))}
                </>
            )}
        </>
    );
}

function SettingsMenu() {
    const allowed = useAllowed();
    const groups: NavSection[] = SETTINGS_NAV.map((g) => ({ title: g.title, items: g.items.filter(allowed) })).filter((g) => g.items.length > 0);
    const match = useMatch(groups.flatMap((g) => g.items.map((i) => i.href!)));

    return (
        <>
            <Eyebrow>Settings</Eyebrow>
            {groups.map((g) => (
                <div key={g.title} className="grid gap-0.5">
                    <Group>{g.title}</Group>
                    {g.items.map((i) => (
                        <Item key={i.href} item={i} on={match(i.href)} />
                    ))}
                </div>
            ))}
        </>
    );
}
