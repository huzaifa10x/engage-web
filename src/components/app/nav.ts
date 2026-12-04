import {
    BanknoteIcon,
    BuildingIcon,
    DatabaseIcon,
    LockIcon,
    MailIcon,
    RefreshCwIcon,
    BarChart3Icon,
    BellRingIcon,
    BotIcon,
    ClockIcon,
    KanbanSquareIcon,
    ListIcon,
    MessageSquareTextIcon,
    UsersRoundIcon,
    CodeIcon,
    ContactIcon,
    CreditCardIcon,
    FileTextIcon,
    GlobeIcon,
    InboxIcon,
    LayoutDashboardIcon,
    ListChecksIcon,
    MegaphoneIcon,
    MessageCircleIcon,
    PhoneIcon,
    PieChartIcon,
    PlugIcon,
    SettingsIcon,
    ShieldCheckIcon,
    ShoppingCartIcon,
    TargetIcon,
    TrendingUpIcon,
    type LucideIcon,
    UsersIcon,
    ZapIcon,
} from 'lucide-react';

import { P, type PermissionKey } from '@/lib/permissions';
import { SHOW_UNRELEASED } from '@/lib/release';

/**
 * A module's place in the release cycle:
 *  - no `href`        → upcoming: a "Soon" placeholder on staging and locally, hidden in production;
 *  - `preview: true`  → built and under review: a working link on staging and locally, hidden in production;
 *  - otherwise        → released: shown everywhere.
 * To release a module, give it its `href` and remove `preview`; the next production deploy shows it.
 */
export type NavItem = {
    label: string;
    icon: LucideIcon;
    href?: string;
    permission?: PermissionKey;
    preview?: boolean;
    /** Shown only when the workspace has Growth Hub (feature flag on, full tier — CN-01). */
    growth?: boolean;
    /** Shown when Growth Hub is on at any tier (Starter sees an upgrade prompt on the page). */
    growthAny?: boolean;
    /** A group label (no link), e.g. "Growth Hub"; `sub` items under it are indented. */
    heading?: boolean;
    sub?: boolean;
    /** Part of the Pro (Growth) offer: shows a "Pro" badge. */
    pro?: boolean;
    /** Desktop only: not listed in the phone's More (editors the phone brief keeps on desktop). */
    desktopOnly?: boolean;
    /** The phone's More only (the desktop has a link per page instead). */
    phoneOnly?: boolean;
    /** Only the workspace Owner (Settings › Data). */
    ownerOnly?: boolean;
    /** Opens a section with its own menu (a second column beside the icon rail). */
    opens?: Section;
};
export type Section = 'crm' | 'settings';
export type NavSection = { title: string; items: NavItem[] };

export const isReleased = (item: NavItem): boolean => !!item.href && !item.preview;

/** Whether this build shows the item at all (permissions are checked separately). */
export const isVisible = (item: NavItem): boolean => SHOW_UNRELEASED || isReleased(item) || !!item.heading;

/**
 * Menu as frozen by Change Notice CN-02 (before the pilot). Old URLs redirect to these pages
 * (next.config.ts), so bookmarks and email links keep working.
 */
export const NAV: NavSection[] = [
    {
        title: 'Workspace',
        items: [
            { label: 'Dashboard', icon: LayoutDashboardIcon, href: '/dashboard' },
            { label: 'Conversations', icon: InboxIcon, href: '/inbox', permission: P.InboxView },
            // Contacts & CRM opens its own menu beside the icon rail (prototype): Contacts, Pipeline, Follow-ups, Segments.
            { label: 'Contacts & CRM', icon: ContactIcon, href: '/contacts', permission: P.ContactsView, opens: 'crm' },
        ],
    },
    {
        title: 'Automate',
        items: [
            { label: 'Web Chatbot', icon: MessageCircleIcon },
            { label: 'Chatbots & Flows', icon: BotIcon, href: '/chatbots', permission: P.ChatbotsView },
            // Auto reply (after-hours flow per number), reply alerts, nudges and feedback: settings, not the task list.
            { label: 'Alerts & automation', icon: BellRingIcon, href: '/follow-ups', permission: P.SettingsView },
            { label: 'Automations', icon: ZapIcon },
        ],
    },
    {
        title: 'Grow',
        items: [
            { label: 'Campaigns', icon: MegaphoneIcon, href: '/campaigns', permission: P.CampaignsView },
            { label: 'Message templates', icon: FileTextIcon, href: '/templates', permission: P.TemplatesView },
            { label: 'Growth Hub', icon: TrendingUpIcon, heading: true, growth: true, permission: P.InboxView },
            { label: 'Leads', icon: TargetIcon, href: '/growth/leads', permission: P.InboxView, growth: true, sub: true },
            { label: 'Tracking Setup', icon: GlobeIcon, href: '/growth/setup', permission: P.GrowthView, growth: true, sub: true },
            // Orders: the order list and the evidence for each match (revenue lives in Insights › Sales & Revenue).
            { label: 'Orders', icon: ShoppingCartIcon, href: '/growth/orders', permission: P.GrowthView, growth: true, sub: true, pro: true },
        ],
    },
    {
        title: 'Insights',
        items: [
            { label: 'Messages & Team', icon: BarChart3Icon, href: '/insights', permission: P.AnalyticsView },
            // Marketing (CN-01): Owner, Admin and Marketing; Starter gets an upgrade prompt.
            { label: 'Marketing', icon: PieChartIcon, href: '/insights/marketing', permission: P.GrowthView, growthAny: true },
            { label: 'Sales & Revenue', icon: BanknoteIcon, href: '/insights/sales', permission: P.AnalyticsView, pro: true },
        ],
    },
    {
        title: 'Account',
        items: [
            { label: 'Consent & Privacy', icon: ShieldCheckIcon, href: '/consent', permission: P.ComplianceView },
            { label: 'Integrations', icon: PlugIcon, href: '/integrations', permission: P.IntegrationsView },
            { label: 'Developer', icon: CodeIcon, href: '/developer', permission: P.DeveloperView },
            { label: 'Audit log', icon: ListChecksIcon, href: '/audit-log', permission: P.AuditView },
            // Settings opens its own menu (prototype): Inbox, Contacts & CRM, Workspace; Billing lives there.
            { label: 'Settings', icon: SettingsIcon, href: '/settings', opens: 'settings' },
        ],
    },
];

/** Contacts & CRM: the section's own menu (prototype). Counts are added by the menu. */
export const CRM_NAV: NavItem[] = [
    { label: 'Contacts', icon: ContactIcon, href: '/contacts', permission: P.ContactsView },
    { label: 'Pipeline', icon: KanbanSquareIcon, href: '/pipeline', permission: P.ContactsView },
    // Every customer's next steps by due date (audit MOB-002).
    { label: 'Follow-ups', icon: ListChecksIcon, href: '/next-steps', permission: P.ContactsView },
    { label: 'Segments', icon: UsersRoundIcon, href: '/segments', permission: P.ContactsView, desktopOnly: true },
];

/** The stage and field editors, shown under Contacts & CRM for the people who may change them. */
export const CRM_SETTINGS_NAV: NavItem[] = [
    { label: 'Manage stages', icon: KanbanSquareIcon, href: '/settings/pipeline', permission: P.SettingsManage },
    { label: 'Manage fields', icon: ListIcon, href: '/settings/fields', permission: P.SettingsManage },
];

/**
 * Settings: the section's own menu (prototype), in groups. The pages that already worked keep their
 * addresses and were only moved here; Plan and billing lives here too.
 */
export const SETTINGS_NAV: NavSection[] = [
    {
        title: 'Inbox',
        items: [
            { label: 'Business hours', icon: ClockIcon, href: '/settings/hours', permission: P.SettingsManage, desktopOnly: true },
            { label: 'WhatsApp numbers', icon: PhoneIcon, href: '/channels', permission: P.ChannelsView },
            { label: 'Saved replies', icon: MessageSquareTextIcon, href: '/settings?tab=inbox', permission: P.SettingsView, desktopOnly: true },
        ],
    },
    {
        title: 'Contacts & CRM',
        items: [
            { label: 'Pipeline stages', icon: KanbanSquareIcon, href: '/settings/pipeline', permission: P.SettingsManage, desktopOnly: true },
            { label: 'Contact fields', icon: ListIcon, href: '/settings/fields', permission: P.SettingsManage, desktopOnly: true },
            { label: 'Contacts to review', icon: UsersRoundIcon, href: '/settings/duplicates', permission: P.SettingsManage, desktopOnly: true },
            { label: 'CRM sync', icon: RefreshCwIcon, href: '/settings/crm-sync', permission: P.SettingsManage, desktopOnly: true },
        ],
    },
    {
        title: 'Workspace',
        items: [
            { label: 'General', icon: SettingsIcon, href: '/settings?tab=workspace', permission: P.SettingsView, desktopOnly: true },
            { label: 'Company', icon: BuildingIcon, href: '/settings?tab=company', permission: P.SettingsView, desktopOnly: true },
            { label: 'Team and roles', icon: UsersIcon, href: '/team', permission: P.TeamView },
            { label: 'Plan and billing', icon: CreditCardIcon, href: '/billing', permission: P.BillingView },
            { label: 'Data', icon: DatabaseIcon, href: '/settings?tab=data', ownerOnly: true, desktopOnly: true },
            // The phone keeps one Settings page with its tabs.
            { label: 'General', icon: SettingsIcon, href: '/settings', phoneOnly: true },
        ],
    },
    {
        title: 'Your account',
        items: [
            { label: 'Email notifications', icon: MailIcon, href: '/settings?tab=notifications', desktopOnly: true },
            { label: 'Security', icon: LockIcon, href: '/settings?tab=security', desktopOnly: true },
        ],
    },
];

/** Pages that belong to a section with its own menu (the menu shows beside them). */
const SECTION_PATHS: Record<Section, string[]> = {
    crm: ['/contacts', '/pipeline', '/next-steps', '/segments'],
    settings: ['/settings', '/channels', '/team', '/billing'],
};

export function sectionOf(pathname: string): Section | null {
    for (const [section, paths] of Object.entries(SECTION_PATHS) as [Section, string[]][]) {
        if (paths.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return section;
    }

    return null;
}

/**
 * What each system role sees in the menu (CN-02 §7). Owner, Admin and custom roles: everything
 * their permissions allow. Agent: the daily work only. Marketing: that plus Growth Hub,
 * Campaigns, Templates and Insights › Marketing. Pages stay protected by permissions on the API.
 */
const AGENT_MENU = ['/dashboard', '/inbox', '/contacts'];
const MARKETING_MENU = [...AGENT_MENU, '/campaigns', '/templates', '/growth/leads', '/growth/setup', '/growth/orders', '/insights/marketing'];

export function roleAllows(item: NavItem, roleKey: string | null | undefined, sub: NavItem[] = []): boolean {
    const menu = roleKey === 'agent' ? AGENT_MENU : roleKey === 'marketing' ? MARKETING_MENU : null;
    if (menu === null) return true;
    if (item.heading) return sub.some((s) => s.href && menu.includes(s.href));
    // Contacts & CRM is the daily work: its own menu opens with it.
    if (menu.includes('/contacts') && CRM_NAV.some((c) => c.href === item.href)) return true;

    return !!item.href && menu.includes(item.href.split('?')[0]!);
}

/**
 * The top-bar number selector per page (CN-02 §6): it switches the inbox, filters these pages,
 * and is hidden everywhere else (Templates are grouped by WhatsApp account instead).
 */
export type NumberScope = 'switch' | 'filter' | null;

export function numberScope(pathname: string): NumberScope {
    const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
    if (under('/inbox')) return 'switch';
    if (['/dashboard', '/campaigns', '/growth/leads', '/growth/orders', '/insights'].some(under)) return 'filter';

    return null;
}

/** Routes of modules that are not released yet; production treats them as not found. */
export const UNRELEASED_ROUTES: string[] = NAV.flatMap((s) => s.items)
    .filter((i) => i.href && i.preview)
    .map((i) => i.href!.split('?')[0]!);
