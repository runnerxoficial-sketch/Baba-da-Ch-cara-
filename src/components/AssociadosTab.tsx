import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Phone,
  Plus,
  Search,
  Shield,
  Star,
  UserCheck,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Associado,
  DirecaoPermissao,
  NivelAcesso,
  NotaResumoDoc,
  TimeCampeonato,
} from '../types/club';
import {
  DIRETORIA_PERMISSOES_LABELS,
  DIRETORIA_PERMISSOES_PADRAO,
  formatarCelular,
  isDiretoriaPerfilAtivo,
  normalizarCelular,
} from '../utils/phoneAuth';
import {
  formatNotaMediaPt,
  isJogadorLinhaElegivel,
  podeVerNotaDoJogador,
} from '../utils/notasJogadores';
import { getAssociadoApelidosList } from '../utils/tournamentEngine';
import { TeamEscudo } from './TeamEscudo';

interface AssociadosTabProps {
  nivelAcesso: NivelAcesso;
  currentUserId?: string;
  associados: Associado[];
  times: TimeCampeonato[];
  annualSuspendedIds?: Set<string>;
  notasResumo?: NotaResumoDoc | null;
  onAddAssociado: (novo: Omit<Associado, 'id'>) => void;
  onUpdateAssociado: (id: string, patch: Partial<Associado>) => void;
  onSelectAssociado: (associado: Associado) => void;
  onOpenBabaRapido?: () => void;
}

export function AssociadosTab({
  nivelAcesso,
  currentUserId,
  associados,
  times,
  annualSuspendedIds,
  notasResumo,
  onAddAssociado,
  onUpdateAssociado,
  onSelectAssociado,
  onOpenBabaRapido,
}: AssociadosTabProps) {
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'oficiais' | 'convidados' | 'pendentes'>(
    'oficiais'
  );
  const [showAdd, setShowAdd] = useState(false);

  const [nome, setNome] = useState('');
  const [apelido, setApelido] = useState('');
  const [telefone, setTelefone] = useState('');
  const [ehAssociadoOficial, setEhAssociadoOficial] = useState(true);
  const [perfilCadastro, setPerfilCadastro] = useState<'associado' | 'visitante' | 'direcao'>(
    'associado'
  );
  const [cargoDirecaoInput, setCargoDirecaoInput] = useState('Diretoria / Súmula');
  const [permissoesDirecaoInput, setPermissoesDirecaoInput] = useState<DirecaoPermissao[]>([
    ...DIRETORIA_PERMISSOES_PADRAO,
  ]);
  const [posicao, setPosicao] = useState<Associado['posicao']>('Linha');
  const [jogaLinhaEGol, setJogaLinhaEGol] = useState(false);
  const [timeId, setTimeId] = useState('');

  const teamMap = useMemo(() => new Map(times.map((t) => [t.id, t])), [times]);
  const isDirecao = nivelAcesso === 'direcao';

  const pendentes = useMemo(
    () =>
      associados.filter((a) => a.status === 'pendente' || a.aprovado === false),
    [associados]
  );

  const visiveisBase = useMemo(() => {
    if (isDirecao) return associados;
    return associados.filter((a) => a.status === 'ativo' && a.aprovado !== false);
  }, [associados, isDirecao]);

  const counts = useMemo(() => {
    const aprovados = visiveisBase.filter((a) => a.status === 'ativo' && a.aprovado !== false);
    const oficiais = aprovados.filter((a) => a.ehAssociadoOficial).length;
    const convidados = aprovados.filter((a) => !a.ehAssociadoOficial).length;
    return {
      total: visiveisBase.length,
      oficiais,
      convidados,
      pendentes: pendentes.length,
    };
  }, [visiveisBase, pendentes.length]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return visiveisBase
      .filter((a) => {
        const isPend = a.status === 'pendente' || a.aprovado === false;
        if (filtroTipo === 'pendentes') {
          if (!isPend) return false;
        } else {
          if (isPend && !isDirecao) return false;
          if (filtroTipo === 'oficiais' && (!a.ehAssociadoOficial || isPend)) return false;
          if (filtroTipo === 'convidados' && (a.ehAssociadoOficial || isPend)) return false;
        }
        if (!q) return true;
        const aliasesMatch = getAssociadoApelidosList(a).some((al) =>
          al.toLowerCase().includes(q)
        );
        return (
          a.nome.toLowerCase().includes(q) ||
          a.apelido.toLowerCase().includes(q) ||
          aliasesMatch ||
          (isDirecao && a.telefone.includes(q)) ||
          (teamMap.get(a.timeId || '')?.nomeTime || '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          Number(b.ehAssociadoOficial) - Number(a.ehAssociadoOficial) ||
          a.nome.localeCompare(b.nome)
      );
  }, [visiveisBase, busca, filtroTipo, teamMap, isDirecao]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    const cel = normalizarCelular(telefone);
    const isDirecaoCad = perfilCadastro === 'direcao';
    const isOficialCad = isDirecaoCad ? ehAssociadoOficial : perfilCadastro === 'associado';
    onAddAssociado({
      nome: nome.trim(),
      apelido: apelido.trim() || nome.trim(),
      telefone: cel,
      email: '',
      posicao,
      perfil: (isDirecaoCad ? 'direcao' : isOficialCad ? 'associado' : 'visitante') as Associado['perfil'],
      ehAssociadoOficial: isOficialCad,
      ...(isDirecaoCad
        ? {
            ehDirecao: true,
            cargoDirecao: cargoDirecaoInput.trim() || 'Diretoria / Súmula',
            permissoesDirecao:
              permissoesDirecaoInput.length > 0
                ? [...permissoesDirecaoInput]
                : [...DIRETORIA_PERMISSOES_PADRAO],
          }
        : {
            cargoDirecao: isOficialCad ? undefined : 'Visitante Campeonato',
          }),
      timeId: timeId || undefined,
      ehGoleiro: posicao === 'Goleiro',
      ...(jogaLinhaEGol ? { jogaLinhaEGol: true } : {}),
      ehCapitao: false,
      status: 'ativo',
      aprovado: true,
      dataEntrada: new Date().toISOString().slice(0, 10),
    });
    setNome('');
    setApelido('');
    setTelefone('');
    setPerfilCadastro('associado');
    setEhAssociadoOficial(true);
    setCargoDirecaoInput('Diretoria / Súmula');
    setPermissoesDirecaoInput([...DIRETORIA_PERMISSOES_PADRAO]);
    setJogaLinhaEGol(false);
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      {/* Painel Exclusivo de Yuri Nogueira: Aprovação / Liberação de Novos Cadastros */}
      {isDirecao && pendentes.length > 0 && (
        <div className="bg-amber-500/10 border-2 border-amber-400/50 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-500 shrink-0" />
              <div>
                <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Cadastros Aguardando Sua Liberação ({pendentes.length})
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Aprove para liberar o acesso imediato do associado em tempo real.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {pendentes.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {p.nome}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      {p.status === 'inativo' ? 'Inativo / Bloqueado' : 'Pendente de aprovação'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[#65A30D] dark:text-[#A3E635]">
                      <Phone className="w-3 h-3" />
                      {formatarCelular(p.telefone) || p.telefone || 'Sem celular'}
                    </span>
                    <span>· {p.posicao}</span>
                    {p.apelido && <span>· Apelido: {p.apelido}</span>}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAssociado(p.id, {
                        status: 'ativo',
                        aprovado: true,
                        perfil: 'associado',
                        ehAssociadoOficial: true,
                      })
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Liberar Oficial</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAssociado(p.id, {
                        status: 'ativo',
                        aprovado: true,
                        perfil: 'visitante',
                        ehAssociadoOficial: false,
                        cargoDirecao: 'Visitante Campeonato',
                      })
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[11px] font-bold cursor-pointer"
                  >
                    Liberar Visitante
                  </button>
                  {p.status !== 'inativo' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAssociado(p.id, {
                          status: 'inativo',
                          aprovado: false,
                          perfil: 'associado',
                        })
                      }
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-500 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Recusar</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Quadro de Associados &amp; Visitantes</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {counts.oficiais} Associados Oficiais (mensalidade fixa) · {counts.convidados} Visitantes do Campeonato. Toque em um nome para abrir o perfil completo.
            </p>
          </div>

          {isDirecao && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenBabaRapido && (
                <button
                  type="button"
                  onClick={onOpenBabaRapido}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Importar 4 Times</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAdd(!showAdd)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{showAdd ? 'Cancelar' : 'Novo Associado / Visitante'}</span>
              </button>
            </div>
          )}
        </div>

        {showAdd && isDirecao && (
          <form
            onSubmit={handleAdd}
            className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Nome completo"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                placeholder="Apelido em campo"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
              <input
                type="tel"
                inputMode="numeric"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="Celular (login e senha inicial)"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={perfilCadastro}
                onChange={(e) => {
                  const next = e.target.value as 'associado' | 'visitante' | 'direcao';
                  setPerfilCadastro(next);
                  setEhAssociadoOficial(next !== 'visitante');
                }}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              >
                <option value="associado">Associado Oficial (Mensalidade)</option>
                <option value="visitante">Visitante Campeonato</option>
                <option value="direcao">Perfil da Direção / Súmula</option>
              </select>

              <select
                value={posicao}
                onChange={(e) => setPosicao(e.target.value as Associado['posicao'])}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              >
                <option value="Linha">Linha</option>
                <option value="Goleiro">Goleiro</option>
                <option value="Zagueiro">Zagueiro</option>
                <option value="Lateral">Lateral</option>
                <option value="Meio-campo">Meio-campo</option>
                <option value="Atacante">Atacante</option>
              </select>

              <select
                value={timeId}
                onChange={(e) => setTimeId(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              >
                <option value="">Sem clube no 12º Camp.</option>
                {times.slice(0, 5).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nomeTime}
                  </option>
                ))}
              </select>
            </div>

            {perfilCadastro === 'direcao' && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-emerald-700 dark:text-[#A3E635]">
                    Configuração do Perfil de Direção
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ehAssociadoOficial}
                      onChange={(e) => setEhAssociadoOficial(e.target.checked)}
                      className="accent-[#A3E635]"
                    />
                    <span>Também joga / paga mensalidade</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={cargoDirecaoInput}
                  onChange={(e) => setCargoDirecaoInput(e.target.value)}
                  placeholder="Cargo / Função na Direção (ex.: Comissão / Súmula)"
                  className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-500/35 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(DIRETORIA_PERMISSOES_LABELS) as DirecaoPermissao[]).map((perm) => {
                    const checked = permissoesDirecaoInput.includes(perm);
                    return (
                      <label
                        key={perm}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          checked
                            ? 'bg-[#A3E635]/20 border-[#A3E635]/60 text-slate-900 dark:text-[#A3E635]'
                            : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setPermissoesDirecaoInput((prev) =>
                              e.target.checked
                                ? [...prev, perm]
                                : prev.filter((item) => item !== perm)
                            )
                          }
                          className="accent-[#A3E635]"
                        />
                        <span>{DIRETORIA_PERMISSOES_LABELS[perm]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={jogaLinhaEGol}
                onChange={(e) => setJogaLinhaEGol(e.target.checked)}
                className="accent-[#A3E635]"
              />
              <span>Atua também na linha e no gol (Linha + Gol)</span>
            </label>

            <div>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
              >
                Cadastrar e Liberar Integrante
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, apelido ou time..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'oficiais', label: `Oficiais (${counts.oficiais})` },
                { id: 'convidados', label: `Visitantes (${counts.convidados})` },
                ...(isDirecao && counts.pendentes > 0
                  ? [{ id: 'pendentes' as const, label: `Pendentes (${counts.pendentes})` }]
                  : []),
                { id: 'todos', label: `Todos (${counts.total})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroTipo(f.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  filtroTipo === f.id
                    ? 'bg-[#A3E635] text-[#071716]'
                    : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtrados.map((a) => {
          const team = teamMap.get(a.timeId || '');
          const isPendente = a.status === 'pendente' || a.aprovado === false;
          return (
            <div
              key={a.id}
              className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onSelectAssociado(a)}
                className="text-left space-y-1.5 cursor-pointer"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isPendente
                        ? 'bg-amber-400/20 text-amber-600 dark:text-amber-300'
                        : a.ehAssociadoOficial
                        ? 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                        : 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                    }`}
                  >
                    {isPendente
                      ? a.status === 'inativo'
                        ? 'Inativo'
                        : 'Aguardando liberação'
                      : a.ehAssociadoOficial
                      ? 'Associado Oficial (A)'
                      : 'Visitante Campeonato'}
                  </span>
                  {isDiretoriaPerfilAtivo(a) && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635] text-[10px] font-bold">
                      {a.cargoDirecao || 'Diretoria / Súmula'}
                    </span>
                  )}
                  {a.jogaLinhaEGol && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      Linha + Gol
                    </span>
                  )}
                  {a.substituidoPorLesao && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      Substituído por lesão
                    </span>
                  )}
                  {a.substituiuAssociadoId && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                      Entrou por lesão
                    </span>
                  )}
                  {a.statusClinico === 'afastado_machucado' && !a.substituidoPorLesao && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                      Afastado / Machucado
                    </span>
                  )}
                  {annualSuspendedIds?.has(a.id) && (
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                      Suspenso
                    </span>
                  )}
                </div>

                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white hover:text-[#A3E635]">
                  {a.nome}
                  {(a.ehCapitao || times.some((t) => t.capitaoAssociadoId === a.id)) && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 font-mono text-[10px] font-extrabold">
                      (C)
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  {team && <TeamEscudo team={team} size="2xs" />}
                  <span className="truncate">
                    {a.ehGoleiro ? 'Goleiro' : a.posicao}
                    {team ? ` · ${team.nomeTime} (#${a.numeroCamisa ?? '-'})` : ' · Baba Semanal'}
                  </span>
                </p>
                {getAssociadoApelidosList(a).length > 0 && (
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Apelidos: {getAssociadoApelidosList(a).join(', ')}
                  </p>
                )}
                {isDirecao && a.telefone && (
                  <p className="text-[11px] font-mono text-[#65A30D] dark:text-[#A3E635] flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    <span>{formatarCelular(a.telefone) || a.telefone}</span>
                  </p>
                )}
                {podeVerNotaDoJogador({
                  nivelAcesso,
                  currentUserId,
                  alvo: a,
                }) && (() => {
                  const isLinha = isJogadorLinhaElegivel(a);
                  const resumo = notasResumo?.medias?.[a.id];
                  const hasBaba = typeof resumo?.baba === 'number';
                  const hasCamp = typeof resumo?.campeonato === 'number';
                  return (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                      {!isLinha ? (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-500 dark:text-slate-400">
                          Goleiros não são avaliados
                        </span>
                      ) : !hasBaba && !hasCamp ? (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                          <Star className="w-3 h-3 text-slate-400" />
                          <span>Sem nota ainda</span>
                        </span>
                      ) : (
                        <>
                          {hasBaba && (
                            <span className="px-2 py-0.5 rounded-md bg-[#A3E635]/15 border border-[#A3E635]/40 text-[#3F6212] dark:text-[#A3E635] inline-flex items-center gap-1 tabular-nums">
                              <Star className="w-3 h-3" />
                              <span>Baba {formatNotaMediaPt(resumo!.baba, 1)}</span>
                            </span>
                          )}
                          {hasCamp && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 tabular-nums">
                              Camp {formatNotaMediaPt(resumo!.campeonato, 1)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              </button>

              {isDirecao && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-emerald-900/40 text-[11px]">
                  {isPendente ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAssociado(a.id, {
                          status: 'ativo',
                          aprovado: true,
                          perfil: a.ehAssociadoOficial ? 'associado' : 'visitante',
                        })
                      }
                      className="inline-flex items-center gap-1 font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Aprovar Acesso</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const nextOficial = !a.ehAssociadoOficial;
                        onUpdateAssociado(a.id, {
                          ehAssociadoOficial: nextOficial,
                          perfil: nextOficial ? 'associado' : 'visitante',
                          cargoDirecao: nextOficial
                            ? a.cargoDirecao === 'Visitante Campeonato' || a.cargoDirecao === 'Convidado Campeonato'
                              ? undefined
                              : a.cargoDirecao
                            : 'Visitante Campeonato',
                        });
                      }}
                      className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-[#A3E635] cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>
                        {a.ehAssociadoOficial ? 'Mudar p/ Visitante' : 'Tornar Associado Oficial'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectAssociado(a)}
                    className="font-bold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Shield className="w-3 h-3" />
                    <span>Perfil</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
