import { useState } from 'react';
import { signInAdmin } from '../lib/auth';
import { navigate } from '../lib/router';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInAdmin(email, password);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao fazer login. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <div className="shell">
        <div className="brand">
          <h1>Dona Rafa Doceria</h1>
          <p>Área do administrador</p>
        </div>

        <form className="card" onSubmit={handleSubmit} noValidate>
          <h2>Login</h2>
          <p className="sub">Acesso restrito à equipe da doceria.</p>

          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}

          <Field label="E-mail" error={Boolean(error)}>
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="admin@donarafa.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>

          <Field label="Senha" error={Boolean(error)}>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>

          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <div className="top-links center">
          <a href="/">Voltar ao cadastro de cliente</a>
        </div>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: boolean; children: React.ReactNode }) {
  return (
    <div className={`field${error ? ' invalid' : ''}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}
