'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import * as React from 'react';

import { useSlidingIndicator } from '@/hooks/use-sliding-indicator';
import { cn } from '@/lib/utils';

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
    return <TabsPrimitive.Root data-slot="tabs" className={cn('flex min-w-0 flex-col gap-4', className)} {...props} />;
}

function TabsList({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
    const { container: list, indicator: bar } = useSlidingIndicator('[data-slot="tabs-trigger"][data-state="active"]');

    // Never wider than the screen: on a phone the tabs scroll sideways inside the row, not the page.
    return (
        <TabsPrimitive.List
            ref={list}
            data-slot="tabs-list"
            className={cn(
                'group/tabs relative inline-flex w-fit max-w-full [scrollbar-width:none] items-center gap-1 overflow-x-auto overflow-y-hidden border-b',
                className,
            )}
            {...props}
        >
            {/* The underline slides between tabs (it replaces the active tab's own border once placed). */}
            <span
                ref={bar}
                aria-hidden
                className="pointer-events-none absolute top-0 left-0 opacity-0 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand-500 data-ready:transition-[transform,width] data-ready:duration-[180ms] data-ready:ease-[var(--ease-out)]"
            />
            {children}
        </TabsPrimitive.List>
    );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
    return (
        <TabsPrimitive.Trigger
            data-slot="tabs-trigger"
            className={cn(
                '-mb-px inline-flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 border-transparent px-3 py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
                'focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none data-[state=active]:border-brand-500 data-[state=active]:text-foreground group-data-[indicator]/tabs:data-[state=active]:border-transparent',
                className,
            )}
            {...props}
        />
    );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
    return <TabsPrimitive.Content data-slot="tabs-content" className={cn('data-[state=active]:animate-content-in outline-none', className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
