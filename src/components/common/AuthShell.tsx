import type { ReactNode } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SolarisBrand } from './SolarisBrand';

interface AuthShellProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthShell({ eyebrow, title, subtitle, children, footer }: AuthShellProps) {
  const { navigateTo } = useApp();
  return <div className="sol-auth">
    <header className="sol-public-header">
      <div className="sol-wrap sol-public-nav">
        <SolarisBrand />
        <button type="button" className="sol-button sol-button-quiet" onClick={() => navigateTo('/')}>
          <ArrowLeft size={17} aria-hidden="true" /> Home
        </button>
      </div>
    </header>
    <div className="sol-wrap sol-auth-layout">
      <section className="sol-auth-card" aria-labelledby="auth-heading">
        <p className="sol-kicker"><span /> {eyebrow}</p>
        <h1 id="auth-heading">{title}</h1>
        <p className="sol-auth-intro">{subtitle}</p>
        {children}
        <div className="sol-auth-footer">{footer}</div>
        <p className="sol-auth-limitation">Email verification and self-service password recovery are currently unavailable.</p>
      </section>
      <aside className="sol-auth-visual">
        <img src="/solaris-rooftop.webp" width="1350" height="900" alt="" decoding="async" />
        <div>
          <ShieldCheck size={24} aria-hidden="true" />
          <h2>Pick up where you left off.</h2>
          <p>Keep your assessments, quotations and project updates together in your account.</p>
        </div>
      </aside>
    </div>
  </div>;
}
