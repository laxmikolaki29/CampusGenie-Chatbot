import { Link } from 'react-router-dom';
import { ArrowLeft, Info, Menu, PanelLeftOpen, type LucideIcon } from 'lucide-react';

interface CollegeServicePageProps {
  title: string;
  description: string;
  icon: LucideIcon;
  onOpenMobileMenu: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
}

/**
 * Consistent placeholder page for College Services modules whose institutional
 * data/backend workflows are not yet connected. Displays NO fake functional data.
 */
export function CollegeServicePage({
  title,
  description,
  icon: Icon,
  onOpenMobileMenu,
  isSidebarCollapsed,
  onToggleSidebarCollapse,
}: CollegeServicePageProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 sm:px-5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        {isSidebarCollapsed && (
          <button
            type="button"
            onClick={onToggleSidebarCollapse}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink lg:flex"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <Icon className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-ink sm:text-[15px]">
            {title}
          </h1>
          <p className="hidden truncate text-[11px] text-ink-subtle sm:block">
            College Services
          </p>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center overflow-y-auto p-6">
        <section className="w-full max-w-lg rounded-2xl border border-border bg-surface-elevated p-7 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{description}</p>

          <div className="mt-5 flex items-start gap-2 rounded-xl border border-border bg-surface px-3.5 py-3 text-left text-xs text-ink-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              This service page is reserved and not yet connected to live college backend
              data. In the meantime, you can ask CampusGenie about uploaded official notices,
              handbooks, or documents in chat.
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Chat
            </Link>
            <Link
              to="/library"
              className="inline-flex items-center rounded-xl border border-border bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 hover:text-accent"
            >
              Open Document Library
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
