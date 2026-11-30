import { Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function SolarisBrand({ to = '/', compact = false }: { to?: '/' | '/dashboard'; compact?: boolean }) {
  const { navigateTo } = useApp();

  return <button className="sol-brand" type="button" onClick={() => navigateTo(to)} aria-label={to === '/' ? 'Solaris home' : 'Solaris workspace'}>
    <span className="sol-brand-icon"><Sun size={21} strokeWidth={1.65} aria-hidden="true" /></span>
    <span className="sol-brand-word">Solaris{!compact && <small>by Dheera Green Infra</small>}</span>
  </button>;
}
