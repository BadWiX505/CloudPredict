import { NavLink } from 'react-router-dom';
import { Cloud, X } from 'lucide-react';
import { NAV_ITEMS } from '../../lib/navigation';
import { cn } from '../../lib/cn';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {NAV_ITEMS.map(({ to, label, description, icon: Icon }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline-cyan-400',
                isActive
                  ? 'bg-navy-700 text-white shadow-inner ring-1 ring-cyan-400/30'
                  : 'text-slate-300 hover:bg-navy-800 hover:text-white',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon aria-hidden="true" className={cn('size-4.5 shrink-0', isActive ? 'text-cyan-300' : 'text-slate-400 group-hover:text-cyan-300')} />
                <span className="min-w-0">
                  <span className="block font-medium">{label}</span>
                  <span className="block truncate text-[11px] text-slate-400">{description}</span>
                </span>
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 text-navy-950 shadow">
        <Cloud aria-hidden="true" className="size-5" strokeWidth={2.5} />
      </div>
      <div>
        <p className="text-sm font-semibold text-white">CloudPredict</p>
        <p className="text-[11px] text-slate-400">Prévision CPU à +5 min</p>
      </div>
    </div>
  );
}

const FOOTER = (
  <p className="rounded-lg bg-navy-800/70 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
    Projet universitaire. VMs, mesures et décisions d'infrastructure <strong className="text-cyan-300">simulées</strong> : aucun
    provisionnement cloud réel.
  </p>
);

export function Sidebar({ open, onClose }: SidebarProps) {
  return (
    <>
      {/* Bureau */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-6 border-r border-navy-800 bg-navy-900 px-4 py-5 lg:flex">
        <Brand />
        <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto">
          <NavList />
        </nav>
        {FOOTER}
      </aside>

      {/* Mobile : tiroir */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de navigation">
          <div className="absolute inset-0 bg-slate-950/60" onClick={onClose} aria-hidden="true" />
          <aside className="relative flex h-full w-72 max-w-[85%] flex-col gap-6 bg-navy-900 px-4 py-5 shadow-xl">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={onClose} aria-label="Fermer le menu" className="rounded-lg p-2 text-slate-300 hover:bg-navy-800 hover:text-white">
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            <nav aria-label="Navigation principale (mobile)" className="flex-1 overflow-y-auto">
              <NavList onNavigate={onClose} />
            </nav>
            {FOOTER}
          </aside>
        </div>
      )}
    </>
  );
}
