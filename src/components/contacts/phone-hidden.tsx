'use client';

import { ChevronRightIcon, InfoIcon } from 'lucide-react';
import type * as React from 'react';
import { toast } from 'sonner';

import { CopyGlyph, useCopied } from '@/components/ui/copy-glyph';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { fmtPhone } from '@/lib/inbox';
import { cn } from '@/lib/utils';

export const PHONE_HIDDEN_HINT = 'This customer uses a WhatsApp username. You can still reply.';

/**
 * Usernames and BSUID: WhatsApp did not share this customer's phone. Grey "Phone hidden" with the
 * explanation on hover / tap. (Not the teammate masking in Settings › Team › Roles: that shows a masked number.)
 */
export function PhoneHidden({ className }: { className?: string }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span tabIndex={0} className={cn('inline-flex cursor-help items-center gap-1 text-muted-foreground', className)}>
                    Phone hidden
                    <InfoIcon className="size-3 shrink-0" aria-hidden />
                    <span className="sr-only">: {PHONE_HIDDEN_HINT}</span>
                </span>
            </TooltipTrigger>
            <TooltipContent>{PHONE_HIDDEN_HINT}</TooltipContent>
        </Tooltip>
    );
}

type IdentityContact = { phone: string | null; username: string | null; phone_known?: boolean; phone_hidden?: boolean; reachable?: boolean };

/** The customer hid their phone: they use a WhatsApp username (or only their WhatsApp user ID is known). Not an email-only contact. */
export const phoneHidden = (c: IdentityContact) => !c.phone && !c.phone_hidden && c.phone_known === false && (Boolean(c.username) || c.reachable === true);

/** "@username · +971 50 123 4567", "@username · Phone hidden", or the phone alone. */
export function IdentityLine({ contact: c, fallback = '—' }: { contact: IdentityContact; fallback?: React.ReactNode }) {
    const hidden = phoneHidden(c);
    if (!c.username && !c.phone && !hidden) return <>{fallback}</>;

    return (
        <>
            {c.username && `@${c.username}`}
            {c.username && (c.phone || hidden) && ' · '}
            {c.phone ? fmtPhone(c.phone) : hidden && <PhoneHidden />}
        </>
    );
}

export const PHONE_SOURCE_LABEL: Record<string, string> = {
    whatsapp: 'Shared by WhatsApp',
    import: 'Imported',
    manual: 'Added by a teammate',
    contact_request: 'Customer shared it when asked',
    api: 'Added through the API',
};

/** The contact's WhatsApp user IDs (BSUID): collapsed, for support only. Contact and chat pages. */
export function TechnicalIds({ ids }: { ids: { bsuid: string | null; parent_bsuid: string | null; previous_bsuids: string[] } | undefined }) {
    const { copied, mark } = useCopied();
    if (!ids?.bsuid && !ids?.previous_bsuids?.length) return null;
    const copy = (v: string) =>
        void navigator.clipboard.writeText(v).then(() => {
            toast.success('Copied');
            mark();
        });

    return (
        <details className="group mt-2 text-[12.5px]">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-muted-foreground select-none hover:text-foreground">
                <ChevronRightIcon className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
                Technical IDs
            </summary>
            <div className="mt-1.5 grid gap-1 pl-4.5">
                {ids.bsuid && (
                    <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 text-muted-foreground">WhatsApp user ID</span>
                        <span className="truncate font-mono text-[11px]" title={ids.bsuid}>
                            {ids.bsuid}
                        </span>
                        <button
                            type="button"
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            onClick={() => copy(ids.bsuid!)}
                            aria-label="Copy WhatsApp user ID"
                        >
                            <CopyGlyph copied={!!copied} className="size-3.5" />
                        </button>
                    </div>
                )}
                {ids.previous_bsuids.length > 0 && (
                    <div className="text-muted-foreground">
                        Previous: <span className="font-mono text-[11px]">{ids.previous_bsuids.join(', ')}</span>
                    </div>
                )}
            </div>
        </details>
    );
}
