'use client';

import * as React from 'react';

import { useStaggerOnce } from '@/hooks/use-stagger-once';
import { cn } from '@/lib/utils';

function Table({ className, ...props }: React.ComponentProps<'table'>) {
    return (
        <div data-slot="table-container" className="relative w-full overflow-x-auto">
            <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
        </div>
    );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
    return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />;
}

function TableBody({ className, children, ...props }: React.ComponentProps<'tbody'>) {
    // First load: the first rows rise in, once (never again on refetch or another page).
    const stagger = useStaggerOnce(React.Children.toArray(children).length > 0);

    return (
        <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', stagger, className)} {...props}>
            {children}
        </tbody>
    );
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
    return <tr data-slot="table-row" className={cn('border-b border-line-2 transition-colors hover:bg-muted/40', className)} {...props} />;
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                'h-10 px-4 text-left align-middle text-[12px] font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase',
                className,
            )}
            {...props}
        />
    );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
    return <td data-slot="table-cell" className={cn('px-4 py-3 align-middle', className)} {...props} />;
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow };
