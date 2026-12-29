import { useState, type FormEvent } from 'react';
import { languagePath } from '../lib/languages';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import { ApiError } from '../lib/api';

export function LoginPage() {
  const { login, signedIn, language } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get('return_to') || languagePath(language, '/');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (signedIn) return <Navigate to={returnTo} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      await login(username, password);
      navigate(returnTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setErrors(err.fields);
        setFormError(err.message);
      } else {
        setFormError('Unable to log in. Check your connection and try again.');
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
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="text-sm text-base-content/70">
            Log in to continue reading and reviewing your vocabulary.
          </p>
        </div>

        <div className="rounded-2xl border border-base-300/70 bg-base-200/60 p-5 shadow-sm">
          <form id="login-form" onSubmit={onSubmit} className="space-y-4" noValidate>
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
              autoComplete="current-password"
              required
              value={password}
              onChange={setPassword}
              errors={errors.password}
            />
            {formError && (
              <p id="login-error" role="alert" className="mt-1.5 flex items-center gap-2 text-sm text-error">
                <Icon name="hero-exclamation-circle" className="size-5" />
                {formError}
              </p>
            )}
            <button type="submit" id="login-submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? 'Log in…' : 'Log in'}
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-base-content/70">
          New here?{' '}
          <Link to={languagePath(language, '/users/register')} className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AppShell>
  );
}

export function Field({
  id,
  name,
  type,
  label,
  value,
  onChange,
  errors,
  placeholder,
  autoComplete,
  required,
  disabled,
}: {
  id: string;
  name: string;
  type: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  errors?: string[];
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="fieldset mb-2">
      <label htmlFor={id}>
        <span className="label mb-1">{label}</span>
        <input
          type={type}
          name={name}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          className={`w-full input ${errors && errors.length ? 'input-error' : ''}`}
        />
      </label>
      {errors?.map((msg, i) => (
        <p key={i} className="mt-1.5 flex gap-2 items-center text-sm text-error">
          <Icon name="hero-exclamation-circle" className="size-5" />
          {msg}
        </p>
      ))}
    </div>
  );
}
