import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  CampeaoElencoItem,
  CampeaoHistorico,
  ConfiguracoesAssociacao,
  NivelAcesso,
  RecopaEdicao,
} from '../types/club';
import { formatDataBR } from '../utils/financeiroHelpers';

interface CampeoesHistoriaProps {
  nivelAcesso: NivelAcesso;
  configuracoes: ConfiguracoesAssociacao;
  campeoes: CampeaoHistorico[];
  recopas: RecopaEdicao[];
  onUpdateConfig: (patch: Partial<ConfiguracoesAssociacao>) => void;
  onAddCampeao: (novo: Omit<CampeaoHistorico, 'id'>) => void;
  onUpdateCampeao: (id: string, patch: Partial<CampeaoHistorico>) => void;
  onDeleteCampeao: (id: string) => void;
  onAddRecopa: (nova: Omit<RecopaEdicao, 'id'>) => void;
  onUpdateRecopa: (id: string, patch: Partial<RecopaEdicao>) => void;
  onOpenImportarCopaFacil?: (targetHistId?: string) => void;
}

function parseElencoTextoParaItens(raw: string): {
  jogadoresCampeoes: string[];
  elencoDetalhado: CampeaoElencoItem[];
} {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const elencoDetalhado: CampeaoElencoItem[] = parts.map((item, idx) => {
    const low = item.toLowerCase();
    const ehGoleiro = /\(g\)|goleiro/.test(low);
    const ehCapitao = /\(c\)|capit[aã]o/.test(low);
    const confirmar = /confirmar/.test(low);
    const vagaPreencher = /preencher|vago/.test(low);
    const cleanName = item
      .replace(/\((?:g|c|goleiro|capit[aã]o|confirmar)\)/gi, '')
      .replace(/-\s*confirmar/gi, '')
      .trim();

    return {
      id: `el-${Date.now()}-${idx}`,
      nome: vagaPreencher ? 'A preencher' : cleanName || item,
      ehGoleiro: ehGoleiro || undefined,
      ehCapitao: ehCapitao || undefined,
      confirmar: confirmar || undefined,
      vagaPreencher: vagaPreencher || undefined,
    };
  });

  return {
    jogadoresCampeoes: parts,
    elencoDetalhado,
  };
}

export function CampeoesHistoria({
  nivelAcesso,
  configuracoes,
  campeoes,
  recopas,
  onUpdateConfig,
  onAddCampeao,
  onUpdateCampeao,
  onDeleteCampeao,
  onAddRecopa,
  onUpdateRecopa,
  onOpenImportarCopaFacil,
}: CampeoesHistoriaProps) {
  const isDirecao = nivelAcesso === 'direcao';

  const [editingHistId, setEditingHistId] = useState<string | null>(null);
  const [editingRecopaId, setEditingRecopaId] = useState<string | null>(null);
  const [editingHistoria, setEditingHistoria] = useState(false);
  const [expandedSnapshotId, setExpandedSnapshotId] = useState<string | null>(null);

  const [historiaDraft, setHistoriaDraft] = useState(configuracoes.historiaResumo);
  const [anoCriacaoDraft, setAnoCriacaoDraft] = useState(configuracoes.rotuloCriacao);

  // Rascunhos edição histórica
  const [rotuloDraft, setRotuloDraft] = useState('');
  const [temaDraft, setTemaDraft] = useState('');
  const [nomeCopaDraft, setNomeCopaDraft] = useState('Copa Baba da Chácara');
  const [formatoDraft, setFormatoDraft] = useState('');
  const [dataInicioDraft, setDataInicioDraft] = useState('');
  const [semestreDraft, setSemestreDraft] = useState<string>('');
  const [anoDraft, setAnoDraft] = useState<string>('');
  const [campeaoDraft, setCampeaoDraft] = useState('');
  const [viceDraft, setViceDraft] = useState('');
  const [artilheiroDraft, setArtilheiroDraft] = useState('');
  const [timesParticipantesDraft, setTimesParticipantesDraft] = useState('');
  const [jogadoresCampeoesDraft, setJogadoresCampeoesDraft] = useState('');
  const [obsHistDraft, setObsHistDraft] = useState('');
  const [confirmarDraft, setConfirmarDraft] = useState(false);

  // Rascunhos Recopa
  const [recopaCamp1, setRecopaCamp1] = useState('');
  const [recopaCamp2, setRecopaCamp2] = useState('');
  const [recopaPlacar1, setRecopaPlacar1] = useState('');
  const [recopaPlacar2, setRecopaPlacar2] = useState('');
  const [recopaVencedor, setRecopaVencedor] = useState('');

  const pendentesConfirmacao = useMemo(
    () => campeoes.filter((c) => c.confirmar),
    [campeoes]
  );

  const startEditHist = (c: CampeaoHistorico) => {
    setEditingHistId(c.id);
    setRotuloDraft(c.rotuloEdicao);
    setTemaDraft(c.temaCampeonato);
    setNomeCopaDraft(c.nomeCopa || 'Copa Baba da Chácara');
    setFormatoDraft(c.formato || '');
    setDataInicioDraft(c.dataInicio || '');
    setSemestreDraft(c.semestre ? String(c.semestre) : '');
    setAnoDraft(c.ano ? String(c.ano) : '');
    setCampeaoDraft(c.nomeTimeCampeao);
    setViceDraft(c.nomeVice);
    setArtilheiroDraft(c.artilheiro);
    setTimesParticipantesDraft((c.timesParticipantes ?? []).join(', '));
    setJogadoresCampeoesDraft((c.jogadoresCampeoes ?? []).join(', '));
    setObsHistDraft(c.observacoes || '');
    setConfirmarDraft(Boolean(c.confirmar));
  };

  const saveEditHist = (id: string) => {
    const parsedElenco = parseElencoTextoParaItens(jogadoresCampeoesDraft);
    onUpdateCampeao(id, {
      rotuloEdicao: rotuloDraft.trim() || 'Edição',
      temaCampeonato: temaDraft.trim() || 'A preencher',
      nomeCopa: nomeCopaDraft.trim() || 'Copa Baba da Chácara',
      formato: formatoDraft.trim() || 'A preencher',
      dataInicio: dataInicioDraft.trim() || undefined,
      semestre:
        semestreDraft === '1' ? 1 : semestreDraft === '2' ? 2 : null,
      ano: anoDraft.trim() ? Number(anoDraft) || null : null,
      nomeTimeCampeao: campeaoDraft.trim() || 'A preencher',
      nomeVice: viceDraft.trim() || 'A preencher',
      artilheiro: artilheiroDraft.trim() || 'A preencher',
      timesParticipantes: timesParticipantesDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      jogadoresCampeoes: parsedElenco.jogadoresCampeoes,
      elencoDetalhado: parsedElenco.elencoDetalhado,
      observacoes: obsHistDraft.trim(),
      confirmar: confirmarDraft,
      confirmarMotivo: confirmarDraft ? undefined : undefined,
    });
    setEditingHistId(null);
  };

  const startEditRecopa = (r: RecopaEdicao) => {
    setEditingRecopaId(r.id);
    setRecopaCamp1(r.campeao1Semestre);
    setRecopaCamp2(r.campeao2Semestre);
    setRecopaPlacar1(r.placar1Semestre !== null ? String(r.placar1Semestre) : '');
    setRecopaPlacar2(r.placar2Semestre !== null ? String(r.placar2Semestre) : '');
    setRecopaVencedor(r.vencedorRecopa);
  };

  const formatAnoSemestre = (c: CampeaoHistorico): string => {
    if (c.semestre && c.ano) return `${c.semestre}º Semestre / ${c.ano}`;
    if (c.ano) return `Ano ${c.ano}`;
    if (c.dataInicio) return `Início ${formatDataBR(c.dataInicio)}`;
    return 'Ano/semestre a preencher';
  };

  return (
    <div className="space-y-6">
      {/* Banner História + Troféu */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0C2422] border border-emerald-900/70 text-white">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px]">
          <div className="p-5 sm:p-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#071716] text-[11px] font-bold">
                Tradição &amp; História
              </span>
              {isDirecao && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoriaDraft(configuracoes.historiaResumo);
                    setAnoCriacaoDraft(configuracoes.rotuloCriacao);
                    setEditingHistoria(!editingHistoria);
                  }}
                  className="text-xs font-semibold text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editingHistoria ? 'Fechar' : 'Editar História'}</span>
                </button>
              )}
            </div>

            <h2 className="font-display text-2xl font-extrabold">
              História do Baba da Chácara
            </h2>
            <p className="text-xs text-[#A3E635] font-semibold">
              Fundação: {configuracoes.rotuloCriacao} · Presidente: {configuracoes.presidente}
            </p>

            {editingHistoria ? (
              <div className="space-y-2.5 pt-2">
                <input
                  type="text"
                  value={anoCriacaoDraft}
                  onChange={(e) => setAnoCriacaoDraft(e.target.value)}
                  placeholder="Ano oficial de criação"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#071716] border border-emerald-800 text-xs text-white"
                />
                <textarea
                  rows={3}
                  value={historiaDraft}
                  onChange={(e) => setHistoriaDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#071716] border border-emerald-800 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      rotuloCriacao: anoCriacaoDraft,
                      historiaResumo: historiaDraft,
                    });
                    setEditingHistoria(false);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold cursor-pointer"
                >
                  Salvar História
                </button>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {configuracoes.historiaResumo}
              </p>
            )}
          </div>

          <div className="hidden lg:block relative">
            <img
              src="/src/assets/images/trophy_libertadores_club_1796348328043.jpg"
              alt="Troféu Baba da Chácara"
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0C2422] to-transparent" />
          </div>
        </div>
      </section>

      {/* Checklist "Registros para Confirmar" para a Direção */}
      {isDirecao && pendentesConfirmacao.length > 0 && (
        <section className="rounded-2xl bg-amber-500/10 border border-amber-400/45 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-sm font-extrabold uppercase tracking-wider">
              Registros Históricos para Confirmar ({pendentesConfirmacao.length})
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Estes pontos vieram com divergência ou dados parciais no levantamento inicial. Revise e edite ou confirme quando validar com a turma:
          </p>
          <div className="space-y-2">
            {pendentesConfirmacao.map((item) => (
              <div
                key={`conf-${item.id}`}
                className="p-3 rounded-xl bg-white dark:bg-[#0C2422] border border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.rotuloEdicao} — {item.temaCampeonato} ({item.nomeTimeCampeao})
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {item.confirmarMotivo || item.observacoes}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditHist(item)}
                    className="min-h-[34px] px-3 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-[11px] font-bold cursor-pointer"
                  >
                    Editar registro
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCampeao(item.id, {
                        confirmar: false,
                        confirmarMotivo: undefined,
                      })
                    }
                    className="min-h-[34px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar assim</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* RECOPA BABA DA CHÁCARA */}
      <section className="bg-gradient-to-br from-[#0C2422] via-[#112E2B] to-[#071716] border-2 border-[#A3E635]/50 rounded-3xl p-5 sm:p-6 text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#A3E635]">
              <Sparkles className="w-3.5 h-3.5" />
              Finalíssima Anual · Jogo Único
            </span>
            <h2 className="font-display text-xl font-extrabold mt-0.5">
              RECOPA Baba da Chácara
            </h2>
            <p className="text-xs text-slate-300">
              Confronto anual entre o Campeão do 1º Semestre e o Campeão do 2º Semestre.
            </p>
          </div>
          {isDirecao && (
            <button
              type="button"
              onClick={() =>
                onAddRecopa({
                  ano: 2024,
                  titulo: 'RECOPA Baba da Chácara 2024',
                  campeao1Semestre: 'A preencher (1º Sem 2024)',
                  tema1Semestre: '1º Semestre 2024',
                  campeao2Semestre: 'A preencher (2º Sem 2024)',
                  tema2Semestre: '2º Semestre 2024',
                  placar1Semestre: null,
                  placar2Semestre: null,
                  vencedorRecopa: 'A preencher',
                  local: 'Chácara Alegria',
                })
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Recopa</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recopas.map((r) => (
            <div
              key={r.id}
              className="p-4 rounded-2xl bg-[#071716]/80 border border-emerald-900/60 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[#A3E635]">
                  {r.titulo}
                </span>
                {isDirecao && (
                  <button
                    type="button"
                    onClick={() =>
                      editingRecopaId === r.id ? setEditingRecopaId(null) : startEditRecopa(r)
                    }
                    className="text-xs text-slate-300 hover:text-[#A3E635] cursor-pointer"
                  >
                    {editingRecopaId === r.id ? 'Fechar' : 'Editar'}
                  </button>
                )}
              </div>

              {editingRecopaId === r.id ? (
                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={recopaCamp1}
                    onChange={(e) => setRecopaCamp1(e.target.value)}
                    placeholder="Campeão 1º Semestre"
                    className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                  />
                  <input
                    type="text"
                    value={recopaCamp2}
                    onChange={(e) => setRecopaCamp2(e.target.value)}
                    placeholder="Campeão 2º Semestre"
                    className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={recopaPlacar1}
                      onChange={(e) => setRecopaPlacar1(e.target.value)}
                      placeholder="Gols 1º Sem"
                      className="min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                    <input
                      type="number"
                      value={recopaPlacar2}
                      onChange={(e) => setRecopaPlacar2(e.target.value)}
                      placeholder="Gols 2º Sem"
                      className="min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={recopaVencedor}
                    onChange={(e) => setRecopaVencedor(e.target.value)}
                    placeholder="Campeão da Recopa"
                    className="w-full min-h-[36px] px-3 rounded-lg bg-[#0C2422] border border-emerald-800 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRecopa(r.id, {
                        campeao1Semestre: recopaCamp1,
                        campeao2Semestre: recopaCamp2,
                        placar1Semestre: recopaPlacar1 === '' ? null : Number(recopaPlacar1),
                        placar2Semestre: recopaPlacar2 === '' ? null : Number(recopaPlacar2),
                        vencedorRecopa: recopaVencedor,
                      });
                      setEditingRecopaId(null);
                    }}
                    className="min-h-[36px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                  >
                    Salvar Recopa
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                    <div className="text-right">
                      <p className="font-bold text-white">{r.campeao1Semestre}</p>
                      <span className="text-[10px] text-slate-400">{r.tema1Semestre}</span>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-[#112E2B] font-mono font-bold text-[#A3E635]">
                      {r.placar1Semestre !== null && r.placar2Semestre !== null
                        ? `${r.placar1Semestre} × ${r.placar2Semestre}`
                        : 'VS'}
                    </div>
                    <div className="text-left">
                      <p className="font-bold text-white">{r.campeao2Semestre}</p>
                      <span className="text-[10px] text-slate-400">{r.tema2Semestre}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-emerald-900/50 flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">
                      Troféu: <strong className="text-white">{r.vencedorRecopa}</strong>
                    </span>
                    <span className="text-slate-400">{r.dataJogo || r.local}</span>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Galeria de Edições */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Galeria de Campeões (1ª à 12ª Edição + Copa Vinícius Moreira)</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {configuracoes.frequenciaCampeonatos}
            </span>
          </div>

          {isDirecao && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              {onOpenImportarCopaFacil && (
                <button
                  type="button"
                  onClick={() => onOpenImportarCopaFacil('__new_hist__')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] hover:bg-slate-200 dark:hover:bg-[#163A36] border border-slate-200 dark:border-emerald-800/60 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Importar Copa Fácil</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onAddCampeao({
                    numeroEdicao: null,
                    rotuloEdicao: 'Nova Edição',
                    semestre: null,
                    ano: null,
                    temaCampeonato: 'A preencher',
                    nomeCopa: 'Copa Baba da Chácara',
                    formato: 'A preencher',
                    nomeTimeCampeao: 'A preencher',
                    nomeVice: 'A preencher',
                    artilheiro: 'A preencher',
                    observacoes: 'Edição adicionada pela Direção.',
                    timesParticipantes: [],
                    jogadoresCampeoes: [],
                    elencoDetalhado: [],
                  })
                }
                className="min-h-[38px] px-3.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar Edição</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {campeoes.map((c) => {
            const isMemorialCopa = c.nomeCopa === 'Copa Vinícius Moreira';
            const elencoChips: CampeaoElencoItem[] =
              c.elencoDetalhado && c.elencoDetalhado.length > 0
                ? c.elencoDetalhado
                : (c.jogadoresCampeoes || []).map((nome, idx) => ({
                    id: `leg-${c.id}-${idx}`,
                    nome,
                    vagaPreencher: nome.toLowerCase().includes('preencher'),
                  }));

            return (
              <div
                key={c.id}
                className={`bg-white dark:bg-[#0C2422] border rounded-2xl p-4 space-y-3 ${
                  c.confirmar
                    ? 'border-amber-400/60'
                    : isMemorialCopa
                    ? 'border-[#C9A227]/60'
                    : 'border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                        {c.rotuloEdicao}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatAnoSemestre(c)}
                      </span>
                      {c.confirmar && (
                        <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                          Confirmar
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
                      {c.temaCampeonato}
                    </h3>
                    {isMemorialCopa && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-[#10161B] border border-[#C9A227]/50 text-[#D4AF37] text-[10px] font-semibold">
                        <Star className="w-3 h-3" />
                        <span>Em homenagem a Vinícius &quot;Bolt&quot; Moreira</span>
                      </span>
                    )}
                  </div>

                  {isDirecao && (
                    <div className="flex items-center gap-1 shrink-0">
                      {onOpenImportarCopaFacil && c.id !== 'hist-12' && (
                        <button
                          type="button"
                          onClick={() => onOpenImportarCopaFacil(c.id)}
                          title="Importar dados do Copa Fácil para esta edição"
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#A3E635]/15 border border-[#A3E635]/35 text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Importar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          editingHistId === c.id ? setEditingHistId(null) : startEditHist(c)
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {editingHistId === c.id ? 'Fechar' : 'Editar'}
                      </button>
                      {c.id !== 'hist-12' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCampeao(c.id)}
                          aria-label="Excluir edição"
                          className="min-h-[34px] px-2 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {editingHistId === c.id ? (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={rotuloDraft}
                        onChange={(e) => setRotuloDraft(e.target.value)}
                        placeholder="Rótulo (ex.: 10ª Edição)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={temaDraft}
                        onChange={(e) => setTemaDraft(e.target.value)}
                        placeholder="Tema da edição"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={nomeCopaDraft}
                        onChange={(e) => setNomeCopaDraft(e.target.value)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      >
                        <option value="Copa Baba da Chácara">Copa Baba da Chácara</option>
                        <option value="Copa Vinícius Moreira">Copa Vinícius Moreira (Memorial Bolt)</option>
                      </select>
                      <input
                        type="text"
                        value={formatoDraft}
                        onChange={(e) => setFormatoDraft(e.target.value)}
                        placeholder="Formato (ex.: 5 times / coletes)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={semestreDraft}
                        onChange={(e) => setSemestreDraft(e.target.value)}
                        className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      >
                        <option value="">Semestre a preencher</option>
                        <option value="1">1º Semestre</option>
                        <option value="2">2º Semestre</option>
                      </select>
                      <input
                        type="number"
                        value={anoDraft}
                        onChange={(e) => setAnoDraft(e.target.value)}
                        placeholder="Ano (opcional)"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="date"
                        value={dataInicioDraft}
                        onChange={(e) => setDataInicioDraft(e.target.value)}
                        className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={campeaoDraft}
                      onChange={(e) => setCampeaoDraft(e.target.value)}
                      placeholder="Time / Seleção Campeã"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={viceDraft}
                        onChange={(e) => setViceDraft(e.target.value)}
                        placeholder="Vice-campeão"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={artilheiroDraft}
                        onChange={(e) => setArtilheiroDraft(e.target.value)}
                        placeholder="Artilheiro"
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={timesParticipantesDraft}
                      onChange={(e) => setTimesParticipantesDraft(e.target.value)}
                      placeholder="Times participantes (separados por vírgula)"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={2}
                      value={jogadoresCampeoesDraft}
                      onChange={(e) => setJogadoresCampeoesDraft(e.target.value)}
                      placeholder="Elenco campeão separado por vírgula (ex.: Yuri (capitão), Railan (goleiro))"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={obsHistDraft}
                      onChange={(e) => setObsHistDraft(e.target.value)}
                      placeholder="Observações"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmarDraft}
                        onChange={(e) => setConfirmarDraft(e.target.checked)}
                      />
                      <span>Manter marcado como &quot;Confirmar&quot;</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => saveEditHist(c.id)}
                      className="w-full min-h-[38px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                    >
                      Salvar Edição Histórica
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <Award className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                      <span>Campeão: {c.nomeTimeCampeao}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Vice: {c.nomeVice} · Artilheiro: {c.artilheiro}
                    </p>
                    {c.placarFinal && (
                      <p className="text-[11px] font-semibold text-[#65A30D] dark:text-[#A3E635]">
                        Final: {c.placarFinal}
                      </p>
                    )}
                    {c.formato && c.formato !== 'A preencher' && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Formato: {c.formato}
                      </p>
                    )}
                    {c.timesParticipantes && c.timesParticipantes.length > 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Shield className="w-3 h-3 shrink-0" />
                        <span>Participantes: {c.timesParticipantes.join(' · ')}</span>
                      </p>
                    )}
                    {elencoChips.length > 0 && (
                      <div className="pt-1 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635] block">
                          Elenco Campeão
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {elencoChips.map((item) => (
                            <span
                              key={item.id}
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                item.vagaPreencher
                                  ? 'bg-slate-100 dark:bg-[#071716]/50 border-dashed border-slate-300 dark:border-emerald-900/50 text-slate-400'
                                  : item.confirmar
                                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#A3E635]/10 border-[#A3E635]/30 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {item.nome}
                              {item.ehGoleiro ? ' (G)' : ''}
                              {item.ehCapitao ? ' (C)' : ''}
                              {item.confirmar ? ' · Confirmar' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {((c.classificacaoSnapshot?.length || 0) > 0 ||
                      (c.jogosSnapshot?.length || 0) > 0 ||
                      (c.artilhariaSnapshot?.length || 0) > 0) && (
                      <div className="pt-1.5 border-t border-slate-100 dark:border-emerald-900/40">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSnapshotId((prev) => (prev === c.id ? null : c.id))
                          }
                          className="w-full min-h-[34px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-between text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] cursor-pointer"
                        >
                          <span>
                            Dados importados (
                            {[
                              c.classificacaoSnapshot?.length
                                ? `${c.classificacaoSnapshot.length} times`
                                : '',
                              c.jogosSnapshot?.length ? `${c.jogosSnapshot.length} jogos` : '',
                              c.artilhariaSnapshot?.length
                                ? `${c.artilhariaSnapshot.length} artilheiros`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                            )
                          </span>
                          {expandedSnapshotId === c.id ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {expandedSnapshotId === c.id && (
                          <div className="mt-2 space-y-3 text-[11px]">
                            {c.classificacaoSnapshot && c.classificacaoSnapshot.length > 0 && (
                              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-emerald-900/50">
                                <table className="w-full text-left border-collapse tabular-nums">
                                  <thead>
                                    <tr className="bg-slate-50 dark:bg-[#071716] text-[10px] uppercase text-slate-500 dark:text-slate-400">
                                      <th className="py-1.5 px-2">#</th>
                                      <th className="py-1.5 px-2">Time</th>
                                      <th className="py-1.5 px-1.5 text-center">PTS</th>
                                      <th className="py-1.5 px-1.5 text-center">J</th>
                                      <th className="py-1.5 px-1.5 text-center">V</th>
                                      <th className="py-1.5 px-1.5 text-center">SG</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/40">
                                    {c.classificacaoSnapshot.map((row, idx) => (
                                      <tr key={`${c.id}-cls-${idx}`}>
                                        <td className="py-1.5 px-2 font-mono font-bold text-slate-400">
                                          {row.posicao ?? idx + 1}º
                                        </td>
                                        <td className="py-1.5 px-2 font-semibold text-slate-800 dark:text-white">
                                          {row.timeNome}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                                          {row.pontos}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.jogos}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.vitorias}
                                        </td>
                                        <td className="py-1.5 px-1.5 text-center font-mono">
                                          {row.golsPro - row.golsContra}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {c.jogosSnapshot && c.jogosSnapshot.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                  Jogos Registrados
                                </span>
                                <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                                  {c.jogosSnapshot.map((jg, idx) => (
                                    <div
                                      key={`${c.id}-jg-${idx}`}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#071716]/70 border border-slate-200/70 dark:border-emerald-900/40 flex items-center justify-between gap-2 tabular-nums"
                                    >
                                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100 text-right flex-1">
                                        {jg.timeA}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#0C2422] font-mono font-extrabold text-slate-900 dark:text-[#A3E635] shrink-0">
                                        {jg.placarA !== null && jg.placarB !== null
                                          ? `${jg.placarA} × ${jg.placarB}`
                                          : '×'}
                                      </span>
                                      <span className="truncate font-semibold text-slate-800 dark:text-slate-100 text-left flex-1">
                                        {jg.timeB}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {c.artilhariaSnapshot && c.artilhariaSnapshot.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                  Artilharia
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {c.artilhariaSnapshot.slice(0, 12).map((art, idx) => (
                                    <span
                                      key={`${c.id}-art-${idx}`}
                                      className="px-2 py-0.5 rounded-lg bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/50 text-slate-700 dark:text-slate-200 font-medium tabular-nums"
                                    >
                                      {art.jogador}
                                      {art.time ? ` (${art.time})` : ''} ·{' '}
                                      <strong className="text-[#65A30D] dark:text-[#A3E635]">
                                        {art.gols}
                                      </strong>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    {c.observacoes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                        {c.observacoes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
