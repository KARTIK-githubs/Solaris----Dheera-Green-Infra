import React, { useState } from 'react';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { AuthShell } from '../components/common/AuthShell';
import { useApp } from '../context/AppContext';

export const SignupPage: React.FC = () => {
  const { signUp, navigateTo, capabilities } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [invite, setInvite] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    const result = await signUp(name, email, password, capabilities.inviteRequired ? invite.trim() : undefined);
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error || 'Unable to create your account.');
      return;
    }
    // Redirect to onboarding after successful signup
    navigateTo('/onboarding');
  };

  return (
    <AuthShell
      eyebrow="Get started"
      title="Create your Solaris account"
      subtitle="Save an assessment and follow your project from enquiry through installation."
      footer={
        <span>
          Already have an account?{' '}
          <button
            onClick={() => navigateTo('/login')}
            className="sol-text-button"
          >
            Log in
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
          <label htmlFor="signup-name" className="sol-field-label">
            Full name
          </label>
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Your full name"
            className="sol-field"
          />
        </div>

        <div>
          <label htmlFor="signup-email" className="sol-field-label">
            Email address
          </label>
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="sol-field"
          />
        </div>

        {capabilities.inviteRequired && <label className="sol-field-label">
          Customer invitation code
          <input className="sol-field" name="invite" value={invite} onChange={event => setInvite(event.target.value)} required
            autoComplete="off" spellCheck={false} maxLength={48} />
        </label>}

        <div>
          <label htmlFor="signup-password" className="sol-field-label">
            Password
          </label>
          <div className="relative">
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              minLength={8}
              maxLength={256}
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

        <div>
          <label htmlFor="signup-confirm-password" className="sol-field-label">
            Confirm password
          </label>
          <input
            id="signup-confirm-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Re-enter your password"
            className="sol-field"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="sol-button sol-button-primary w-full"
        >
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
};
