import {
  Clapperboard,
  Clock,
  Cog,
  Home,
  Image as ImageIcon,
  Info,
  Layers,
  Mic,
  Music,
  RefreshCw,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { NavSection } from '../types/studio';
import { EduSwattLogo } from './EduSwattLogo';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  t: Translations;
}

const MAIN_ITEMS: Array<{ id: NavSection; icon: typeof Home }> = [
  { id: 'home', icon: Home },
  { id: 'image', icon: ImageIcon },
  { id: 'video', icon: Clapperboard },
  { id: 'audio', icon: Music },
  { id: 'transcription', icon: Mic },
  { id: 'converter', icon: RefreshCw },
  { id: 'batch', icon: Layers },
];

const SECONDARY_ITEMS: Array<{ id: NavSection; icon: typeof Home }> = [
  { id: 'history', icon: Clock },
  { id: 'settings', icon: Cog },
  { id: 'about', icon: Info },
];

export function Sidebar({ active, onSelect, t }: SidebarProps) {
  return (
    <aside
      aria-label="Navigation principale"
      className="flex h-full w-64 shrink-0 flex-col justify-between bg-gradient-to-b from-[#0C2963] via-[#09204F] to-[#061638] text-white select-none border-e border-white/10"
    >
      <div>
        {/* Brand Identity */}
        <button
          type="button"
          onClick={() => onSelect('home')}
          className="flex w-full flex-col items-center px-5 pt-6 pb-5 text-center transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <EduSwattLogo size={54} className="mb-2.5" />
          <span className="font-display text-xl font-bold tracking-tight text-white">EduSwatt</span>
          <span className="font-display text-lg font-bold tracking-tight text-[#FBBF24] -mt-1">Studio</span>
        </button>

        {/* Primary Modules */}
        <nav className="space-y-1 px-3">
          {MAIN_ITEMS.map(({ id, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  isActive
                    ? 'bg-[#0E7AFE] text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span className="truncate">{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="mx-4 my-3.5 border-t border-white/10" />

        {/* Secondary Management Views */}
        <nav className="space-y-1 px-3">
          {SECONDARY_ITEMS.map(({ id, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  isActive
                    ? 'bg-[#0E7AFE] text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span className="truncate">{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Slogan Footer */}
      <div className="px-5 py-5 text-center">
        <p className="font-display text-xs italic leading-relaxed text-slate-200/90">
          Apprenons
          <br />
          Comprenons
          <br />
          Réussirons
        </p>
        <svg
          className="mx-auto mt-2 h-2.5 w-36"
          viewBox="0 0 144 10"
          fill="none"
          aria-hidden="true"
        >
          <path d="M4 8C42 2 102 2 140 6" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    </aside>
  );
}
