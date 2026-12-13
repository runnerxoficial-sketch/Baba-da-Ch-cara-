import { useEffect, useMemo, useState } from 'react';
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
  RotateCcw,
  UserRound,
  X,
} from 'lucide-react';
import {
  FIREBASE_CONSOLE_GUIDE,
  logoutFirebase,
} from '../firebase';
import { encerrarSessaoDiretoriaPinFirebase } from '../services/firestoreSync';
import {
  Associado,
  CredencialAcessoRegistro,
  FinanceiroConfig,
  NivelAcesso,
} from '../types/club';
import {
  DIRETORIA_IDS,
  hashSenhaCelular,
  isDefaultPasswordHash,
  SENHA_PADRAO_UNICA,
} from '../utils/phoneAuth';

interface AuthDirecaoModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  hasExplicitSession?: boolean;
  onOpenLoginModal?: () => void;
  currentUser: Associado | null;
  associados?: Associado[];
  credenciaisAcesso?: Record<string, CredencialAcessoRegistro>;
  isYuri?: boolean;
  financeiroConfig?: FinanceiroConfig;
  onUpdateFinanceiroConfig?: (patch: Partial<FinanceiroConfig>) => void;
  firebaseUser: User | null;
  isFirebaseAdmin?: boolean;
  onLogoutAccount: () => void;
  onUpdatePasswordHash: (associadoId: string, senhaHash: string) => void;
  onResetOrSetUserPassword?: (params: {
    associadoId: string;
    novaSenha?: string;
    resetToDefault?: boolean;
    senhaAtual?: string;
  }) => Promise<{ ok: boolean; message: string }>;
}

export function AuthDirecaoModal({
  open,
  onClose,
  nivelAcesso,
  hasExplicitSession = true,
  onOpenLoginModal,
  currentUser,
  associados = [],
  credenciaisAcesso = {},
  isYuri = false,
  financeiroConfig,
  onUpdateFinanceiroConfig,
  firebaseUser,
  onLogoutAccount,
  onUpdatePasswordHash,
  onResetOrSetUserPassword,
}: AuthDirecaoModalProps) {
  const [targetUserId, setTargetUserId] = useState<string>(currentUser?.id || 'assoc-of-01');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaSenha, setConfirmaSenha] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [copiedLink, setCopiedLink] = useState<string>('');

  const usuariosOrdenados = useMemo(() => {
    const baseList =
      associados.length > 0 ? associados : currentUser ? [currentUser] : [];
    const dirSet = new Set<string>(DIRETORIA_IDS);
    const diretoria = DIRETORIA_IDS.map((id) => baseList.find((a) => a.id === id)).filter(
      (a): a is Associado => Boolean(a)
    );
    const outros = baseList
      .filter((a) => !dirSet.has(a.id))
      .slice()
      .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR'));
    return [...diretoria, ...outros];
  }, [associados, currentUser]);

  useEffect(() => {
    if (open && currentUser?.id) {
      setTargetUserId(currentUser.id);
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmaSenha('');
      setMsg('');
      setErro('');
    }
  }, [open, currentUser?.id]);

  if (!open) return null;

  const isDiretoria = nivelAcesso === 'direcao';
  const effectiveTargetId = isDiretoria
    ? targetUserId || currentUser?.id || 'assoc-of-01'
    : currentUser?.id || '';
  const targetUser =
    usuariosOrdenados.find((a) => a.id === effectiveTargetId) || currentUser || null;
  const targetCred = effectiveTargetId ? credenciaisAcesso[effectiveTargetId] : undefined;
  const targetUsesDefault = targetCred
    ? targetCred.usaPadrao
    : isDefaultPasswordHash(targetUser?.senhaHash);

  const perfilLabel = !hasExplicitSession
    ? 'Consulta Livre (sem login)'
    : nivelAcesso === 'direcao'
    ? 'Diretoria / Súmula'
    : nivelAcesso === 'associado'
    ? 'Associado'
    : 'Convidado';

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !effectiveTargetId) return;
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
    if (!isDiretoria && !senhaAtual.trim()) {
      setErro(`Informe sua senha atual (padrão ${SENHA_PADRAO_UNICA}).`);
      return;
    }

    setSavingPassword(true);
    try {
      if (onResetOrSetUserPassword) {
        const res = await onResetOrSetUserPassword({
          associadoId: effectiveTargetId,
          novaSenha: novaSenha.trim(),
          senhaAtual: senhaAtual.trim() || undefined,
        });
        if (!res.ok) {
          setErro(res.message);
          return;
        }
        setSenhaAtual('');
        setNovaSenha('');
        setConfirmaSenha('');
        setMsg(res.message);
      } else {
        const hash = await hashSenhaCelular(novaSenha.trim());
        onUpdatePasswordHash(effectiveTargetId, hash);
        setNovaSenha('');
        setConfirmaSenha('');
        setMsg('Senha atualizada com sucesso!');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const handleResetToDefault = async () => {
    if (!currentUser || !effectiveTargetId) return;
    setErro('');
    setMsg('');
    if (!isDiretoria && !senhaAtual.trim()) {
      setErro('Informe sua senha atual antes de resetar para a senha padrão.');
      return;
    }

    setSavingPassword(true);
    try {
      if (onResetOrSetUserPassword) {
        const res = await onResetOrSetUserPassword({
          associadoId: effectiveTargetId,
          resetToDefault: true,
          senhaAtual: senhaAtual.trim() || undefined,
        });
        if (!res.ok) {
          setErro(res.message);
          return;
        }
        setSenhaAtual('');
        setNovaSenha('');
        setConfirmaSenha('');
        setMsg(res.message);
      } else {
        const hash = await hashSenhaCelular(SENHA_PADRAO_UNICA);
        onUpdatePasswordHash(effectiveTargetId, hash);
        setMsg(`Senha resetada para o padrão (${SENHA_PADRAO_UNICA}).`);
      }
    } finally {
      setSavingPassword(false);
    }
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
      await encerrarSessaoDiretoriaPinFirebase();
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
          )}

          {hasExplicitSession && currentUser && (isDiretoria || onResetOrSetUserPassword) && (
            <form
              onSubmit={handleChangePassword}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>
                    {isDiretoria
                      ? 'Resetar / Definir Senha (Diretoria e Associados)'
                      : `Minha Senha (${currentUser.apelido || currentUser.nome})`}
                  </span>
                </p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    targetUsesDefault
                      ? 'bg-slate-200 dark:bg-[#112E2B] text-slate-600 dark:text-slate-300'
                      : 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                  }`}
                >
                  {targetUsesDefault ? 'Padrão (987654321)' : 'Personalizada'}
                </span>
              </div>

              {isDiretoria && usuariosOrdenados.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Integrante / Associado
                  </label>
                  <select
                    value={effectiveTargetId}
                    onChange={(e) => {
                      setTargetUserId(e.target.value);
                      setErro('');
                      setMsg('');
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                  >
                    {usuariosOrdenados.map((u) => {
                      const isDir = DIRETORIA_IDS.includes(
                        u.id as (typeof DIRETORIA_IDS)[number]
                      );
                      return (
                        <option key={u.id} value={u.id}>
                          {isDir ? '[Diretoria] ' : ''}
                          {u.nome}
                          {u.apelido && u.apelido !== u.nome ? ` (${u.apelido})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {!isDiretoria && (
                <input
                  type="password"
                  value={senhaAtual}
                  onChange={(e) => setSenhaAtual(e.target.value)}
                  placeholder={`Senha atual (padrão ${SENHA_PADRAO_UNICA})`}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
              )}

              <input
                type="password"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Nova senha (mín. 4 caracteres)"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
              <input
                type="password"
                value={confirmaSenha}
                onChange={(e) => setConfirmaSenha(e.target.value)}
                placeholder="Confirmar nova senha"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="w-full min-h-[38px] rounded-xl bg-slate-900 dark:bg-[#112E2B] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingPassword ? 'Salvando...' : 'Definir nova senha'}
                </button>
                <button
                  type="button"
                  disabled={savingPassword}
                  onClick={handleResetToDefault}
                  className="w-full min-h-[38px] px-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Resetar ({SENHA_PADRAO_UNICA})</span>
                </button>
              </div>
            </form>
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
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-white">
                  Sincronização na Nuvem (Firestore)
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Sessão PIN verificada no Firestore
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Alterações em Súmulas, Tabela Oficial, Comissão Disciplinar e Financeiro são validadas pelo PIN em <code>config_seguranca/diretoria</code> e sincronizadas em tempo real com mesclagem automática.
              </p>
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
