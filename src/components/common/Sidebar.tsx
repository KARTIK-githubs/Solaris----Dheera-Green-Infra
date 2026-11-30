import { useEffect, useRef } from 'react';
import { Activity, Calculator, ChartNoAxesCombined, ChartPie, ClipboardCheck, FileText, Gavel, LayoutDashboard, LifeBuoy, PanelsTopLeft, Receipt, ShieldCheck, UsersRound, X, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SolarisBrand } from './SolarisBrand';

const customer = [
  { label: 'Workspace', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Rooftop assessment', path: '/assessment', icon: Calculator },
  { label: 'Support', path: '/support', icon: LifeBuoy },
  { label: 'Installation demonstration', path: '/installation', icon: PanelsTopLeft },
  { label: 'Generation demonstration', path: '/performance', icon: ChartNoAxesCombined },
  { label: 'Savings demonstration', path: '/savings', icon: Receipt },
  { label: 'Document demonstration', path: '/documents', icon: FileText }
];
const staff = [
  ...customer.slice(0, 2),
  { label: 'Regulatory checker', path: '/regulations', icon: Gavel },
  { label: 'Community solar', path: '/community', icon: UsersRound },
  { label: 'Community optimiser', path: '/optimiser', icon: Zap },
  { label: 'Credit allocation', path: '/credit-allocation', icon: ChartPie },
  { label: 'Monitoring demonstration', path: '/monitoring', icon: Activity },
  { label: 'Reports and export', path: '/reports', icon: FileText },
  { label: 'Service tickets', path: '/support', icon: ClipboardCheck },
  { label: 'Admin and audit console', path: '/admin', icon: ShieldCheck }
];

export function Sidebar() {
  const { currentPath, navigateTo, isSidebarOpen, setIsSidebarOpen, workspaceMode, setWorkspaceMode, session } = useApp();
  const drawer = useRef<HTMLDialogElement>(null);
  const canSwitch = session?.role === 'employee' || session?.role === 'admin';
  const routes = canSwitch && workspaceMode === 'employee' ? staff : customer;

  useEffect(() => {
    const dialog = drawer.current;
    if (isSidebarOpen && dialog && !dialog.open) dialog.showModal();
    if (!isSidebarOpen && dialog?.open) dialog.close();
  }, [isSidebarOpen]);

  function go(path: string) {
    setIsSidebarOpen(false);
    navigateTo(path);
  }

  return <dialog ref={drawer} className="sol-drawer" aria-label="Workspace navigation"
    onClose={() => setIsSidebarOpen(false)}
    onClick={event => { if (event.target === event.currentTarget) setIsSidebarOpen(false); }}>
    <div className="sol-drawer-body">
      <div className="flex items-center justify-between gap-4">
        <span onClick={() => setIsSidebarOpen(false)}><SolarisBrand to="/dashboard" /></span>
        <button type="button" className="sol-icon-button" aria-label="Close sidebar" onClick={() => setIsSidebarOpen(false)}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {canSwitch && <div className="sol-drawer-modes" aria-label="Workspace mode">
        <button type="button" aria-pressed={workspaceMode === 'employee'} onClick={() => {
          setWorkspaceMode('employee');
          if (['/installation', '/performance', '/savings', '/documents'].includes(currentPath)) go('/assessment');
        }}>Staff tools</button>
        <button type="button" aria-pressed={workspaceMode === 'customer'} onClick={() => {
          setWorkspaceMode('customer');
          if (staff.some(item => item.path === currentPath) && !customer.some(item => item.path === currentPath)) go('/dashboard');
        }}>Customer view</button>
      </div>}
      <nav aria-label="Workspace pages" className="sol-drawer-nav">
        {routes.filter(item => item.path !== '/admin' || session?.role === 'admin').map(item => {
          const Icon = item.icon;
          const active = currentPath === item.path || currentPath.startsWith(item.path + '/');
          return <button type="button" className="sol-drawer-link" aria-current={active ? 'page' : undefined} key={item.path} onClick={() => go(item.path)}>
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />{item.label}
          </button>;
        })}
      </nav>
    </div>
  </dialog>;
}
