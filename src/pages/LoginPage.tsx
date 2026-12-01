import React, { useState } from 'react';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { AuthShell } from '../components/common/AuthShell';
import { useApp } from '../context/AppContext';

export const LoginPage: React.FC = () => {
  const { logIn, navigateTo, capabilities } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    const result = await logIn(email, password);
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || 'Unable to log in.');
      return;
    }
    navigateTo('/dashboard');
  };

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Log in to Solaris"
      subtitle="Open your saved assessments, solar plans and project updates."
      footer={capabilities.registration &&
        <span>
          New to Solaris?{' '}
          <button
            onClick={() => navigateTo('/signup')}
            className="sol-text-button"
          >
            Create an account
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="sol-form-error" role="alert">
            <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="sol-field-label">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="sol-field"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="sol-field-label">
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="sol-field sol-field-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="sol-password-toggle" aria-pressed={showPassword}
            >
              <>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</>
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="sol-button sol-button-primary w-full"
        >
          {isSubmitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>
    </AuthShell>
  );
};
