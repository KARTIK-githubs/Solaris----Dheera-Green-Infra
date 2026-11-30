import { Calculator, ChartPie, LayoutDashboard, LifeBuoy, UsersRound, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const home = { label: 'Home', icon: LayoutDashboard, path: '/dashboard' };
const assess = { label: 'Assess', icon: Calculator, path: '/assessment' };
const support = { label: 'Support', icon: LifeBuoy, path: '/support' };

const customerNav = [home, assess, support];
const staffNav = [
  home, assess,
  { label: 'Optimise', icon: Zap, path: '/optimiser' },
  { label: 'Community', icon: UsersRound, path: '/community' },
  { label: 'Allocation', icon: ChartPie, path: '/credit-allocation' },
  support
];

export function BottomNav() {
  const { currentPath, navigateTo, workspaceMode } = useApp();
  const items = workspaceMode === 'employee' ? staffNav : customerNav;

  return <nav aria-label="Quick navigation" className="sol-bottom-nav md:hidden">
    <div className="mx-auto flex h-16 max-w-md items-center justify-around px-2">
      {items.map(({ label, icon: Icon, path }) => {
        const active = currentPath === path || currentPath.startsWith(path + '/');
        return <button type="button" key={path} aria-current={active ? 'page' : undefined}
          onClick={() => navigateTo(path)}
          className={'flex min-h-12 min-w-11 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] ' + (active
            ? 'bg-[var(--sol-tint)] font-semibold text-[var(--sol-green)]'
            : 'text-[var(--sol-muted)]')}>
          <Icon size={18} strokeWidth={1.85} aria-hidden="true" />
          <span>{label}</span>
        </button>;
      })}
    </div>
  </nav>;
}
