import { useState, type FormEvent } from 'react';
import { languagePath } from '../lib/languages';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { ApiError } from '../lib/api';
import { Field } from './LoginPage';

export function RegisterPage() {
  const { register, signedIn, language } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (signedIn) return <Navigate to={languagePath(language, '/')} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      await register(username, password, confirm);
      navigate(languagePath(language, '/'), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setErrors(err.fields);
        setFormError(err.message);
      } else {
        setFormError('Unable to create your account. Check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell hideNav>
      <div className="mx-auto flex min-h-[70svh] w-full max-w-sm flex-col justify-center gap-6">
        <div className="space-y-2 text-center">
          <Brand id="auth-brand" size="lg" className="mx-auto" />
          <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
          <p className="text-sm text-base-content/70">
            Pick a username and password to save your reading progress and vocabulary.
          </p>
        </div>

        <div className="rounded-2xl border border-base-300/70 bg-base-200/60 p-5 shadow-sm">
          <form id="registration-form" onSubmit={onSubmit} className="space-y-4" noValidate>
            <Field
              id="user_username"
              name="user[username]"
              type="text"
              label="Username"
              autoComplete="username"
              placeholder="learner_01"
              required
              value={username}
              onChange={setUsername}
              errors={errors.username}
            />
            <Field
              id="user_password"
              name="user[password]"
              type="password"
              label="Password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              required
              value={password}
              onChange={setPassword}
              errors={errors.password}
            />
            <Field
              id="user_password_confirmation"
              name="user[password_confirmation]"
              type="password"
              label="Confirm password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={setConfirm}
              errors={errors.password_confirmation}
            />
            {formError && (
              <p id="registration-error" role="alert" className="mt-1.5 flex items-center gap-2 text-sm text-error">
                <Icon name="hero-exclamation-circle" className="size-5" />
                {formError}
              </p>
            )}
            <button
              type="submit"
              id="registration-submit"
              className="btn btn-primary w-full"
              disabled={submitting}
            >
              {submitting ? 'Create account…' : 'Create account'}
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-base-content/70">
          Already have an account?{' '}
          <Link to={languagePath(language, '/users/log-in')} className="font-medium text-primary hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
