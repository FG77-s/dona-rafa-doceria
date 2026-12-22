import { useState } from 'react';
import { isAdmin, signOutAdmin } from '../lib/auth';
import {
  registerPurchase,
  redeemReward,
  fetchActiveRewards,
  fetchCustomer,
  fetchCustomerHistory,
  type PurchaseResult,
  type CustomerSummary,
  type RedemptionResult,
} from '../lib/api';
import { navigate } from '../lib/router';
import QrScanner from '../components/QrScanner';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type View = 'purchase' | 'history';

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [qrToken, setQrToken] = useState('');
  const [scannedQrToken, setScannedQrToken] = useState<string | null>(null);
  const [amountCents, setAmountCents] = useState<number>(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(crypto.randomUUID());
  const [purchaseResult, setPurchaseResult] = useState<PurchaseResult | null>(null);
  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [history, setHistory] = useState<
    Array<{
      kind: string;
      at: string;
      points: number;
      amount_cents: number | null;
      status: string | null;
    }>
  >([]);
  const [rewards, setRewards] = useState<
    Array<{ id: string; name: string; description: string | null; points_cost: number }>
  >([]);
  const [redemptionResult, setRedemptionResult] = useState<RedemptionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState<View>('purchase');

  async function checkAuth() {
    setAuthed(await isAdmin());
    try {
      setRewards(await fetchActiveRewards());
    } catch {
      // recompensas opcionais; falha silenciosa
    }
  }

  async function handleLogin() {
    const email = window.prompt('E-mail do administrador:');
    const password = window.prompt('Senha do administrador:');
    if (!email || !password) return;
    const { signInAdmin } = await import('../lib/auth');
    try {
      await signInAdmin(email, password);
      setAuthed(true);
      try {
        setRewards(await fetchActiveRewards());
      } catch {
        // recompensas opcionais
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no login.');
    }
  }

  async function handleLogout() {
    await signOutAdmin();
    setAuthed(false);
    setCustomer(null);
    setPurchaseResult(null);
    setRedemptionResult(null);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPurchaseResult(null);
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
      setPurchaseResult(res);
      setCustomer(await fetchCustomer(res.customer_id));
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

  async function handleLookup() {
    setError(null);
    setCustomer(null);
    setHistory([]);
    const token = qrToken.trim() || (scannedQrToken ?? '');
    if (!uuidRegex.test(token)) {
      setError('QR Code inválido. Informe o UUID do cartão.');
      return;
    }
    try {
      setCustomer(await fetchCustomer(token));
      setQrToken(token);
      setScannedQrToken(token);
      setHistory(await fetchCustomerHistory(token).then((r) => r.entries));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cliente não encontrado.');
    }
  }

  async function handleRedeem(rewardId: string, pointsCost: number) {
    setError(null);
    setRedemptionResult(null);
    if (!customer) {
      setError('Informe o cartão do cliente primeiro.');
      return;
    }
    if (customer.points_balance < pointsCost) {
      setError('Saldo insuficiente para resgatar esta recompensa.');
      return;
    }
    try {
      const res = await redeemReward({
        qrToken: customer.card.qr_token,
        rewardId,
        idempotencyKey: crypto.randomUUID(),
      });
      setRedemptionResult(res);
      setCustomer({ ...customer, points_balance: res.points_balance });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao resgatar recompensa.');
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
            <p className="sub">Faça login para registrar compras e resgatar recompensas.</p>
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
                  setCustomer(null);
                }}
              />
              <p className="muted">Conteúdo do QR Code impresso no cartão do cliente.</p>
            </Field>

            <QrScanner
              onScan={(value) => {
                const uuid = value.replace(/^donarafa:\/\/\/card\//i, '').replace(/^donarafa:\/\//i, '');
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

        {purchaseResult && (
          <div className="card">
            <h2>Compra registrada</h2>
            <div className="kv">
              <span>Cliente</span>
              <span>{purchaseResult.customer_id}</span>
            </div>
            <div className="kv">
              <span>Valor</span>
              <span>R$ {(purchaseResult.amount_cents / 100).toFixed(2)}</span>
            </div>
            <div className="kv">
              <span>Pontos ganhos</span>
              <span>{purchaseResult.points_awarded}</span>
            </div>
            <div className="kv">
              <span>Saldo atual</span>
              <span>{purchaseResult.points_balance} pontos</span>
            </div>
            {purchaseResult.already_registered && (
              <p className="muted">Esta compra já havia sido registrada (chave de idempotência repetida).</p>
            )}
            <button className="btn ghost" type="button" onClick={() => setPurchaseResult(null)}>
              Nova compra
            </button>
          </div>
        )}

        {customer && (
          <div className="card">
            <h2>Saldo do cliente</h2>
            <div className="kv">
              <span>Nome</span>
              <span>{customer.full_name}</span>
            </div>
            <div className="kv">
              <span>CPF</span>
              <span>{customer.cpf}</span>
            </div>
            <div className="kv">
              <span>Saldo de pontos</span>
              <span>{customer.points_balance} pontos</span>
            </div>
            <div className="kv">
              <span>Cartão</span>
              <span>{customer.card.card_number}</span>
            </div>
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                setCustomer(null);
                setHistory([]);
                setQrToken('');
                setScannedQrToken(null);
              }}
            >
              Limpar consulta
            </button>
          </div>
        )}

        {history.length > 0 && (
          <div className="card">
            <h2>Histórico de movimentações</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border, #ccc)' }}>
                  <th style={{ padding: '0.5rem' }}>Data</th>
                  <th style={{ padding: '0.5rem' }}>Tipo</th>
                  <th style={{ padding: '0.5rem' }}>Pontos</th>
                  <th style={{ padding: '0.5rem' }}>Valor</th>
                  <th style={{ padding: '0.5rem' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--muted-border, #eee)' }}>
                    <td style={{ padding: '0.5rem' }}>{new Date(entry.at).toLocaleString('pt-BR')}</td>
                    <td style={{ padding: '0.5rem' }}>
                      {entry.kind === 'purchase'
                        ? 'Compra'
                        : entry.kind === 'redemption'
                          ? 'Resgate'
                          : entry.kind}
                    </td>
                    <td style={{ padding: '0.5rem' }}>{entry.points}</td>
                    <td style={{ padding: '0.5rem' }}>
                      {entry.amount_cents != null ? `R$ ${(entry.amount_cents / 100).toFixed(2)}` : '—'}
                    </td>
                    <td style={{ padding: '0.5rem' }}>{entry.status ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rewards.length > 0 && (
          <div className="card">
            <h2>Recompensas disponíveis</h2>
            <p className="sub">
              {customer
                ? `Saldo atual: ${customer.points_balance} pontos`
                : 'Informe o cartão do cliente para ver o saldo.'}
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {rewards.map((reward) => (
                <button
                  key={reward.id}
                  className="btn"
                  type="button"
                  disabled={!customer || customer.points_balance < reward.points_cost || !!redemptionResult}
                  onClick={() => handleRedeem(reward.id, reward.points_cost)}
                >
                  {reward.name} — {reward.points_cost} pts
                </button>
              ))}
            </div>
          </div>
        )}

        {redemptionResult && (
          <div className="card">
            <h2>Recompensa resgatada</h2>
            <div className="kv">
              <span>Pontos gastos</span>
              <span>{redemptionResult.points_spent}</span>
            </div>
            <div className="kv">
              <span>Saldo restante</span>
              <span>{redemptionResult.points_balance} pontos</span>
            </div>
            {redemptionResult.already_registered && (
              <p className="muted">Este resgate já havia sido processado (idempotência repetida).</p>
            )}
            <button className="btn ghost" type="button" onClick={() => setRedemptionResult(null)}>
              Novo resgate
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
