import { useEffect, useRef, type ReactNode } from 'react';

export function WorkspaceDialog({ labelledBy, onDismiss, busy = false, children }: {
  labelledBy: string; onDismiss: () => void; busy?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={dialog} className="sol-work-dialog" aria-labelledby={labelledBy}
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss(); }}>
    {children}
  </dialog>;
}
