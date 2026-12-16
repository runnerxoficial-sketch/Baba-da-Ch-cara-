import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Associado,
  PlanilhaAnualAtletaRegistro,
} from '../types/club';
import {
  auditarNomeExtraidoContraAssociados,
  isAtletaGoleiro,
} from '../utils/capasArtilharia';
import {
  buildFirstNameTokenCounts,
  getAssociadoApelidosList,
  normalizePersonToken,
} from '../utils/tournamentEngine';

interface CapasImagemImportPanelProps {
  selectedYear: number;
  onChangeYear: (year: number) => void;
  availableYears: number[];
  associados: Associado[];
  planilhaRegistros: PlanilhaAnualAtletaRegistro[];
  onSavePlanilhaRegistros: (next: PlanilhaAnualAtletaRegistro[]) => void;
  onAssignApelidoAssociado?: (associadoId: string, novoApelido: string) => void;
}

interface DraftPlanilhaRow {
  localId: string;
  nomeExtraido: string;
  associadoId?: string;
  ehGoleiro: boolean;
  capas: number;
  gols: number;
  jogos: number;
  golsSofridos: number;
  observacao: string;
}

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function fileToOptimizedImageDataUrl(
  file: Blob
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const rawMime = (file.type || 'image/jpeg').toLowerCase();
  const normalizedMime: 'image/jpeg' | 'image/png' | 'image/webp' =
    rawMime === 'image/png'
      ? 'image/png'
      : rawMime === 'image/webp'
      ? 'image/webp'
      : 'image/jpeg';

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl) {
    throw new Error('Imagem vazia.');
  }

  // Redimensiona via canvas para manter upload ágil e leitura nítida
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao carregar imagem para prévia.'));
      el.src = rawDataUrl;
    });

    const maxDim = 1600;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w <= maxDim && h <= maxDim && rawDataUrl.length < 1_800_000) {
      return { dataUrl: rawDataUrl, mimeType: normalizedMime };
    }

    const scale = Math.min(1, maxDim / Math.max(1, w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: rawDataUrl, mimeType: normalizedMime };
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outMime = normalizedMime === 'image/png' ? 'image/png' : 'image/jpeg';
    const resized = canvas.toDataURL(outMime, 0.9);
    return { dataUrl: resized, mimeType: outMime };
  } catch {
    return { dataUrl: rawDataUrl, mimeType: normalizedMime };
  }
}

export function CapasImagemImportPanel({
  selectedYear,
  onChangeYear,
  availableYears,
  associados,
  planilhaRegistros,
  onSavePlanilhaRegistros,
  onAssignApelidoAssociado,
}: CapasImagemImportPanelProps) {
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [imageLabel, setImageLabel] = useState<string>('');
  const [modoExtracao, setModoExtracao] = useState<'ambos' | 'capas' | 'artilharia'>('ambos');
  const [edicaoTitulo, setEdicaoTitulo] = useState<string>(`Planilha Anual ${selectedYear}`);
  const [extracting, setExtracting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saveMode, setSaveMode] = useState<'substituir' | 'mesclar'>('substituir');
  const [assignedFeedbackIds, setAssignedFeedbackIds] = useState<Record<string, string>>({});

  const [draftLinha, setDraftLinha] = useState<DraftPlanilhaRow[]>([]);
  const [draftGoleiros, setDraftGoleiros] = useState<DraftPlanilhaRow[]>([]);

  useEffect(() => {
    setEdicaoTitulo((prev) =>
      prev.startsWith('Planilha Anual ') ? `Planilha Anual ${selectedYear}` : prev
    );
  }, [selectedYear]);

  const firstTokenCounts = useMemo(
    () => buildFirstNameTokenCounts(associados),
    [associados]
  );

  const associadosOrdenados = useMemo(
    () =>
      [...associados].sort((a, b) =>
        (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR')
      ),
    [associados]
  );

  const savedForYear = useMemo(
    () => planilhaRegistros.filter((r) => Number(r.ano) === selectedYear),
    [planilhaRegistros, selectedYear]
  );

  const savedLinhaYear = useMemo(
    () => savedForYear.filter((r) => !r.ehGoleiro),
    [savedForYear]
  );

  const savedGoleirosYear = useMemo(
    () => savedForYear.filter((r) => r.ehGoleiro),
    [savedForYear]
  );

  const handleLoadImageBlob = useCallback(async (blob: Blob, sourceLabel: string) => {
    setFeedbackMsg(null);
    try {
      const optimized = await fileToOptimizedImageDataUrl(blob);
      setImagePreviewUrl(optimized.dataUrl);
      setImageMimeType(optimized.mimeType);
      setImageLabel(sourceLabel);
    } catch (err) {
      setFeedbackMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao carregar a imagem.',
      });
    }
  }, []);

  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            ev.preventDefault();
            void handleLoadImageBlob(blob, 'Imagem colada (Ctrl+V)');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleLoadImageBlob]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void handleLoadImageBlob(file, file.name);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handleLoadImageBlob(file, file.name);
    }
  };

  const handleExtractImage = async () => {
    if (!imagePreviewUrl) {
      setFeedbackMsg({
        ok: false,
        text: 'Envie ou cole (Ctrl+V) uma imagem antes de extrair os dados.',
      });
      return;
    }
    setExtracting(true);
    setFeedbackMsg(null);

    try {
      const res = await fetch('/api/capas/extract-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imagePreviewUrl,
          mimeType: imageMimeType,
          modo: modoExtracao,
          anoSugerido: selectedYear,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        extracted?: {
          ano?: number;
          edicaoTitulo?: string;
          competenciaLabel?: string;
          jogadoresLinha?: Array<{
            nome: string;
            capas: number;
            gols: number;
            jogos: number;
            observacao?: string;
          }>;
          goleiros?: Array<{
            nome: string;
            capas: number;
            gols: number;
            jogos: number;
            golsSofridos: number;
            observacao?: string;
          }>;
          observacoes?: string;
        };
      };

      if (!res.ok || !json.ok || !json.extracted) {
        setFeedbackMsg({
          ok: false,
          text:
            json.message ||
            'Não foi possível ler automaticamente esta imagem. Você pode preencher manualmente nas tabelas abaixo.',
        });
        return;
      }

      const ext = json.extracted;
      if (typeof ext.ano === 'number' && Number.isInteger(ext.ano) && ext.ano >= 2020) {
        onChangeYear(ext.ano);
      }
      if (ext.edicaoTitulo) {
        setEdicaoTitulo(ext.edicaoTitulo);
      }

      const nextLinha: DraftPlanilhaRow[] = [];
      const nextGoleiros: DraftPlanilhaRow[] = [];

      for (const row of ext.jogadoresLinha || []) {
        const audit = auditarNomeExtraidoContraAssociados({
          rawNome: row.nome,
          associados,
          preferGoleiro: false,
          firstTokenCounts,
        });
        // Se o atleta vinculado é goleiro no cadastro, encaminha automaticamente para o quadro de Goleiros
        if (audit.associado && isAtletaGoleiro(audit.associado)) {
          nextGoleiros.push({
            localId: makeLocalId('gk'),
            nomeExtraido: row.nome,
            associadoId: audit.associado.id,
            ehGoleiro: true,
            capas: Math.max(0, Number(row.capas) || 0),
            gols: Math.max(0, Math.trunc(Number(row.gols) || 0)),
            jogos: Math.max(0, Math.trunc(Number(row.jogos) || 0)),
            golsSofridos: 0,
            observacao: row.observacao || '',
          });
        } else {
          nextLinha.push({
            localId: makeLocalId('lin'),
            nomeExtraido: row.nome,
            associadoId: audit.associado?.id,
            ehGoleiro: false,
            capas: Math.max(0, Number(row.capas) || 0),
            gols: Math.max(0, Math.trunc(Number(row.gols) || 0)),
            jogos: Math.max(0, Math.trunc(Number(row.jogos) || 0)),
            golsSofridos: 0,
            observacao: row.observacao || '',
          });
        }
      }

      for (const row of ext.goleiros || []) {
        const audit = auditarNomeExtraidoContraAssociados({
          rawNome: row.nome,
          associados,
          preferGoleiro: true,
          firstTokenCounts,
        });
        nextGoleiros.push({
          localId: makeLocalId('gk'),
          nomeExtraido: row.nome,
          associadoId: audit.associado?.id,
          ehGoleiro: true,
          capas: Math.max(0, Number(row.capas) || 0),
          gols: Math.max(0, Math.trunc(Number(row.gols) || 0)),
          jogos: Math.max(0, Math.trunc(Number(row.jogos) || 0)),
          golsSofridos: Math.max(0, Math.trunc(Number(row.golsSofridos) || 0)),
          observacao: row.observacao || '',
        });
      }

      setDraftLinha(nextLinha);
      setDraftGoleiros(nextGoleiros);
      setFeedbackMsg({
        ok: true,
        text: `Extração concluída: ${nextLinha.length} jogador(es) de linha e ${nextGoleiros.length} goleiro(s) prontos para revisão e vínculo.`,
      });
    } catch {
      setFeedbackMsg({
        ok: false,
        text: 'Erro de comunicação ao extrair a imagem. Você pode adicionar ou editar as linhas manualmente.',
      });
    } finally {
      setExtracting(false);
    }
  };

  const handleLoadSavedForEditing = () => {
    setDraftLinha(
      savedLinhaYear.map((r) => ({
        localId: r.id,
        nomeExtraido: r.nomeExtraido,
        associadoId: r.associadoId,
        ehGoleiro: false,
        capas: r.capas,
        gols: r.gols,
        jogos: r.jogos,
        golsSofridos: 0,
        observacao: r.observacao || '',
      }))
    );
    setDraftGoleiros(
      savedGoleirosYear.map((r) => ({
        localId: r.id,
        nomeExtraido: r.nomeExtraido,
        associadoId: r.associadoId,
        ehGoleiro: true,
        capas: r.capas,
        gols: r.gols,
        jogos: r.jogos,
        golsSofridos: r.golsSofridos ?? 0,
        observacao: r.observacao || '',
      }))
    );
    setSaveMode('substituir');
    setFeedbackMsg({
      ok: true,
      text: `Registros salvos de ${selectedYear} carregados para edição.`,
    });
  };

  const handleAssignApelido = (
    row: DraftPlanilhaRow,
    targetAssociadoId: string,
    isGk: boolean
  ) => {
    const cleanNome = row.nomeExtraido.trim();
    if (!cleanNome || !targetAssociadoId) return;
    if (onAssignApelidoAssociado) {
      onAssignApelidoAssociado(targetAssociadoId, cleanNome);
    }
    const updater = (prev: DraftPlanilhaRow[]) =>
      prev.map((item) =>
        item.localId === row.localId ? { ...item, associadoId: targetAssociadoId } : item
      );
    if (isGk) setDraftGoleiros(updater);
    else setDraftLinha(updater);

    const assoc = associados.find((a) => a.id === targetAssociadoId);
    setAssignedFeedbackIds((prev) => ({
      ...prev,
      [row.localId]: `Apelido "${cleanNome}" atribuído a ${assoc?.apelido || assoc?.nome || 'atleta'}`,
    }));
  };

  const handleAddEmptyRow = (isGk: boolean) => {
    const newRow: DraftPlanilhaRow = {
      localId: makeLocalId(isGk ? 'gk' : 'lin'),
      nomeExtraido: '',
      associadoId: undefined,
      ehGoleiro: isGk,
      capas: 0,
      gols: 0,
      jogos: 0,
      golsSofridos: 0,
      observacao: '',
    };
    if (isGk) setDraftGoleiros((prev) => [...prev, newRow]);
    else setDraftLinha((prev) => [...prev, newRow]);
  };

  const handleUpdateRow = (
    localId: string,
    isGk: boolean,
    patch: Partial<DraftPlanilhaRow>
  ) => {
    const updater = (prev: DraftPlanilhaRow[]) =>
      prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r));
    if (isGk) setDraftGoleiros(updater);
    else setDraftLinha(updater);
  };

  const handleRemoveDraftRow = (localId: string, isGk: boolean) => {
    if (isGk) setDraftGoleiros((prev) => prev.filter((r) => r.localId !== localId));
    else setDraftLinha((prev) => prev.filter((r) => r.localId !== localId));
  };

  const handleSaveToStore = () => {
    const nowIso = new Date().toISOString();
    const obsPrefix = edicaoTitulo.trim();

    const toRegistro = (
      row: DraftPlanilhaRow,
      ehGoleiro: boolean
    ): PlanilhaAnualAtletaRegistro | null => {
      const cleanName = row.nomeExtraido.trim();
      const audit = auditarNomeExtraidoContraAssociados({
        rawNome: cleanName,
        associados,
        explicitAssociadoId: row.associadoId,
        preferGoleiro: ehGoleiro,
        firstTokenCounts,
      });
      const resolvedId = row.associadoId || audit.associado?.id;
      const nomeFinal = cleanName || audit.associado?.apelido || audit.associado?.nome || '';
      if (!nomeFinal && !resolvedId) return null;

      return {
        id: row.localId.startsWith('plan-') ? row.localId : `plan-${selectedYear}-${makeLocalId(ehGoleiro ? 'gk' : 'lin')}`,
        ano: selectedYear,
        nomeExtraido: nomeFinal,
        ...(resolvedId ? { associadoId: resolvedId } : {}),
        ehGoleiro,
        capas: Math.max(0, Number(row.capas) || 0),
        gols: Math.max(0, Math.trunc(Number(row.gols) || 0)),
        jogos: Math.max(0, Math.trunc(Number(row.jogos) || 0)),
        ...(ehGoleiro
          ? { golsSofridos: Math.max(0, Math.trunc(Number(row.golsSofridos) || 0)) }
          : {}),
        origemImagem: Boolean(imagePreviewUrl),
        ...(row.observacao.trim() || obsPrefix
          ? { observacao: row.observacao.trim() || obsPrefix }
          : {}),
        atualizadoEm: nowIso,
      };
    };

    const novosLinha = draftLinha
      .map((r) => toRegistro(r, false))
      .filter((x): x is PlanilhaAnualAtletaRegistro => Boolean(x));
    const novosGoleiros = draftGoleiros
      .map((r) => toRegistro(r, true))
      .filter((x): x is PlanilhaAnualAtletaRegistro => Boolean(x));

    const novosTodos = [...novosLinha, ...novosGoleiros];
    if (novosTodos.length === 0) {
      setFeedbackMsg({
        ok: false,
        text: 'Adicione ou extraia pelo menos um atleta antes de salvar.',
      });
      return;
    }

    const baseRestante =
      saveMode === 'substituir'
        ? planilhaRegistros.filter((r) => Number(r.ano) !== selectedYear)
        : planilhaRegistros;

    onSavePlanilhaRegistros([...baseRestante, ...novosTodos]);
    setFeedbackMsg({
      ok: true,
      text: `Salvo com sucesso em ${selectedYear}: ${novosLinha.length} jogador(es) de linha e ${novosGoleiros.length} goleiro(s) (quadros independentes).`,
    });
  };

  const handleDeleteSavedRow = (id: string) => {
    onSavePlanilhaRegistros(planilhaRegistros.filter((r) => r.id !== id));
  };

  const renderReviewTable = (rows: DraftPlanilhaRow[], isGk: boolean) => {
    const orderedOptions = [...associadosOrdenados].sort((a, b) => {
      const aMatch = isAtletaGoleiro(a) === isGk ? 0 : 1;
      const bMatch = isAtletaGoleiro(b) === isGk ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return (a.apelido || a.nome).localeCompare(b.apelido || b.nome, 'pt-BR');
    });

    return (
      <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50/70 dark:bg-[#071716]/80 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider ${
                isGk
                  ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40'
                  : 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] border border-[#A3E635]/40'
              }`}
            >
              {isGk ? 'Quadro Separado · Goleiros' : 'Jogadores de Linha'}
            </span>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {rows.length} registro(s)
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleAddEmptyRow(isGk)}
            className="min-h-[34px] px-3 py-1 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer hover:border-[#A3E635]"
          >
            <Plus className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>{isGk ? 'Adicionar Goleiro' : 'Adicionar Jogador de Linha'}</span>
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            {isGk
              ? 'Nenhum goleiro na revisão atual. Extraia uma imagem ou clique em "Adicionar Goleiro".'
              : 'Nenhum jogador de linha na revisão atual. Extraia uma imagem ou clique em "Adicionar Jogador de Linha".'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row) => {
              const audit = auditarNomeExtraidoContraAssociados({
                rawNome: row.nomeExtraido,
                associados,
                explicitAssociadoId: row.associadoId,
                preferGoleiro: isGk,
                firstTokenCounts,
              });
              const resolvedAssoc =
                (row.associadoId ? associados.find((a) => a.id === row.associadoId) : undefined) ||
                audit.associado;
              const normRaw = normalizePersonToken(row.nomeExtraido);
              const needsAliasAssign =
                Boolean(resolvedAssoc) &&
                Boolean(normRaw) &&
                normRaw !== normalizePersonToken(resolvedAssoc!.nome) &&
                normRaw !== normalizePersonToken(resolvedAssoc!.apelido || '') &&
                !getAssociadoApelidosList(resolvedAssoc!).some(
                  (al) => normalizePersonToken(al) === normRaw
                );

              const badgeStyle =
                audit.status === 'vinculado_exato'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                  : audit.status === 'vinculado_apelido'
                  ? 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] border-[#A3E635]/45'
                  : audit.status === 'ambiguo'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40';

              const badgeText =
                audit.status === 'vinculado_exato'
                  ? 'Auditoria: Exato'
                  : audit.status === 'vinculado_apelido'
                  ? 'Auditoria: Apelido/Vínculo'
                  : audit.status === 'ambiguo'
                  ? 'Auditoria: Ambíguo'
                  : 'Sem vínculo';

              return (
                <div
                  key={row.localId}
                  className="rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] p-3 space-y-2.5"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    <label className="md:col-span-3 space-y-1 text-[11px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400">
                        Nome na imagem
                      </span>
                      <input
                        type="text"
                        value={row.nomeExtraido}
                        onChange={(e) =>
                          handleUpdateRow(row.localId, isGk, { nomeExtraido: e.target.value })
                        }
                        placeholder="Ex.: Juninho"
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="md:col-span-4 space-y-1 text-[11px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400">
                        Perfil vinculado (Auditoria de Títulos)
                      </span>
                      <select
                        value={resolvedAssoc?.id || ''}
                        onChange={(e) =>
                          handleUpdateRow(row.localId, isGk, {
                            associadoId: e.target.value || undefined,
                          })
                        }
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="">Selecionar atleta já cadastrado...</option>
                        {orderedOptions.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.apelido || a.nome} ({a.nome})
                            {isAtletaGoleiro(a) ? ' [Goleiro]' : ''}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="md:col-span-1 space-y-1 text-[11px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Capas</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={row.capas}
                        onChange={(e) =>
                          handleUpdateRow(row.localId, isGk, {
                            capas: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="md:col-span-1 space-y-1 text-[11px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Gols</span>
                      <input
                        type="number"
                        min={0}
                        value={row.gols}
                        onChange={(e) =>
                          handleUpdateRow(row.localId, isGk, {
                            gols: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="md:col-span-1 space-y-1 text-[11px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Jogos</span>
                      <input
                        type="number"
                        min={0}
                        value={row.jogos}
                        onChange={(e) =>
                          handleUpdateRow(row.localId, isGk, {
                            jogos: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    {isGk && (
                      <label className="md:col-span-1 space-y-1 text-[11px]">
                        <span className="font-bold text-slate-500 dark:text-slate-400">GS</span>
                        <input
                          type="number"
                          min={0}
                          value={row.golsSofridos}
                          onChange={(e) =>
                            handleUpdateRow(row.localId, isGk, {
                              golsSofridos: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                            })
                          }
                          title="Gols sofridos"
                          className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] font-mono text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </label>
                    )}

                    <div
                      className={`${
                        isGk ? 'md:col-span-1' : 'md:col-span-2'
                      } flex items-center justify-end gap-1.5`}
                    >
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftRow(row.localId, isGk)}
                        title="Remover linha"
                        className="min-h-[38px] px-2.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Linha de Auditoria & Atribuição rápida de apelido */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-emerald-900/40 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${badgeStyle}`}>
                        {badgeText}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{audit.motivo}</span>
                      {assignedFeedbackIds[row.localId] && (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-[#A3E635]">
                          <Check className="w-3 h-3" />
                          {assignedFeedbackIds[row.localId]}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {audit.sugestoes.length > 0 && !resolvedAssoc && (
                        <>
                          <span className="text-slate-500 dark:text-slate-400">Sugestões:</span>
                          {audit.sugestoes.slice(0, 3).map((sug) => (
                            <button
                              key={sug.id}
                              type="button"
                              onClick={() => handleAssignApelido(row, sug.id, isGk)}
                              className="px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-800 dark:text-amber-200 font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>Vincular + apelido: {sug.apelido || sug.nome}</span>
                            </button>
                          ))}
                        </>
                      )}

                      {resolvedAssoc && needsAliasAssign && onAssignApelidoAssociado && (
                        <button
                          type="button"
                          onClick={() => handleAssignApelido(row, resolvedAssoc.id, isGk)}
                          className="px-2.5 py-1 rounded-lg bg-[#A3E635]/20 hover:bg-[#A3E635]/35 border border-[#A3E635]/50 text-[#3F6212] dark:text-[#A3E635] font-extrabold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Tag className="w-3 h-3" />
                          <span>
                            + Atribuir apelido &quot;{row.nomeExtraido.trim()}&quot; a{' '}
                            {resolvedAssoc.apelido || resolvedAssoc.nome}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ImagePlus className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Importar Planilha por Imagem (Upload ou Ctrl+V)
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Envie ou cole um print da tabela de <strong>Capa do Ano</strong> ou{' '}
            <strong>Artilheiros do Ano</strong>. O sistema confere os nomes com a{' '}
            <strong>Auditoria de Títulos</strong>, permite atribuir novos apelidos a perfis já
            cadastrados sem duplicar atletas e mantém os <strong>Goleiros em quadro separado</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Temporada:
          </label>
          <select
            value={selectedYear}
            onChange={(e) => onChangeYear(Number(e.target.value))}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-xs font-extrabold text-slate-900 dark:text-white"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Área de Upload + Colar Ctrl+V + Prévia */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="lg:col-span-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-emerald-800/70 bg-slate-50 dark:bg-[#071716]/75 p-4 flex flex-col justify-between gap-3"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] text-[11px] font-extrabold inline-flex items-center gap-1.5">
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Pressione Ctrl+V para colar um print</span>
              </span>
              {imageLabel && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {imageLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Aceita print de planilha, WhatsApp, Excel ou imagem PNG/JPG/WebP. Arraste aqui ou
              selecione do aparelho.
            </p>
          </div>

          {imagePreviewUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-emerald-900/60 bg-black/20">
              <img
                src={imagePreviewUrl}
                alt="Prévia da imagem para leitura de Capas e Artilheiros"
                className="w-full max-h-64 object-contain bg-[#071716]"
              />
              <button
                type="button"
                onClick={() => {
                  setImagePreviewUrl('');
                  setImageLabel('');
                }}
                aria-label="Remover imagem selecionada"
                className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-red-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma imagem carregada ainda — cole com <strong>Ctrl+V</strong> ou envie abaixo.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[40px] px-4 py-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-extrabold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:border-[#A3E635]">
              <Upload className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Escolher imagem</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileInputChange}
                className="sr-only"
              />
            </label>

            {savedForYear.length > 0 && (
              <button
                type="button"
                onClick={handleLoadSavedForEditing}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Carregar planilha salva de {selectedYear} ({savedForYear.length})
              </button>
            )}
          </div>
        </div>

        {/* Configurações da leitura */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]/75 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Tipo de leitura da imagem
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'ambos', label: 'Capa + Artilharia' },
                    { id: 'capas', label: 'Só Capa do Ano' },
                    { id: 'artilharia', label: 'Só Artilheiros' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModoExtracao(m.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      modoExtracao === m.id
                        ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                        : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Título / referência desta planilha
              </span>
              <input
                type="text"
                value={edicaoTitulo}
                onChange={(e) => setEdicaoTitulo(e.target.value)}
                placeholder={`Planilha Anual ${selectedYear}`}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-slate-900 dark:text-white font-semibold"
              />
            </label>

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
              <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>
                Os nomes são conferidos automaticamente com os perfis e apelidos da{' '}
                <strong>Auditoria de Títulos</strong>. Se aparecer um apelido novo, clique em{' '}
                <strong>&quot;+ Atribuir apelido&quot;</strong> para vincular ao atleta existente sem
                criar perfil repetido.
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={extracting || !imagePreviewUrl}
            onClick={() => void handleExtractImage()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            {extracting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {extracting
                ? 'Lendo imagem e conferindo Auditoria de Títulos...'
                : 'Extrair dados da imagem para revisão'}
            </span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedbackMsg.ok
              ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-emerald-900 dark:text-[#A3E635]'
              : 'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-200'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedbackMsg.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* REVISÃO MANUAL / EDITÁVEL SEPARADA: LINHA E GOLEIROS NA MESMA TELA */}
      <div className="space-y-4">
        {renderReviewTable(draftLinha, false)}
        {renderReviewTable(draftGoleiros, true)}
      </div>

      {(draftLinha.length > 0 || draftGoleiros.length > 0) && (
        <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]/80 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="planilha-save-mode"
                checked={saveMode === 'substituir'}
                onChange={() => setSaveMode('substituir')}
                className="accent-[#A3E635]"
              />
              <span>Substituir planilha de {selectedYear}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                name="planilha-save-mode"
                checked={saveMode === 'mesclar'}
                onChange={() => setSaveMode('mesclar')}
                className="accent-[#A3E635]"
              />
              <span>Adicionar aos registros já salvos em {selectedYear}</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleSaveToStore}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>Salvar planilha em {selectedYear}</span>
          </button>
        </div>
      )}

      {/* Registros salvos atualmente em {selectedYear} */}
      {savedForYear.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Registros já salvos na planilha de {selectedYear} ({savedLinhaYear.length} Linha ·{' '}
              {savedGoleirosYear.length} Goleiros)
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-emerald-900/50 bg-slate-50 dark:bg-[#071716]/60 p-3 space-y-1.5">
              <p className="text-[11px] font-extrabold text-[#65A30D] dark:text-[#A3E635]">
                Jogadores de Linha ({savedLinhaYear.length})
              </p>
              {savedLinhaYear.length === 0 ? (
                <p className="text-[11px] text-slate-400">Nenhum registro.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {savedLinhaYear.map((r) => {
                    const assoc = r.associadoId
                      ? associados.find((a) => a.id === r.associadoId)
                      : undefined;
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200/70 dark:border-emerald-900/50"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-white truncate">
                            {assoc ? assoc.apelido || assoc.nome : r.nomeExtraido}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            {r.capas} capa(s) · {r.gols} gol(s) · {r.jogos} jogo(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedRow(r.id)}
                          aria-label={`Excluir ${r.nomeExtraido}`}
                          className="p-1 text-red-500 hover:text-red-700 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 space-y-1.5">
              <p className="text-[11px] font-extrabold text-amber-600 dark:text-amber-300">
                Quadro Separado · Goleiros ({savedGoleirosYear.length})
              </p>
              {savedGoleirosYear.length === 0 ? (
                <p className="text-[11px] text-slate-400">Nenhum goleiro registrado.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {savedGoleirosYear.map((r) => {
                    const assoc = r.associadoId
                      ? associados.find((a) => a.id === r.associadoId)
                      : undefined;
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200/70 dark:border-emerald-900/50"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-white truncate">
                            {assoc ? assoc.apelido || assoc.nome : r.nomeExtraido}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            {r.capas} capa(s) · {r.jogos}J · {r.golsSofridos ?? 0} GS · {r.gols} gol(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedRow(r.id)}
                          aria-label={`Excluir ${r.nomeExtraido}`}
                          className="p-1 text-red-500 hover:text-red-700 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
