import { useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import {
  FIREBASE_CONSOLE_GUIDE,
  loginDirecaoGoogle,
  logoutFirebase,
} from '../firebase';
import { Associado, FinanceiroConfig, NivelAcesso } from '../types/club';
import { hashSenhaCelular, SENHA_PADRAO_UNICA } from '../utils/phoneAuth';

interface AuthDirecaoModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  hasExplicitSession?: boolean;
  onOpenLoginModal?: () => void;
  currentUser: Associado | null;
  isYuri?: boolean;
  financeiroConfig?: FinanceiroConfig;
  onUpdateFinanceiroConfig?: (patch: Partial<FinanceiroConfig>) => void;
  firebaseUser: User | null;
  isFirebaseAdmin: boolean;
  onLogoutAccount: () => void;
  onUpdatePasswordHash: (associadoId: string, senhaHash: string) => void;
}

export function AuthDirecaoModal({
  open,
  onClose,
  nivelAcesso,
  hasExplicitSession = true,
  onOpenLoginModal,
  currentUser,
  isYuri = false,
  financeiroConfig,
  onUpdateFinanceiroConfig,
  firebaseUser,
  isFirebaseAdmin,
  onLogoutAccount,
  onUpdatePasswordHash,
}: AuthDirecaoModalProps) {
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaSenha, setConfirmaSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [copiedLink, setCopiedLink] = useState<string>('');

  if (!open) return null;

  const isDiretoria = nivelAcesso === 'direcao';
  const perfilLabel = !hasExplicitSession
    ? 'Consulta Livre (sem login)'
    : nivelAcesso === 'direcao'
    ? 'Diretoria / Súmula'
    : nivelAcesso === 'associado'
    ? 'Associado'
    : 'Convidado';

  const handleGoogle = async () => {
    if (!isDiretoria) return;
    setLoading(true);
    setErro('');
    setMsg('');
    try {
      const user = await loginDirecaoGoogle();
      setMsg(
        user
          ? 'Nuvem Firebase conectada com sucesso!'
          : 'Redirecionando para o login Google neste navegador…'
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível conectar ao Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErro('');
    setMsg('');
    if (novaSenha.trim().length < 4) {
      setErro('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (novaSenha.trim() !== confirmaSenha.trim()) {
      setErro('As senhas digitadas não coincidem.');
      return;
    }
    const hash = await hashSenhaCelular(novaSenha.trim());
    onUpdatePasswordHash(currentUser.id, hash);
    setNovaSenha('');
    setConfirmaSenha('');
    setMsg('Senha atualizada com sucesso!');
  };

  const handleCopyQuickLink = async (perfil: 'convidado' | 'associado' | 'diretoria') => {
    const url = `${window.location.origin}/?perfil=${perfil}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(perfil);
      setTimeout(() => setCopiedLink(''), 2000);
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    try {
      if (firebaseUser) await logoutFirebase();
    } catch {
      // ignore
    }
    onClose();
    onLogoutAccount();
  };

  const showCaixaEGastos = Boolean(financeiroConfig?.mostrarCaixaEGastos);
  const showRecebimentos = Boolean(financeiroConfig?.mostrarRecebimentos);
  const showNomes = Boolean(financeiroConfig?.mostrarNomes);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] flex items-center justify-center">
              <UserRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {isDiretoria ? 'Diretoria / Súmula' : 'Perfil de Acesso'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Senha padrão única: {SENHA_PADRAO_UNICA} (9 a 1)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {currentUser ? currentUser.nome : perfilLabel}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold">
                {perfilLabel}
              </span>
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {!hasExplicitSession
                ? 'Você está em visualização pública livre (somente leitura). Resultados, classificação, rodadas, calendário e regras ficam abertos para consulta sem login.'
                : nivelAcesso === 'convidado'
                ? 'Acesso limitado às abas Campeonato e Calendário.'
                : nivelAcesso === 'associado'
                ? 'Acesso às abas Início, Campeonato, Calendário, Financeiro (seus pagamentos) e Clube (somente leitura).'
                : 'Acesso completo à súmula, placares, calendário anual, clube e pagamentos.'}
            </p>
            {!hasExplicitSession && onOpenLoginModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLoginModal();
                }}
                className="w-full min-h-[42px] mt-2 px-4 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Entrar (Direção / Súmula ou Perfil)</span>
              </button>
            )}
          </div>

          {isYuri && financeiroConfig && onUpdateFinanceiroConfig && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/75 border border-slate-200 dark:border-emerald-900/60 space-y-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Transparência para associados
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Quem tiver o app poderá ver essas informações</span>
              </div>
              <div className="space-y-2">
                {(
                  [
                    {
                      key: 'mostrarCaixaEGastos' as const,
                      label: 'Mostrar saldo do caixa e gastos (sem nomes)',
                      checked: showCaixaEGastos,
                    },
                    {
                      key: 'mostrarRecebimentos' as const,
                      label: 'Mostrar total recebido e a receber (sem nomes)',
                      checked: showRecebimentos,
                    },
                    {
                      key: 'mostrarNomes' as const,
                      label: 'Mostrar nomes junto aos valores',
                      checked: showNomes,
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 cursor-pointer"
                  >
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.checked}
                      onClick={() =>
                        onUpdateFinanceiroConfig({ [item.key]: !item.checked })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                        item.checked ? 'bg-[#A3E635]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition ${
                          item.checked ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </label>
                ))}
              </div>
            </div>
          )}

          {isDiretoria && currentUser && (
            <>
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-white">
                  Links de Acesso Rápido (para compartilhar)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'convidado', label: 'Convidado' },
                      { id: 'associado', label: 'Associado' },
                      { id: 'diretoria', label: 'Diretoria' },
                    ] as const
                  ).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => handleCopyQuickLink(l.id)}
                      className="min-h-[36px] px-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {copiedLink === l.id ? (
                        <Check className="w-3 h-3 text-[#A3E635]" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                      )}
                      <span>{copiedLink === l.id ? 'Copiado' : l.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleChangePassword}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Alterar Senha Pessoal ({currentUser.apelido || currentUser.nome})</span>
                </p>
                <input
                  type="password"
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  placeholder="Nova senha (padrão é 987654321)"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  value={confirmaSenha}
                  onChange={(e) => setConfirmaSenha(e.target.value)}
                  placeholder="Confirmar nova senha"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="w-full min-h-[38px] rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-bold cursor-pointer"
                >
                  Salvar nova senha
                </button>
              </form>
            </>
          )}

          {erro && (
            <p className="text-xs font-medium text-red-500 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
              {erro}
            </p>
          )}
          {msg && (
            <p className="text-xs font-medium text-emerald-700 dark:text-[#A3E635] bg-[#A3E635]/10 border border-[#A3E635]/30 rounded-xl p-3">
              {msg}
            </p>
          )}

          {/* Sincronização na nuvem Firebase (visível para Diretoria) */}
          {isDiretoria && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-white">
                  Sincronização na Nuvem (Firebase)
                </span>
                {isFirebaseAdmin && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Conectado
                  </span>
                )}
              </div>
              {firebaseUser && !firebaseUser.isAnonymous && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Conta Google vinculada: <strong>{firebaseUser.email || 'Sem e-mail'}</strong>
                  {!isFirebaseAdmin && (
                    <span className="block text-amber-600 dark:text-amber-300 font-semibold mt-0.5">
                      Esta conta não possui permissão de Direção ou está sem e-mail verificado. Troque para o e-mail da Direção.
                    </span>
                  )}
                </p>
              )}
              {firebaseUser?.isAnonymous && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300 font-semibold">
                  Sessão anônima ativa no aparelho. Conecte sua conta Google da Direção para ver e sincronizar os votos.
                </p>
              )}
              {(!firebaseUser || firebaseUser.isAnonymous || !isFirebaseAdmin) && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogle}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Conectando...'
                      : firebaseUser && !firebaseUser.isAnonymous
                      ? 'Trocar para Conta Google da Direção'
                      : 'Conectar Google para Sync na Nuvem'}
                  </span>
                </button>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Projeto: <code>{FIREBASE_CONSOLE_GUIDE.projectId}</code>
              </p>
            </div>
          )}

          {hasExplicitSession && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[44px] rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-600 dark:text-red-300 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair (voltar à visualização livre)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
