'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Loader2Icon, PhoneIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { PHONE_HIDDEN_HINT } from '@/components/contacts/phone-hidden';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { newId } from '@/lib/id';
import { keys } from '@/lib/queries';

/** Must match ContactRequests::DEFAULT_BODY on the server (sent when the box is left empty). */
export const ASK_PHONE_DEFAULT = 'Could you share your phone number with us? Tap the button below.';

/**
 * Usernames: the customer's phone is hidden. Sends WhatsApp's "request contact info" message: the
 * agent writes the text; WhatsApp adds its own fixed "Share phone number" button. When the customer
 * taps it, their phone is saved on the contact (Phone source: "Customer shared it when asked") and a
 * timeline note is added. Free-form, so only while the 24-hour window is open.
 */
export function AskForPhone({ conversationId }: { conversationId: string }) {
    const qc = useQueryClient();
    const [open, setOpen] = useState(false);
    const [body, setBody] = useState(ASK_PHONE_DEFAULT);
    const [busy, setBusy] = useState(false);
    // One key per request: a double click or retry is stored once.
    const key = useRef<string | null>(null);

    const send = async () => {
        if (busy) return;
        setBusy(true);
        key.current ??= newId();
        try {
            await api(`conversations/${conversationId}/request-phone`, {
                method: 'POST',
                body: { body: body.trim() || null },
                headers: { 'Idempotency-Key': key.current },
            });
            key.current = null;
            toast.success('Asked for their phone number. It’s saved on the contact when they share it.');
            setOpen(false);
            setBody(ASK_PHONE_DEFAULT);
            void qc.invalidateQueries({ queryKey: keys.thread(conversationId) });
        } catch (e) {
            toast.error(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    if (!open)
        return (
            <div className="mb-2 flex items-center gap-2 rounded-md border bg-card px-3 py-1.5 text-[12.5px]">
                <PhoneIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    Phone hidden<span className="max-md:hidden"> · {PHONE_HIDDEN_HINT}</span>
                </span>
                <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => setOpen(true)}>
                    Ask for phone number
                </Button>
            </div>
        );

    return (
        <div className="mb-2 grid gap-2 rounded-md border bg-card p-3 text-[13px]" role="group" aria-label="Ask for phone number">
            <label className="grid gap-1">
                <span className="font-semibold">Message</span>
                <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    maxLength={1024}
                    rows={2}
                    className="resize-none rounded-md border bg-background px-2 py-1.5 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
                />
            </label>
            <div className="flex items-center gap-2">
                <span
                    className="inline-flex h-7 shrink-0 items-center rounded-md border border-dashed px-2.5 text-[12.5px] font-semibold text-info"
                    title="WhatsApp adds this button; its text can’t be changed"
                >
                    Share phone number
                </span>
                <span className="min-w-0 text-[12px] text-muted-foreground">Button added by WhatsApp · can’t be changed</span>
            </div>
            <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
                    Cancel
                </Button>
                <Button size="sm" onClick={() => void send()} disabled={busy}>
                    {busy && <Loader2Icon className="animate-spin" />}
                    Send
                </Button>
            </div>
        </div>
    );
}
