'use client';

import { LockIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A settings page (prototype): left-aligned, title and description with the save state on the right. */
export function SetPage({
    title,
    description,
    actions,
    dirty = false,
    children,
}: {
    title: string;
    description: React.ReactNode;
    actions?: React.ReactNode;
    /** Unsaved changes: on a phone the header scrolls away, so the actions also float above the bottom bar. */
    dirty?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-4 pb-16">
            <div className="z-10 -mx-1 flex flex-wrap items-start justify-between gap-4 bg-background px-1 pt-1 pb-2 md:sticky md:top-0">
                <div className="min-w-0 grow basis-[min(100%,26rem)]">
                    <h1 className="text-[22px] leading-tight font-semibold tracking-tight">{title}</h1>
                    <div className="mt-1 max-w-[820px] text-[13px] text-muted-foreground">{description}</div>
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2 pt-2 text-[13px]">{actions}</div>}
            </div>
            {children}
            {dirty && actions && (
                <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-card p-2.5 text-[13px] shadow-lg md:hidden">
                    {actions}
                </div>
            )}
        </div>
    );
}

/** "All changes saved", or "Unsaved changes · Discard · Save changes". */
export function SaveState({ dirty, saving, onDiscard, onSave }: { dirty: boolean; saving: boolean; onDiscard: () => void; onSave: () => void }) {
    if (!dirty) return <span className="text-muted-foreground">All changes saved</span>;

    return (
        <>
            <span className="text-muted-foreground">Unsaved changes</span>
            <Button size="sm" variant="outline" onClick={onDiscard} disabled={saving}>
                Discard
            </Button>
            <Button size="sm" onClick={onSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
            </Button>
        </>
    );
}

export function SetCard({
    title,
    note,
    children,
    className,
}: {
    title: React.ReactNode;
    note?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={cn('flex max-w-[760px] flex-col gap-2 rounded-[10px] border bg-card px-4 py-3.5', className)}>
            <div className="mb-1 flex flex-col gap-0.5">
                <b className="text-[14px] font-semibold">{title}</b>
                {note && <span className="text-[12.5px] text-muted-foreground">{note}</span>}
            </div>
            {children}
        </section>
    );
}

export function WarnBox({ children, className }: { children: React.ReactNode; className?: string }) {
    return (
        <div role="alert" className={cn('max-w-[760px] rounded-lg border border-warn/40 bg-warn-bg px-3 py-2 text-[13px]', className)}>
            {children}
        </div>
    );
}

/**
 * The ⋮⋮ handle: drag it to reorder, or focus it and press the up and down arrow keys.
 * `index` is the row's place in the list the parent reorders.
 */
export function Grip({ index, label, onMove }: { index: number; label: string; onMove: (from: number, to: number) => void }) {
    return (
        <span
            role="button"
            tabIndex={0}
            draggable
            aria-label={`Reorder ${label}. Use the arrow keys.`}
            title="Drag to reorder"
            onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', String(index));
                e.dataTransfer.effectAllowed = 'move';
            }}
            onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    onMove(index, index + (e.key === 'ArrowUp' ? -1 : 1));
                }
            }}
            className="cursor-grab rounded px-1 py-0.5 text-[14px] tracking-[-2px] text-muted-foreground select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-info"
        >
            ⋮⋮
        </span>
    );
}

export const Lock = () => (
    <span className="px-1 text-muted-foreground/70" title="Fixed">
        <LockIcon className="size-3.5" aria-hidden />
    </span>
);

/** Drop target props for a row that a Grip can be dropped on. */
export function dropTarget(index: number, onMove: (from: number, to: number) => void) {
    return {
        onDragOver: (e: React.DragEvent<HTMLElement>) => {
            e.preventDefault();
            e.currentTarget.dataset.over = '1';
        },
        onDragLeave: (e: React.DragEvent<HTMLElement>) => {
            delete e.currentTarget.dataset.over;
        },
        onDrop: (e: React.DragEvent<HTMLElement>) => {
            e.preventDefault();
            delete e.currentTarget.dataset.over;
            const from = Number(e.dataTransfer.getData('text/plain'));
            if (!Number.isNaN(from) && from !== index) onMove(from, index);
        },
    };
}

/** A stage or reason row: bordered, with an inline name field that only shows its border on hover/focus. */
export const rowCls =
    'flex items-center gap-2.5 rounded-lg border bg-card px-2 py-1.5 data-[over]:border-primary data-[over]:shadow-[0_0_0_2px_rgba(169,227,36,.4)]';
export const inlineInput =
    'min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-[14px] font-medium outline-none hover:border-border focus:border-border focus:bg-card';
