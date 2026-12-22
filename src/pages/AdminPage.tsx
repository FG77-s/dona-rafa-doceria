import { useState } from 'react';
import { isAdmin, signOutAdmin } from '../lib/auth';
import { registerPurchase, type PurchaseResult } from '../lib/api';
import { navigate } from '../lib/router';
import QrScanner from '../components/QrScanner';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [qrToken, setQrToken] = useState('');
  const [scannedQrToken, setScannedQrToken] = useState<string | null>(null);
  const [amountCents, setAmountCents] = useState<number>(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(crypto.randomUUID());
  const [result, setResult] = useState<PurchaseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function checkAuth() {
    setAuthed(await isAdmin());
  }

  async function handleLogin() {
    const email = window.prompt('E-mail do administrador:');
    const password = window.prompt('Senha do administrador:');
    if (!email || !password) return;
    const { signInAdmin } = await import('../lib/auth');
    try {
      await signInAdmin(email, password);
      setAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no login.');
    }
  }

  async function handleLogout() {
    await signOutAdmin();
    setAuthed(false);
    setResult(null);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    const token = qrToken.trim() || (scannedQrToken ?? '');
    if (!uuidRegex.test(token)) {
      setError('QR Code inválido. Informe o UUID do cartão.');
      return;
    }
    const amount = Number(amountCents);
    if (!amount || amount <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerPurchase({
        qrToken: token,
        amountCents: amount,
        idempotencyKey: idempotencyKey.trim() || crypto.randomUUID(),
      });
      setResult(res);
      setQrToken('');
      setScannedQrToken(null);
      setAmountCents(0);
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao registrar compra.');
    } finally {
      setSubmitting(false);
    }
  }

  if (authed === null) {
    checkAuth();
    return null;
  }
  if (!authed) {
    return (
      <div className="page">
        <div className="shell">
          <div className="brand">
            <h1>Dona Rafa Doceria</h1>
            <p>Painel do administrador</p>
          </div>
          <div className="card center">
            <h2>Acesso restrito</h2>
            <p className="sub">Faça login para registrar compras via QR Code.</p>
            <button className="btn" type="button" onClick={handleLogin}>
              Fazer login
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="shell">
        <div className="brand">
          <h1>Dona Rafa Doceria</h1>
          <p>Painel do administrador</p>
        </div>

        <div className="top-links">
          <button className="btn ghost" type="button" onClick={handleLogout}>
            Sair
          </button>
          <a href="/">Voltar ao cadastro de cliente</a>
        </div>

        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}

        <div className="card">
          <h2>Registrar compra via QR Code</h2>
          <p className="sub">
            Escaneie o QR Code do cartão do cliente e informe o valor da compra. Pontos são acumulados
            automaticamente.
          </p>

          <form onSubmit={handleSubmit} noValidate>
            <Field label="Token do QR Code (UUID)">
              <input
                type="text"
                name="qr_token"
                placeholder="Ex: 52998224-7254-4247-8247-250000000000"
                value={qrToken || (scannedQrToken ?? '')}
                onChange={(e) => {
                  setQrToken(e.target.value);
                  setScannedQrToken(null);
                }}
              />
              <p className="muted">Conteúdo do QR Code impresso no cartão do cliente.</p>
            </Field>

            <QrScanner
              onScan={(value) => {
                const uuid = value.replace(/^donarafa:\/\/card\//i, '');
                setQrToken(uuid);
                setScannedQrToken(uuid);
              }}
            />

            <Field label="Valor da compra (R$)">
              <input
                type="number"
                name="amount"
                step="0.01"
                min="0.01"
                placeholder="Ex: 50,00"
                value={amountCents ? (amountCents / 100).toFixed(2) : ''}
                onChange={(e) => {
                  const parsed = Number(e.target.value.replace(',', '.'));
                  setAmountCents(Number.isFinite(parsed) ? Math.round(parsed * 100) : 0);
                }}
              />
              <p className="muted">1 ponto a cada R$ 5,00 (regra configurada no banco).</p>
            </Field>

            <Field label="Chave de idempotência">
              <input
                type="text"
                name="idempotency"
                placeholder="gerada automaticamente"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                readOnly
              />
              <p className="muted">Evita registro duplicado se o mesmo QR for escaneado duas vezes.</p>
            </Field>

            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? 'Registrando…' : 'Registrar compra'}
            </button>
          </form>
        </div>

        {result && (
          <div className="card">
            <h2>Compra registrada</h2>
            <div className="kv">
              <span>Cliente</span>
              <span>{result.customer_id}</span>
            </div>
            <div className="kv">
              <span>Valor</span>
              <span>R$ {(result.amount_cents / 100).toFixed(2)}</span>
            </div>
            <div className="kv">
              <span>Pontos ganhos</span>
              <span>{result.points_awarded}</span>
            </div>
            <div className="kv">
              <span>Saldo atual</span>
              <span>{result.points_balance} pontos</span>
            </div>
            {result.already_registered && (
              <p className="muted">Esta compra já havia sido registrada (chave de idempotência repetida).</p>
            )}
            <button className="btn ghost" type="button" onClick={() => setResult(null)}>
              Nova compra
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="field" style={{ marginBottom: '1rem' }}>
      <label>{label}</label>
      {children}
    </div>
  );
}
