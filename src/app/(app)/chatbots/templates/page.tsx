'use client';

import '@/components/chatbots/flow-templates.css';

import { useState } from 'react';

import { Forbidden } from '@/components/app/page-header';
import { useSession } from '@/components/app/session';
import { categoryStyle, FT_DIALOG, FtIcon } from '@/components/chatbots/ft-icons';
import { TemplateGallery } from '@/components/chatbots/template-gallery';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { type FlowTemplate, useChatbotTemplates } from '@/lib/chatbots';
import { P } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const ALL = 'All';

/** Flow templates (approved design): ready-made customer journeys; “Use this” asks a few questions and builds a working draft. */
export default function ChatbotTemplatesPage() {
    const { can } = useSession();
    const allowed = can(P.ChatbotsView);
    const canManage = can(P.ChatbotsManage);
    const templates = useChatbotTemplates(allowed);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState(ALL);
    const [preview, setPreview] = useState<FlowTemplate | null>(null);
    const [using, setUsing] = useState<string | null>(null);
    if (!allowed) return <Forbidden />;

    const list = templates.data?.data ?? [];
    const categories = [ALL, ...new Set(list.map((t) => t.industry))];
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = list.filter((t) => {
        const text = [t.industry, t.name, t.description, ...t.steps, ...t.fields.map((f) => f.label)].join(' ').toLowerCase();

        return (category === ALL || category === t.industry) && words.every((w) => text.includes(w));
    });
    const use = (t: FlowTemplate) => {
        setPreview(null);
        setUsing(t.key);
    };

    return (
        <div className="ft">
            <header className="ft-intro">
                <h1>Flow templates</h1>
                <p>Ready-made customer journeys. Preview the whole conversation, answer a few questions, and a working draft is built from your answers.</p>
            </header>
            <div className="ft-toolbar">
                <label className="ft-search">
                    <FtIcon name="search" />
                    <input
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Search by business or goal"
                        aria-label="Search by business or goal"
                    />
                </label>
                <div className="ft-categories" role="group" aria-label="Business categories">
                    {categories.map((label) => {
                        const all = label === ALL;
                        const style = all ? { tone: 'all', icon: 'grid' as const, subtitle: '' } : categoryStyle(label);
                        const count = all ? list.length : list.filter((t) => t.industry === label).length;

                        return (
                            <button
                                key={label}
                                type="button"
                                className={`ft-tile tone-${style.tone}`}
                                aria-pressed={category === label}
                                onClick={() => setCategory(label)}
                            >
                                <span className="ft-cat-icon">
                                    <FtIcon name={style.icon} />
                                </span>
                                <span>
                                    <span className="ft-tile-title">
                                        <span>{label}</span>
                                        <span className="ft-pill">{count}</span>
                                    </span>
                                    {style.subtitle && <small className="ft-tile-subtitle">{style.subtitle}</small>}
                                </span>
                                {!all && (
                                    <span className="ft-chevron">
                                        <FtIcon name="right" />
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {templates.isLoading ? (
                <div className="ft-cards" aria-busy>
                    {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-[360px] rounded-[12px]" />
                    ))}
                </div>
            ) : (
                <div className="ft-cards" data-testid="templates">
                    {shown.map((t) => (
                        <TemplateCard key={t.key} t={t} canManage={canManage} onPreview={() => setPreview(t)} onUse={() => use(t)} />
                    ))}
                </div>
            )}
            <p className="sr-only" role="status">
                {templates.isLoading ? '' : `${shown.length} ${shown.length === 1 ? 'template' : 'templates'}`}
            </p>
            {!templates.isLoading && shown.length === 0 && <p className="ft-empty">No matching templates</p>}

            <Dialog open={preview !== null} onOpenChange={(o) => !o && setPreview(null)}>
                <DialogContent className={`${FT_DIALOG} ft-preview sm:max-w-[min(620px,calc(100%-24px))]`} showCloseButton={false}>
                    {preview && (
                        <>
                            <div className="ft-modal-header">
                                <div className="ft-preview-meta">
                                    <span className="ft-tag">{preview.industry}</span>
                                    <span className="ft-steps">
                                        <FtIcon name="flow" />
                                        {preview.steps.length} steps
                                    </span>
                                </div>
                                <DialogTitle className="ft-dialog-title">{preview.name}</DialogTitle>
                                <DialogClose className="ft-icon-btn" aria-label="Close">
                                    <FtIcon name="close" />
                                </DialogClose>
                            </div>
                            <div className="ft-preview-layout">
                                <div className="ft-preview-scroll">
                                    <DialogDescription className="ft-preview-copy">{preview.description}</DialogDescription>
                                    <ol className="ft-preview-steps">
                                        {preview.steps.map((s, i) => (
                                            <li key={i}>
                                                <span aria-hidden>{i + 1}</span>
                                                {s}
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                                <footer className="ft-preview-footer">
                                    <DialogClose className="ft-btn">Close</DialogClose>
                                    {canManage && <UseButton onClick={() => use(preview)} />}
                                </footer>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
            <TemplateGallery open={using !== null} onOpenChange={(o) => !o && setUsing(null)} initial={using} />
        </div>
    );
}

function UseButton({ onClick, name }: { onClick: () => void; name?: string }) {
    return (
        <button type="button" className="ft-btn primary" onClick={onClick} aria-label={name ? `Use ${name}` : undefined}>
            Use this
            <FtIcon name="arrow" />
        </button>
    );
}

function TemplateCard({ t, canManage, onPreview, onUse }: { t: FlowTemplate; canManage: boolean; onPreview: () => void; onUse: () => void }) {
    const style = categoryStyle(t.industry);
    const id = `ft-card-${t.key}`;
    const endpoints = [
        ['play', 'Starts with', t.steps[0] ?? '—'],
        ['check', 'Ends with', t.steps[t.steps.length - 1] ?? '—'],
    ] as const;

    return (
        <article
            className={cn('ft-card', `tone-${style.tone}`, t.recommended && 'is-featured')}
            aria-labelledby={id}
            // The whole card opens the preview, except its buttons, the “You set” fold and text being selected.
            onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('button, details') || window.getSelection()?.toString()) return;
                onPreview();
            }}
        >
            <div className="ft-card-top">
                <span className="ft-cat-icon">
                    <FtIcon name={style.icon} />
                </span>
                <div className="ft-class">
                    <span className="ft-tag">{t.industry}</span>
                    {t.recommended && <span className="ft-featured">Start here</span>}
                </div>
                <span className="ft-steps">
                    <FtIcon name="flow" />
                    {t.steps.length} steps
                </span>
            </div>
            <div className="ft-card-heading">
                <h2 id={id}>{t.name}</h2>
                <p className="ft-card-copy">{t.description}</p>
            </div>
            <dl className="ft-journey">
                {endpoints.map(([icon, label, value]) => (
                    <div key={label} className="ft-node">
                        <span className="ft-node-icon">
                            <FtIcon name={icon} />
                        </span>
                        <div>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    </div>
                ))}
            </dl>
            {t.fields.length > 0 ? (
                <details className="ft-setup">
                    <summary>
                        You set
                        <FtIcon name="down" />
                    </summary>
                    <p>{t.fields.map((f) => f.label).join(', ')}</p>
                </details>
            ) : (
                <div className="ft-setup-spacer" aria-hidden />
            )}
            <div className="ft-actions">
                <button type="button" className="ft-btn ghost" onClick={onPreview}>
                    <FtIcon name="eye" />
                    Preview the journey
                </button>
                {canManage && <UseButton onClick={onUse} name={t.name} />}
            </div>
        </article>
    );
}
