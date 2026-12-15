import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Search,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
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
  noticeMessage?: string | null;
  onLoginSuccess: (session: AccessSession) => void;
  onRegisterPendenteAssociado?: (payload: {
    nome: string;
    apelido: string;
    telefone: string;
    posicao: Associado['posicao'];
  }) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  asModal?: boolean;
  onClose?: () => void;
}

export function AuthGate({
  associados,
  credenciaisAcesso = {},
  initialProfileHint,
  noticeMessage,
  onLoginSuccess,
  onRegisterPendenteAssociado,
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
        .filter(
          (a) =>
            a.status === 'ativo' &&
            a.aprovado !== false &&
            a.ehAssociadoOficial === true &&
            a.perfil !== 'visitante'
        )
        .slice()
        .sort((a, b) => (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')),
    [associados]
  );

  const [perfilSelecionado, setPerfilSelecionado] = useState<NivelAcesso>(
    initialProfileHint || (asModal ? 'associado' : 'visitante')
  );
  useEffect(() => {
    if (initialProfileHint) {
      setPerfilSelecionado(initialProfileHint);
    }
  }, [initialProfileHint]);
  const [diretoriaId, setDiretoriaId] = useState<string>(
    diretoriaIntegrantes[0]?.id || 'assoc-of-01'
  );
  const [associadoSelecionadoId, setAssociadoSelecionadoId] = useState<string>('');
  const [buscaAssociado, setBuscaAssociado] = useState<string>('');
  const [senha, setSenha] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  // Auto-cadastro pendente ("Não encontrei meu nome")
  const [showCadastroPendente, setShowCadastroPendente] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoApelido, setNovoApelido] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novaPosicao, setNovaPosicao] = useState<Associado['posicao']>('Linha');
  const [cadastroSending, setCadastroSending] = useState(false);
  const [cadastroFeedback, setCadastroFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const associadosFiltrados = useMemo(() => {
    const q = buscaAssociado
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return associadosParaSelecao;
    return associadosParaSelecao.filter((a) => {
      const n = (a.nome || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const ap = (a.apelido || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return n.includes(q) || ap.includes(q);
    });
  }, [associadosParaSelecao, buscaAssociado]);

  const associadoSelecionado = useMemo(
    () => associadosParaSelecao.find((a) => a.id === associadoSelecionadoId) || null,
    [associadosParaSelecao, associadoSelecionadoId]
  );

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
        setErro(
          serverRes.message ||
            'O servidor demorou a responder. Verifique a internet e tente de novo.'
        );
        return false;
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
      setErro(
        serverRes.message ||
          'O servidor demorou a responder. Verifique a internet e tente de novo.'
      );
      return false;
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
    if (loading) return;
    setErro('');

    if (perfilSelecionado === 'visitante') {
      onLoginSuccess({ tipo: 'visitante' });
      return;
    }

    if (perfilSelecionado === 'associado' && !associadoSelecionado) {
      setErro('Selecione seu nome na lista de associados antes de entrar.');
      return;
    }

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

      if (perfilSelecionado === 'associado' && associadoSelecionado) {
        const eff = getEffectiveCredential(associadoSelecionado);
        const ok = await verificarSenhaUnica(senha, eff.senhaHash);
        if (!ok) {
          setErro(
            eff.usaPadrao
              ? `Senha incorreta. Digite a senha padrão ${SENHA_PADRAO_UNICA} (de 9 a 1).`
              : `Senha pessoal incorreta para ${associadoSelecionado.apelido || associadoSelecionado.nome}.`
          );
          return;
        }
        onLoginSuccess({ tipo: 'associado', associadoId: associadoSelecionado.id });
        return;
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAcessoRapido = async (tipo: NivelAcesso, membroId?: string) => {
    if (loading) return;
    setErro('');
    setPerfilSelecionado(tipo);
    if (tipo === 'visitante') {
      onLoginSuccess({ tipo: 'visitante' });
      return;
    }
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

    if (tipo === 'associado') {
      if (!associadoSelecionado) {
        setErro('Selecione seu nome na lista de associados antes de entrar.');
        return;
      }
      const eff = getEffectiveCredential(associadoSelecionado);
      if (!eff.usaPadrao) {
        setSenha('');
        setErro(
          `${associadoSelecionado.apelido || associadoSelecionado.nome} usa senha pessoal. Digite-a no campo acima.`
        );
        return;
      }
      onLoginSuccess({ tipo: 'associado', associadoId: associadoSelecionado.id });
    }
  };

  const handleCadastrarPendente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRegisterPendenteAssociado) return;
    setCadastroFeedback(null);
    if (!novoNome.trim()) {
      setCadastroFeedback({ ok: false, message: 'Informe seu nome completo.' });
      return;
    }
    setCadastroSending(true);
    try {
      const res = await onRegisterPendenteAssociado({
        nome: novoNome.trim(),
        apelido: novoApelido.trim() || novoNome.trim(),
        telefone: novoTelefone.trim(),
        posicao: novaPosicao,
      });
      setCadastroFeedback(res);
      if (res.ok) {
        setNovoNome('');
        setNovoApelido('');
        setNovoTelefone('');
      }
    } finally {
      setCadastroSending(false);
    }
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
                  ? 'Entrar como Associado, Visitante ou Diretoria'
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

        {/* Aviso contextual (ex.: sessão antiga de associado sem ID) */}
        {noticeMessage && (
          <div className="p-3 rounded-2xl bg-[#A3E635]/15 border border-[#A3E635]/50 text-xs font-semibold text-[#D9F99D] flex items-center gap-2">
            <UserRound className="w-4 h-4 text-[#A3E635] shrink-0" />
            <span>{noticeMessage}</span>
          </div>
        )}

        {/* Seleção de perfil */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-300">
            Escolha seu perfil de acesso:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'visitante' as const,
                  title: 'Visitante',
                  desc: 'Campeonato e Calendário, sem login',
                  icon: Trophy,
                },
                {
                  id: 'associado' as const,
                  title: 'Associado',
                  desc: 'Meu perfil, presença, votação, Clube e meu Financeiro',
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
          {perfilSelecionado === 'visitante' ? (
            <>
              <Calendar className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
              <span>
                <strong>Visitante (sem senha):</strong> consulta pública de <strong>Campeonato</strong>,{' '}
                <strong>Calendário</strong> e <strong>Atualizações</strong>, sem dados pessoais ou financeiros.
              </span>
            </>
          ) : perfilSelecionado === 'associado' ? (
            <>
              <UserRound className="w-4 h-4 text-[#A3E635] shrink-0 mt-0.5" />
              <span>
                <strong>Associado identificado:</strong> acesse seu perfil, marque sua presença, vote como associado, consulte o Clube e veja apenas seu próprio Financeiro.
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

        {perfilSelecionado === 'visitante' ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onLoginSuccess({ tipo: 'visitante' })}
              className="w-full min-h-[46px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-extrabold text-sm cursor-pointer"
            >
              Entrar como Visitante (sem senha)
            </button>
          </div>
        ) : (
          <>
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

            {/* Seleção obrigatória de Associado ativo/aprovado com busca */}
            {perfilSelecionado === 'associado' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-300">
                    Selecione seu nome (obrigatório):
                  </label>
                  {onRegisterPendenteAssociado && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCadastroPendente((prev) => !prev);
                        setCadastroFeedback(null);
                      }}
                      className="text-[11px] font-bold text-[#A3E635] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{showCadastroPendente ? 'Voltar à lista' : 'Não encontrei meu nome'}</span>
                    </button>
                  )}
                </div>

                {showCadastroPendente && onRegisterPendenteAssociado ? (
                  <div className="p-3.5 rounded-2xl bg-[#071716]/90 border border-emerald-800/70 space-y-2.5">
                    <p className="text-[11px] font-bold text-[#A3E635]">
                      Solicitar cadastro como Associado
                    </p>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Envie seus dados para a Diretoria liberar seu acesso. Enquanto estiver pendente, você continua navegando como Visitante.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={novoNome}
                        onChange={(e) => setNovoNome(e.target.value)}
                        placeholder="Nome completo *"
                        className="min-h-[38px] px-3 rounded-xl border border-emerald-900/70 bg-[#0C2422] text-xs text-white"
                      />
                      <input
                        type="text"
                        value={novoApelido}
                        onChange={(e) => setNovoApelido(e.target.value)}
                        placeholder="Apelido no baba"
                        className="min-h-[38px] px-3 rounded-xl border border-emerald-900/70 bg-[#0C2422] text-xs text-white"
                      />
                      <input
                        type="tel"
                        value={novoTelefone}
                        onChange={(e) => setNovoTelefone(e.target.value)}
                        placeholder="WhatsApp (opcional)"
                        className="min-h-[38px] px-3 rounded-xl border border-emerald-900/70 bg-[#0C2422] text-xs text-white"
                      />
                      <select
                        value={novaPosicao}
                        onChange={(e) => setNovaPosicao(e.target.value as Associado['posicao'])}
                        className="min-h-[38px] px-3 rounded-xl border border-emerald-900/70 bg-[#0C2422] text-xs text-white"
                      >
                        <option value="Linha">Linha</option>
                        <option value="Goleiro">Goleiro</option>
                        <option value="Zagueiro">Zagueiro</option>
                        <option value="Lateral">Lateral</option>
                        <option value="Meio-campo">Meio-campo</option>
                        <option value="Atacante">Atacante</option>
                      </select>
                    </div>
                    {cadastroFeedback && (
                      <div
                        className={`p-2.5 rounded-xl text-[11px] font-semibold flex items-start gap-1.5 ${
                          cadastroFeedback.ok
                            ? 'bg-[#A3E635]/15 border border-[#A3E635]/40 text-[#A3E635]'
                            : 'bg-red-500/15 border border-red-500/40 text-red-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{cadastroFeedback.message}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={cadastroSending}
                      onClick={(e) => void handleCadastrarPendente(e)}
                      className="w-full min-h-[38px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold cursor-pointer"
                    >
                      {cadastroSending ? 'Enviando solicitação...' : 'Enviar para aprovação da Diretoria'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={buscaAssociado}
                        onChange={(e) => setBuscaAssociado(e.target.value)}
                        placeholder="Buscar seu nome ou apelido..."
                        className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-emerald-900/70 bg-[#071716] text-xs text-white placeholder:text-slate-500"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl border border-emerald-900/70 bg-[#071716] divide-y divide-emerald-900/40">
                      {associadosFiltrados.length === 0 ? (
                        <p className="p-3 text-xs text-slate-400 text-center">
                          Nenhum associado ativo encontrado com &ldquo;{buscaAssociado}&rdquo;.
                        </p>
                      ) : (
                        associadosFiltrados.map((assoc) => {
                          const selected = associadoSelecionadoId === assoc.id;
                          const eff = getEffectiveCredential(assoc);
                          return (
                            <button
                              key={assoc.id}
                              type="button"
                              onClick={() => {
                                setAssociadoSelecionadoId(assoc.id);
                                setErro('');
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#A3E635]/20 text-[#A3E635] font-bold'
                                  : 'text-slate-200 hover:bg-[#112E2B]'
                              }`}
                            >
                              <span className="truncate">
                                {assoc.nome}
                                {assoc.apelido && assoc.apelido !== assoc.nome
                                  ? ` (${assoc.apelido})`
                                  : ''}
                              </span>
                              <span className="text-[10px] shrink-0 text-slate-400">
                                {!eff.usaPadrao ? 'Senha pessoal' : assoc.ehGoleiro ? 'Goleiro' : 'Ativo'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    {associadoSelecionado && (
                      <p className="text-[11px] text-[#A3E635] font-semibold">
                        Selecionado: {associadoSelecionado.nome}
                        {associadoSelecionado.apelido &&
                        associadoSelecionado.apelido !== associadoSelecionado.nome
                          ? ` (${associadoSelecionado.apelido})`
                          : ''}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {erro && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-300 font-medium space-y-2">
                <p>{erro}</p>
                {perfilSelecionado === 'direcao' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      if (senha.trim()) {
                        void handleSubmit({ preventDefault: () => undefined } as React.FormEvent);
                      } else {
                        void handleAcessoRapido('direcao', diretoriaId);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-500/25 hover:bg-red-500/35 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Tentar novamente
                  </button>
                )}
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
                  Senha padrão única:{' '}
                  <strong className="font-mono text-[#A3E635]">987654321</strong> (sequência de 9 a 1).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-60"
                >
                  {loading
                    ? perfilSelecionado === 'direcao'
                      ? 'Validando no servidor...'
                      : 'Entrando...'
                    : 'Entrar no Sistema'}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleAcessoRapido(perfilSelecionado, diretoriaId)}
                  className="w-full min-h-[46px] rounded-xl bg-[#112E2B] hover:bg-emerald-900/70 border border-emerald-700/60 text-[#A3E635] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{loading && perfilSelecionado === 'direcao' ? 'Validando...' : 'Acesso rápido (9 a 1)'}</span>
                </button>
              </div>

              {asModal && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[40px] rounded-xl bg-transparent hover:bg-[#112E2B] border border-emerald-900/60 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Continuar apenas como Visitante (sem login)
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
