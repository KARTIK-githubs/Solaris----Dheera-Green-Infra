import { useApp } from '../../context/AppContext';

export function SolarisBrand({ to = '/', compact = false }: { to?: '/' | '/dashboard'; compact?: boolean }) {
  const { navigateTo } = useApp();

  return <button className="sol-brand" type="button" onClick={() => navigateTo(to)} aria-label={to === '/' ? 'Solaris by Dheera Green Infra home' : 'Solaris by Dheera Green Infra workspace'}>
    <img className="sol-brand-icon" src="/dheera-logo.webp" width="41" height="41" alt="" />
    <span className="sol-brand-word">Solaris{!compact && <small>by Dheera Green Infra</small>}</span>
  </button>;
}
