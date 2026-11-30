import { useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SolarisBrand } from './SolarisBrand';

export function Header({ subtitle = 'Solar workspace' }: { subtitle?: string }) {
  const { session, logOut, setIsSidebarOpen, backendError, clearBackendError, setIsAiModalOpen } = useApp();
  const [signingOut, setSigningOut] = useState(false);
  const userMenu = useRef<HTMLDetailsElement>(null);
  const initials = session?.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'S';
  const role = session?.role === 'admin' ? 'Administrator' : session?.role === 'employee' ? 'Employee' : 'Customer';

  async function signOut() {
    setSigningOut(true);
    await logOut();
    setSigningOut(false);
    if (userMenu.current) userMenu.current.open = false;
  }

  return <header className="sol-app-header">
    {backendError && <div className="sol-app-alert" role="alert">
      <p>{backendError}</p><button type="button" onClick={clearBackendError} className="sol-text-button">Dismiss</button>
    </div>}
    <div className="sol-wrap sol-app-header-inner">
      <div className="sol-app-head-left">
        <button type="button" className="sol-icon-button" aria-label="Open menu" onClick={() => setIsSidebarOpen(true)}><Menu size={21} aria-hidden="true" /></button>
        <SolarisBrand to="/dashboard" compact />
        <span className="sol-app-subtitle">{subtitle}</span>
      </div>
      <div className="sol-app-head-actions">
        <button type="button" aria-label="Open AI Assistant" className="sol-icon-button sol-header-assistant" onClick={() => setIsAiModalOpen(true)}>
          <Sparkles size={18} aria-hidden="true" /><span>Solar assistant</span>
        </button>
        <details className="sol-user-menu" ref={userMenu} onKeyDown={event => {
          if (event.key === 'Escape' && userMenu.current?.open) {
            userMenu.current.open = false;
            userMenu.current.querySelector('summary')?.focus();
          }
        }}>
          <summary aria-label="User menu" className="sol-icon-button"><span className="sol-user-initials" aria-hidden="true">{initials}</span><ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="sol-user-dropdown">
            <p className="font-bold break-words">{session?.name}</p>
            <p className="text-sm text-[var(--sol-muted)]">{role}</p>
            <button type="button" className="sol-button sol-button-outline w-full mt-2" disabled={signingOut} onClick={signOut}>
              <LogOut size={16} aria-hidden="true" /> {signingOut ? 'Signing out…' : 'Log out'}
            </button>
          </div>
        </details>
      </div>
    </div>
  </header>;
}
