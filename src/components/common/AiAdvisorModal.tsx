import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Sparkles, X } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useApp } from '../../context/AppContext';

type Props = { isOpen: boolean; onClose: () => void; defaultPrompt?: string };

const suggested = [
  { label: 'System sizing', prompt: 'How is rooftop system capacity estimated?' },
  { label: 'Payback assumptions', prompt: 'Which assumptions affect solar savings and payback?' },
  { label: 'Maintenance', prompt: 'How can I open a maintenance request for an installation?' }
];
const staffSuggestion = { label: 'Community budget', prompt: 'How does the community solver evaluate a capital shortfall?' };

export function AiAdvisorModal({ isOpen, onClose, defaultPrompt }: Props) {
  const { aiMessages, setAiMessages, session } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [prompt, setPrompt] = useState(defaultPrompt || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const time = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  useEffect(() => {
    if (defaultPrompt) setPrompt(previous => previous || defaultPrompt);
  }, [defaultPrompt]);

  useEffect(() => {
    if (isOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!isOpen && dialog.current?.open) dialog.current.close();
  }, [isOpen]);

  useEffect(() => {
    if (log.current && isOpen) log.current.scrollTop = log.current.scrollHeight;
  }, [isOpen, aiMessages, loading]);

  async function send(value: string) {
    const question = value.trim();
    if (!question || loading) return;
    setError('');
    setAiMessages(previous => [...previous, { role: 'user', content: question, timestamp: time() }]);
    setPrompt('');
    setLoading(true);
    const result = await apiClient.askAssistant(question);
    setLoading(false);
    if (!result.success || !result.data) {
      setError(result.error ?? 'The assistant is unavailable. The solar calculator still works.');
      setPrompt(question);
      return;
    }
    const { reply, isLiveModel, fallbackReason } = result.data;
    setAiMessages(previous => [...previous, { role: 'assistant', content: reply, isLiveModel, fallbackReason, timestamp: time() }]);
  }

  return <dialog className="sol-assistant" ref={dialog} onClose={onClose} aria-labelledby="assistant-heading">
    <div className="sol-assistant-layout">
      <header className="sol-assistant-header">
        <span className="sol-feature-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <div className="min-w-0"><h2 id="assistant-heading">Solar assistant</h2><p>Ask how the estimates and planning tools work.</p></div>
        <button type="button" className="sol-icon-button ml-auto" onClick={onClose} aria-label="Close Advisory"><X size={20} aria-hidden="true" /></button>
      </header>
      <p className="sol-assistant-note">Advice is illustrative. For project-specific numbers, open a financial scenario and choose “Explain this scenario.”</p>
      <div className="sol-assistant-questions">
        {(session?.role === 'customer' ? suggested : [...suggested, staffSuggestion]).map(({ label, prompt }) =>
          <button className="sol-button sol-button-outline" type="button" key={label} onClick={() => void send(prompt)} disabled={loading}>{label}</button>)}
      </div>
      <div className="sol-assistant-log" role="log" aria-label="Assistant conversation" ref={log} tabIndex={0}>
        {aiMessages.map((message, index) => <article className={'sol-message ' + (message.role === 'user' ? 'sol-message-user' : '')} key={index}>
          <header><span>{message.role === 'user' ? 'You' : 'Solaris'}</span>
            {message.role === 'assistant' && message.isLiveModel !== undefined && <span>{message.isLiveModel ? 'AI-assisted' : 'Rule-based guidance'}</span>}
            <span>{message.timestamp}</span></header>
          <p>{message.content}</p>
        </article>)}
        {loading && <p role="status">Preparing a response…</p>}
      </div>
      {error && <p className="sol-form-error mx-3" role="alert">{error}</p>}
      <form className="sol-assistant-form" onSubmit={event => { event.preventDefault(); void send(prompt); }}>
        <input aria-label="Your question" type="text" className="sol-field" placeholder="Ask about solar planning…" value={prompt}
          onChange={event => setPrompt(event.target.value)} maxLength={2000} disabled={loading} />
        <button type="submit" className="sol-button sol-button-primary" disabled={loading || !prompt.trim()}><ArrowUp size={17} aria-hidden="true" /> Send</button>
      </form>
    </div>
  </dialog>;
}
