import { useMemo, useState } from 'react';
import {
  Calendar,
  Eye,
  EyeOff,
  KeyRound,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { ativarSessaoDiretoriaPinFirebase } from '../services/firestoreSync';
import {
  DEFAULT_PASSWORD_HASH,
  DIRETORIA_IDS,
  hashSenhaCelular,
  isDefaultPasswordHash,
  SENHA_PADRAO_UNICA,
  verificarSenhaUnica,
} from '../utils/phoneAuth';
import { Associado, CredencialAcessoRegistro, NivelAcesso } from '../types/club';

export interface AccessSession {
  tipo: NivelAcesso;
  associadoId?: string;
}

interface AuthGateProps {
  associados: Associado[];
  credenciaisAcesso?: Record<string, CredencialAcessoRegistro>;
  initialProfileHint?: NivelAcesso | null;
  onLoginSuccess: (session: AccessSession) => void;
  asModal?: boolean;
  onClose?: () => void;
}

export function AuthGate({
  associados,
  credenciaisAcesso = {},
  initialProfileHint,
  onLoginSuccess,
  asModal = false,
  onClose,
}: AuthGateProps) {
  const diretoriaIntegrantes = useMemo(() => {
    const byId = new Map(associados.map((a) => [a.id, a]));
    return DIRETORIA_IDS.map((id) => byId.get(id)).filter(
      (a): a is Associado => Boolean(a)
    );
  }, [associados]);

  const associadosParaSelecao = useMemo(
    () =>
      associados
        .filter((a) => a.status === 'ativo' && a.aprovado !== false)
        .slice()
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')),
    [associados]
  );

  const [perfilSelecionado, setPerfilSelecionado] = useState<NivelAcesso>(
    initialProfileHint || (asModal ? 'direcao' : 'associado')
  );
  const [diretoriaId, setDiretoriaId] = useState<string>(
    diretoriaIntegrantes[0]?.id || 'assoc-of-01'
  );
  const [associadoSelecionadoId, setAssociadoSelecionadoId] = useState<string>('');
  const [senha, setSenha] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  const getEffectiveCredential = (membro?: Associado | null) => {
    if (!membro) {
      return { senhaHash: DEFAULT_PASSWORD_HASH, usaPadrao: true, fromServer: false };
    }
    const remote = credenciaisAcesso[membro.id];
    if (remote && remote.senhaHash) {
      return {
        senhaHash: remote.senhaHash,
        usaPadrao: remote.usaPadrao,
        fromServer: true,
      };
    }
    const localHash = membro.senhaHash || DEFAULT_PASSWORD_HASH;
    return {
      senhaHash: localHash,
      usaPadrao: isDefaultPasswordHash(localHash),
      fromServer: false,
    };
  };

  const authenticateDiretoriaWithPin = async (
    rawPin: string,
    membro: Associado
  ): Promise<boolean> => {
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const eff = getEffectiveCredential(membro);

    if (!eff.usaPadrao) {
      const localCustomOk = await verificarSenhaUnica(rawPin, eff.senhaHash);
      if (!localCustomOk) {
        setErro(
          `Senha pessoal incorreta para ${membro.apelido || membro.nome}. Peça à Diretoria para resetar para ${SENHA_PADRAO_UNICA} se necessário.`
        );
        return false;
      }
      if (online) {
        const serverRes = await ativarSessaoDiretoriaPinFirebase(rawPin, {
          associadoId: membro.id,
          senhaHash: eff.senhaHash,
          usaPadrao: false,
        });
        if (serverRes.ok) {
          return true;
        }
        if (serverRes.permissionDenied) {
          setErro(
            serverRes.message ||
              'Senha pessoal da Diretoria recusada pelo Firestore.'
          );
          return false;
        }
        if (serverRes.anonymousDisabled) {
          setErro(
            serverRes.message ||
              'Ative o login Anônimo no Firebase Authentication para validar o acesso da Diretoria.'
          );
          return false;
        }
      }
      return true;
    }

    if (online) {
      let serverRes = await ativarSessaoDiretoriaPinFirebase(rawPin);
      if (serverRes.ok) {
        return true;
      }
      if (serverRes.permissionDenied && eff.fromServer) {
        const typedHash = await hashSenhaCelular(rawPin);
        if (typedHash === eff.senhaHash) {
          serverRes = await ativarSessaoDiretoriaPinFirebase(rawPin, {
            associadoId: membro.id,
            senhaHash: eff.senhaHash,
            usaPadrao: false,
          });
          if (serverRes.ok) {
            return true;
          }
        }
      }
      if (serverRes.permissionDenied) {
        setErro(
          serverRes.message ||
            'PIN da Diretoria incorreto. Confira o PIN em config_seguranca/diretoria no Firebase Console.'
        );
        return false;
      }
      if (serverRes.anonymousDisabled) {
        setErro(
          serverRes.message ||
            'Ative o login Anônimo no Firebase Authentication para validar o PIN da Diretoria.'
        );
        return false;
      }
    }

    // Fallback offline apenas quando realmente sem internet
    const localOk = await verificarSenhaUnica(rawPin, eff.senhaHash);
    if (!localOk) {
      setErro(`Senha incorreta. A senha padrão única é ${SENHA_PADRAO_UNICA} (de 9 a 1).`);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    if (!senha.trim()) {
      setErro(`Informe a senha de acesso (padrão ${SENHA_PADRAO_UNICA} — de 9 a 1).`);
      return;
    }

    setLoading(true);
    try {
      if (perfilSelecionado === 'direcao') {
        const membro = diretoriaIntegrantes.find((m) => m.id === diretoriaId);
        if (!membro) {
          setErro('Selecione um integrante da Diretoria / Súmula.');
          return;
        }
        const ok = await authenticateDiretoriaWithPin(senha, membro);
        if (!ok) return;
        onLoginSuccess({ tipo: 'direcao', associadoId: membro.id });
        return;
      }

      if (perfilSelecionado === 'associado' && associadoSelecionadoId) {
        const assoc = associados.find((a) => a.id === associadoSelecionadoId);
        const eff = getEffectiveCredential(assoc);
        const ok = await verificarSenhaUnica(senha, eff.senhaHash);
        if (!ok) {
          setErro(
            eff.usaPadrao
              ? `Senha incorreta. Digite a senha padrão ${SENHA_PADRAO_UNICA} (de 9 a 1).`
              : `Senha pessoal incorreta para ${assoc?.apelido || assoc?.nome || 'este associado'}.`
          );
          return;
        }
        onLoginSuccess({ tipo: 'associado', associadoId: associadoSelecionadoId });
        return;
      }

      const ok = await verificarSenhaUnica(senha);
      if (!ok) {
        setErro(
          perfilSelecionado === 'associado'
            ? `Senha incorreta. Digite ${SENHA_PADRAO_UNICA} ou selecione seu nome se você definiu uma senha pessoal.`
            : `Senha incorreta. Digite a senha padrão ${SENHA_PADRAO_UNICA} (de 9 a 1).`
        );
        return;
      }
      onLoginSuccess({ tipo: perfilSelecionado });
    } finally {
      setLoading(false);
    }
  };

  const handleAcessoRapido = async (tipo: NivelAcesso, membroId?: string) => {
    setErro('');
    setPerfilSelecionado(tipo);
    if (membroId) setDiretoriaId(membroId);
    setSenha(SENHA_PADRAO_UNICA);

    if (tipo === 'direcao') {
      const targetId = membroId || diretoriaId;
      const membro = diretoriaIntegrantes.find((m) => m.id === targetId);
      if (!membro) return;
      const eff = getEffectiveCredential(membro);
      setLoading(true);
      try {
        if (!eff.usaPadrao) {
          setSenha('');
          setErro(
            `Informe a senha pessoal de ${membro.apelido || membro.nome} (ou peça para resetar para ${SENHA_PADRAO_UNICA}).`
          );
          return;
        }
        const ok = await authenticateDiretoriaWithPin(SENHA_PADRAO_UNICA, membro);
        if (!ok) return;
        onLoginSuccess({ tipo: 'direcao', associadoId: membro.id });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (tipo === 'associado' && associadoSelecionadoId) {
      const assoc = associados.find((a) => a.id === associadoSelecionadoId);
      const eff = getEffectiveCredential(assoc);
      if (!eff.usaPadrao) {
        setSenha('');
        setErro(
          `${assoc?.apelido || assoc?.nome || 'Este associado'} usa senha pessoal. Digite-a no campo acima.`
        );
        return;
      }
      onLoginSuccess({ tipo: 'associado', associadoId: associadoSelecionadoId });
      return;
    }

    onLoginSuccess({ tipo });
  };

  return (
    <div
      className={
        asModal
          ? 'fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto'
          : 'min-h-screen bg-[#071716] text-white flex items-center justify-center p-4'
      }
      role={asModal ? 'dialog' : undefined}
      aria-modal={asModal ? 'true' : undefined}
    >
      <div
        className={`w-full max-w-lg bg-[#0C2422] border border-emerald-900/70 p-5 sm:p-7 shadow-2xl space-y-5 text-white ${
          asModal ? 'rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto' : 'rounded-3xl'
        }`}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/icon.svg" alt="Baba da Chácara" className="w-12 h-12 rounded-2xl shrink-0" />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-extrabold tracking-tight text-white truncate">
                Baba da Chácara
              </h1>
              <p className="text-xs text-[#A3E635] font-semibold">
                {asModal
                  ? 'Entrar como Direção / Súmula ou Perfil'
                  : '12º Campeonato · Libertadores da América 2026'}
              </p>
            </div>
          </div>
          {asModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela de acesso"
              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-300 hover:bg-[#112E2B] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Seleção direta de perfil (sem cadastro de nome ou e-mail) */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-300">
            Escolha seu perfil de acesso (sem cadastro prévio):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'convidado' as const,
                  title: 'Convidado',
                  desc: 'Campeonato e Calendário',
                  icon: Trophy,
                },
                {
                  id: 'associado' as const,
                  title: 'Associado',
                  desc: 'Campeonato, Calendário e Clube',
                  icon: Users,
                },
                {
                  id: 'direcao' as const,
                  title: 'Diretoria / Súmula',
                  desc: 'Edição, Súmula e Gestão',
                  icon: Shield,
                },
              ] as const
            ).map((opt) => {
              const active = perfilSelecionado === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPerfilSelecionado(opt.id);
                    setErro('');
                  }}
                  className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer space-y-1 ${
                    active
                      ? 'bg-[#A3E635]/15 border-[#A3E635] text-white'
                      : 'bg-[#071716]/75 border-emerald-900/60 text-slate-300 hover:border-emerald-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#A3E635]' : 'text-slate-400'
                      }`}
                    />
                    <span className="font-display text-xs font-bold">{opt.title}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Resumo das permissões do perfil selecionado */}
        <div className="p-3 rounded-2xl bg-[#071716]/75 border border-emerald-900/50 text-[11px] text-slate-300 flex items-start gap-2">
          {perfilSelecionado === 'convidado' ? (
            <>
              <Calendar className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
              <span>
                <strong>Modo Convidado:</strong> acesso direto às abas{' '}
                <strong>Campeonato</strong> (classificação, jogos e elencos) e{' '}
                <strong>Calendário Anual</strong>. A área do Clube é restrita aos associados.
              </span>
            </>
          ) : perfilSelecionado === 'associado' ? (
            <>
              <UserRound className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
              <span>
                <strong>Modo Associado:</strong> acesso a <strong>Início</strong>,{' '}
                <strong>Campeonato</strong>, <strong>Calendário</strong>,{' '}
                <strong>Financeiro</strong> e <strong>Clube</strong> (consulta sem edição administrativa/súmula).
              </span>
            </>
          ) : (
            <>
              <UserCheck className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
              <span>
                <strong>Diretoria / Súmula:</strong> acesso exclusivo aos 6 integrantes autorizados
                para operar súmulas ao vivo, placares, calendário anual, clube e pagamentos.
              </span>
            </>
          )}
        </div>

        {/* Seleção dos 6 integrantes da Diretoria / Súmula */}
        {perfilSelecionado === 'direcao' && (
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-300">
              Selecione o integrante da Diretoria / Súmula:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {diretoriaIntegrantes.map((membro) => {
                const selected = diretoriaId === membro.id;
                const isMachucado = membro.statusClinico === 'afastado_machucado';
                const eff = getEffectiveCredential(membro);
                return (
                  <button
                    key={membro.id}
                    type="button"
                    onClick={() => {
                      setDiretoriaId(membro.id);
                      setErro('');
                    }}
                    className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#A3E635]/15 border-[#A3E635] text-white'
                        : 'bg-[#071716]/75 border-emerald-900/60 text-slate-300 hover:border-emerald-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-xs font-bold truncate">
                        {membro.nome}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {!eff.usaPadrao && (
                          <span className="px-1.5 py-0.5 rounded bg-[#A3E635]/20 text-[#A3E635] text-[9px] font-bold">
                            Senha pessoal
                          </span>
                        )}
                        {isMachucado && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[9px] font-bold">
                            Afastado / Machucado
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate">
                      {membro.id === 'assoc-of-23'
                        ? 'Diretoria / Súmula (Mismá / Linsmar)'
                        : membro.cargoDirecao || 'Diretoria / Súmula'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Seleção opcional de associado (obrigatória se definiu senha pessoal) */}
        {perfilSelecionado === 'associado' && associadosParaSelecao.length > 0 && (
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-300">
              Identificação do Associado (opcional; selecione se alterou a senha):
            </label>
            <select
              value={associadoSelecionadoId}
              onChange={(e) => {
                setAssociadoSelecionadoId(e.target.value);
                setErro('');
              }}
              className="w-full min-h-[42px] px-3 rounded-xl border border-emerald-900/70 bg-[#071716] text-xs text-white"
            >
              <option value="">Acesso geral de Associado (senha padrão {SENHA_PADRAO_UNICA})</option>
              {associadosParaSelecao.map((assoc) => {
                const eff = getEffectiveCredential(assoc);
                return (
                  <option key={assoc.id} value={assoc.id}>
                    {assoc.nome}
                    {assoc.apelido && assoc.apelido !== assoc.nome ? ` (${assoc.apelido})` : ''}
                    {!eff.usaPadrao ? ' — Senha pessoal' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {erro && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-300 font-medium">
            {erro}
          </div>
        )}

        {/* Formulário de senha padrão única (9 a 1) */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-[11px] font-semibold text-slate-300">
                Senha de Acesso
              </label>
              <button
                type="button"
                onClick={() => setSenha(SENHA_PADRAO_UNICA)}
                className="text-[11px] font-bold text-[#A3E635] hover:underline cursor-pointer"
              >
                Preencher senha padrão ({SENHA_PADRAO_UNICA})
              </button>
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type={showSenha ? 'text' : 'password'}
                inputMode="text"
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="Digite 987654321 ou sua senha pessoal"
                className="w-full min-h-[46px] pl-10 pr-11 rounded-xl border border-emerald-900/70 bg-[#071716] text-sm text-white placeholder:text-slate-500 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSenha(!showSenha)}
                aria-label="Mostrar ou ocultar senha"
                className="absolute right-2.5 top-2.5 w-8 h-8 rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                {showSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Senha padrão única para todos os perfis:{' '}
              <strong className="font-mono text-[#A3E635]">987654321</strong> (sequência de 9 a 1).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Entrando...' : 'Entrar no Sistema'}
            </button>
            <button
              type="button"
              onClick={() => handleAcessoRapido(perfilSelecionado, diretoriaId)}
              className="w-full min-h-[46px] rounded-xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-700/60 text-[#A3E635] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Acesso rápido (9 a 1)</span>
            </button>
          </div>

          {asModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[40px] rounded-xl bg-transparent hover:bg-[#112E2B] border border-emerald-900/60 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Continuar apenas visualizando (sem login)
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
