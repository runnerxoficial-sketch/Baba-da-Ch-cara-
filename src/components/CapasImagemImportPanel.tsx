import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  ImagePlus,
  Loader2,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Associado,
  PlanilhaAnualAtletaRegistro,
} from '../types/club';
import {
  atuaComoGoleiro,
  atuaComoLinha,
  auditarNomeExtraidoContraAssociados,
  classifyCapasExtractError,
  estimateDataUrlBytes,
  formatBytesCompact,
  isAtletaGoleiro,
  parseCapasTabelaTextoDeterministico,
} from '../utils/capasArtilharia';
import {
  buildFirstNameTokenCounts,
  getAssociadoApelidosList,
  isMarcacaoGoleiro,
  normalizePersonToken,
  stripMarcacaoGoleiro,
} from '../utils/tournamentEngine';
import { compartilharTextoWhatsApp, copiarTextoSeguro } from '../utils/whatsappShare';
import {
  buildCapasExtractRequestBody,
  CapasImageMimeType,
  resolveDataUrlMimeType,
} from '../utils/capasExtractShared';

interface CapasImagemImportPanelProps {
  selectedYear: number;
  onChangeYear: (year: number) => void;
  availableYears: number[];
  associados: Associado[];
  planilhaRegistros: PlanilhaAnualAtletaRegistro[];
  onSavePlanilhaRegistros: (next: PlanilhaAnualAtletaRegistro[]) => void;
  onAssignApelidoAssociado?: (associadoId: string, novoApelido: string) => void;
  onCreateAssociadoWithInvite?: (params: {
    nome: string;
    ehGoleiro?: boolean;
    apelido?: string;
  }) => Promise<{ associado: Associado; inviteUrl: string }>;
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

interface AttachedCapasImage {
  id: string;
  label: string;
  originalDataUrl: string;
  previewDataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  width: number;
  height: number;
}

const MAX_CAPAS_IMAGES = 4;
const MAX_CAPAS_TOTAL_BYTES = 6 * 1024 * 1024;
const MAX_CAPAS_DIMENSION_PX = 1600;
const CAPAS_JPEG_QUALITY = 0.8;

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function fileToOptimizedImageDataUrl(file: Blob): Promise<{
  dataUrl: string;
  mimeType: CapasImageMimeType;
  sizeBytes: number;
  width: number;
  height: number;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl) {
    throw new Error('Imagem vazia.');
  }

  // Redimensiona via canvas para máx. 1600 px no lado maior e JPEG qualidade 0,8
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Falha ao carregar imagem para prévia.'));
    el.src = rawDataUrl;
  });

  const w = Math.max(1, img.naturalWidth || img.width);
  const h = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, MAX_CAPAS_DIMENSION_PX / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    // Sem canvas, a foto vai como veio: declarar o mime real dela.
    return {
      dataUrl: rawDataUrl,
      mimeType: resolveDataUrlMimeType(rawDataUrl, file.type),
      sizeBytes: estimateDataUrlBytes(rawDataUrl),
      width: targetW,
      height: targetH,
    };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);
  const resized = canvas.toDataURL('image/jpeg', CAPAS_JPEG_QUALITY);
  return {
    dataUrl: resized,
    mimeType: 'image/jpeg',
    sizeBytes: estimateDataUrlBytes(resized),
    width: targetW,
    height: targetH,
  };
}

async function cropImageDataUrl(
  sourceDataUrl: string,
  rectPct: { top: number; right: number; bottom: number; left: number }
): Promise<{ dataUrl: string; mimeType: CapasImageMimeType; sizeBytes: number; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Não foi possível carregar imagem para recorte.'));
    el.src = sourceDataUrl;
  });
  const natW = Math.max(1, img.naturalWidth || img.width);
  const natH = Math.max(1, img.naturalHeight || img.height);
  const sx = Math.round((Math.max(0, Math.min(90, rectPct.left)) / 100) * natW);
  const sy = Math.round((Math.max(0, Math.min(90, rectPct.top)) / 100) * natH);
  const ex = Math.round(((100 - Math.max(0, Math.min(90, rectPct.right))) / 100) * natW);
  const ey = Math.round(((100 - Math.max(0, Math.min(90, rectPct.bottom))) / 100) * natH);
  const sw = Math.max(32, ex - sx);
  const sh = Math.max(32, ey - sy);
  const scale = Math.min(1, MAX_CAPAS_DIMENSION_PX / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: sourceDataUrl,
      mimeType: resolveDataUrlMimeType(sourceDataUrl),
      sizeBytes: estimateDataUrlBytes(sourceDataUrl),
      width: dw,
      height: dh,
    };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  const croppedUrl = canvas.toDataURL('image/jpeg', CAPAS_JPEG_QUALITY);
  return {
    dataUrl: croppedUrl,
    mimeType: 'image/jpeg',
    sizeBytes: estimateDataUrlBytes(croppedUrl),
    width: dw,
    height: dh,
  };
}

async function computeImageBatchModeHash(dataUrls: string[], modo: string): Promise<string> {
  const input = `${modo}::${dataUrls.length}::${dataUrls.join('||')}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback determinístico
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16)}-${input.length}`;
}

interface ExtractedCapasResponsePayload {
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
}

export function CapasImagemImportPanel({
  selectedYear,
  onChangeYear,
  availableYears,
  associados,
  planilhaRegistros,
  onSavePlanilhaRegistros,
  onAssignApelidoAssociado,
  onCreateAssociadoWithInvite,
}: CapasImagemImportPanelProps) {
  const [attachedImages, setAttachedImages] = useState<AttachedCapasImage[]>([]);
  const [activeImageId, setActiveImageId] = useState<string>('');
  const [cropActive, setCropActive] = useState(false);
  const [cropRect, setCropRect] = useState({ top: 5, right: 5, bottom: 5, left: 5 });
  const [modoExtracao, setModoExtracao] = useState<'ambos' | 'capas' | 'artilharia'>('ambos');
  const [edicaoTitulo, setEdicaoTitulo] = useState<string>(`Planilha Anual ${selectedYear}`);
  const [extracting, setExtracting] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    ok: boolean;
    text: string;
    httpCode?: number;
    errorCode?: string;
    showPlanBPrompt?: boolean;
  } | null>(null);
  const [planBPasteOpen, setPlanBPasteOpen] = useState(false);
  const [planBRawText, setPlanBRawText] = useState('');
  const [saveMode, setSaveMode] = useState<'substituir' | 'mesclar'>('substituir');
  const [assignedFeedbackIds, setAssignedFeedbackIds] = useState<Record<string, string>>({});
  const [creatingProfileRowId, setCreatingProfileRowId] = useState<string | null>(null);
  const [createdInviteByRow, setCreatedInviteByRow] = useState<
    Record<string, { url: string; nome: string }>
  >({});

  const abortControllerRef = useRef<AbortController | null>(null);
  const cancelledByUserRef = useRef(false);
  const extractionCacheRef = useRef<Map<string, ExtractedCapasResponsePayload>>(new Map());

  const [draftLinha, setDraftLinha] = useState<DraftPlanilhaRow[]>([]);
  const [draftGoleiros, setDraftGoleiros] = useState<DraftPlanilhaRow[]>([]);

  const activeImage = useMemo(
    () => attachedImages.find((img) => img.id === activeImageId) || attachedImages[0] || null,
    [attachedImages, activeImageId]
  );

  const totalImagesBytes = useMemo(
    () => attachedImages.reduce((acc, img) => acc + img.sizeBytes, 0),
    [attachedImages]
  );

  const isOverImageCountLimit = attachedImages.length > MAX_CAPAS_IMAGES;
  const isOverTotalSizeLimit = totalImagesBytes > MAX_CAPAS_TOTAL_BYTES;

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

  const handleLoadImageBlobs = useCallback(
    async (items: Array<{ blob: Blob; label: string }>) => {
      if (items.length === 0) return;
      setFeedbackMsg(null);
      const remainingSlots = Math.max(0, MAX_CAPAS_IMAGES - attachedImages.length);
      if (remainingSlots === 0) {
        setFeedbackMsg({
          ok: false,
          text: `Limite máximo de ${MAX_CAPAS_IMAGES} imagens por vez atingido. Remova alguma foto para adicionar outra.`,
        });
        return;
      }

      const toProcess = items.slice(0, remainingSlots);
      const ignoredByCount = items.length > remainingSlots;
      const newEntries: AttachedCapasImage[] = [];

      try {
        for (const item of toProcess) {
          const optimized = await fileToOptimizedImageDataUrl(item.blob);
          newEntries.push({
            id: makeLocalId('img'),
            label: item.label,
            originalDataUrl: optimized.dataUrl,
            previewDataUrl: optimized.dataUrl,
            mimeType: optimized.mimeType,
            sizeBytes: optimized.sizeBytes,
            width: optimized.width,
            height: optimized.height,
          });
        }
        if (newEntries.length > 0) {
          setAttachedImages((prev) => [...prev, ...newEntries]);
          setActiveImageId(newEntries[0].id);
          setCropActive(false);
          setCropRect({ top: 5, right: 5, bottom: 5, left: 5 });
        }
        if (ignoredByCount) {
          setFeedbackMsg({
            ok: false,
            text: `Máximo de ${MAX_CAPAS_IMAGES} imagens por envio: apenas as primeiras ${newEntries.length} foram adicionadas.`,
          });
        }
      } catch (err) {
        setFeedbackMsg({
          ok: false,
          text: err instanceof Error ? err.message : 'Erro ao carregar a imagem.',
        });
      }
    },
    [attachedImages.length]
  );

  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      // Não intercepta Ctrl+V quando o usuário está colando texto na caixa do Plano B
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') &&
        target.dataset?.capasPlanB === 'true'
      ) {
        return;
      }
      const items = ev.clipboardData?.items;
      if (!items) return;
      const imageBlobs: Array<{ blob: Blob; label: string }> = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            imageBlobs.push({
              blob,
              label: `Imagem colada (Ctrl+V #${attachedImages.length + imageBlobs.length + 1})`,
            });
          }
        }
      }
      if (imageBlobs.length > 0) {
        ev.preventDefault();
        void handleLoadImageBlobs(imageBlobs);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleLoadImageBlobs, attachedImages.length]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    void handleLoadImageBlobs(files.map((f) => ({ blob: f, label: f.name })));
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      void handleLoadImageBlobs(files.map((f) => ({ blob: f, label: f.name })));
    }
  };

  const handleRemoveAttachedImage = (imgId: string) => {
    setAttachedImages((prev) => {
      const next = prev.filter((item) => item.id !== imgId);
      if (activeImageId === imgId) {
        setActiveImageId(next[0]?.id || '');
        setCropActive(false);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!extracting) return;
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [extracting]);

  const applyExtractedPayload = (
    ext: ExtractedCapasResponsePayload,
    durationSecText: string,
    fromCache: boolean
  ) => {
    if (typeof ext.ano === 'number' && Number.isInteger(ext.ano) && ext.ano >= 2020) {
      onChangeYear(ext.ano);
    }
    if (ext.edicaoTitulo) {
      setEdicaoTitulo(ext.edicaoTitulo);
    }

    const nextLinha: DraftPlanilhaRow[] = [];
    const nextGoleiros: DraftPlanilhaRow[] = [];

    for (const row of ext.jogadoresLinha || []) {
      const hasGkMarker = isMarcacaoGoleiro(row.nome, { observacao: row.observacao });
      const cleanNome = stripMarcacaoGoleiro(row.nome) || row.nome;
      const audit = auditarNomeExtraidoContraAssociados({
        rawNome: cleanNome,
        associados,
        preferGoleiro: hasGkMarker,
        firstTokenCounts,
      });
      // Marcação explícita (G)/(Goleiro) OU atleta cadastrado exclusivamente como goleiro -> quadro de Goleiros
      if (hasGkMarker || (audit.associado && !atuaComoLinha(audit.associado))) {
        nextGoleiros.push({
          localId: makeLocalId('gk'),
          nomeExtraido: cleanNome,
          associadoId: audit.associado?.id,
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
          nomeExtraido: cleanNome,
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
      const cleanNome = stripMarcacaoGoleiro(row.nome) || row.nome;
      const audit = auditarNomeExtraidoContraAssociados({
        rawNome: cleanNome,
        associados,
        preferGoleiro: true,
        firstTokenCounts,
      });
      nextGoleiros.push({
        localId: makeLocalId('gk'),
        nomeExtraido: cleanNome,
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
      text: `Leitura concluída em ${durationSecText} s${fromCache ? ' (cache local)' : ''}: ${nextLinha.length} jogador(es) de linha e ${nextGoleiros.length} goleiro(s) prontos para revisão.`,
    });
  };

  const handleCancelExtract = () => {
    cancelledByUserRef.current = true;
    abortControllerRef.current?.abort();
  };

  const handleApplyCrop = async () => {
    if (!activeImage) return;
    try {
      const cropped = await cropImageDataUrl(activeImage.originalDataUrl, cropRect);
      setAttachedImages((prev) =>
        prev.map((img) =>
          img.id === activeImage.id
            ? {
                ...img,
                previewDataUrl: cropped.dataUrl,
                mimeType: cropped.mimeType,
                sizeBytes: cropped.sizeBytes,
                width: cropped.width,
                height: cropped.height,
              }
            : img
        )
      );
      setCropActive(false);
    } catch {
      setFeedbackMsg({ ok: false, text: 'Não foi possível aplicar o recorte da imagem.' });
    }
  };

  const handleExtractPlanBText = () => {
    const parsed = parseCapasTabelaTextoDeterministico(planBRawText, modoExtracao);
    if (parsed.jogadoresLinha.length === 0 && parsed.goleiros.length === 0) {
      setFeedbackMsg({
        ok: false,
        text: 'Nenhuma linha reconhecida no texto colado. Confira se cada linha tem o nome e pelo menos um número (ex.: Yuri 10 capas 8 gols).',
        showPlanBPrompt: true,
      });
      return;
    }
    const payload: ExtractedCapasResponsePayload = {
      ano: parsed.ano,
      jogadoresLinha: parsed.jogadoresLinha.map((r) => ({
        nome: r.nome,
        capas: r.capas,
        gols: r.gols,
        jogos: r.jogos,
        observacao: r.observacao,
      })),
      goleiros: parsed.goleiros.map((r) => ({
        nome: r.nome,
        capas: r.capas,
        gols: r.gols,
        jogos: r.jogos,
        golsSofridos: r.golsSofridos,
        observacao: r.observacao,
      })),
    };
    applyExtractedPayload(payload, '0,1', false);
    setPlanBPasteOpen(false);
  };

  const handleExtractImage = async () => {
    if (attachedImages.length === 0) {
      setFeedbackMsg({
        ok: false,
        text: 'Envie ou cole (Ctrl+V) pelo menos 1 imagem antes de extrair os dados.',
        showPlanBPrompt: true,
      });
      return;
    }
    if (isOverImageCountLimit) {
      setFeedbackMsg({
        ok: false,
        text: `Limite máximo de ${MAX_CAPAS_IMAGES} imagens por envio. Remova ${attachedImages.length - MAX_CAPAS_IMAGES} foto(s).`,
      });
      return;
    }
    if (isOverTotalSizeLimit) {
      setFeedbackMsg({
        ok: false,
        text: `O total das imagens (${formatBytesCompact(totalImagesBytes)}) ultrapassa o limite de 6 MB. Recorte ou remova alguma imagem.`,
      });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineErr = classifyCapasExtractError({ online: false });
      setFeedbackMsg({
        ok: false,
        text: offlineErr.message,
        showPlanBPrompt: true,
      });
      return;
    }

    const startMs = performance.now();
    setExtracting(true);
    cancelledByUserRef.current = false;
    setFeedbackMsg(null);

    try {
      let currentBatch = attachedImages;
      if (cropActive && activeImage) {
        const cropped = await cropImageDataUrl(activeImage.originalDataUrl, cropRect);
        currentBatch = attachedImages.map((img) =>
          img.id === activeImage.id
            ? {
                ...img,
                previewDataUrl: cropped.dataUrl,
                mimeType: 'image/jpeg',
                sizeBytes: cropped.sizeBytes,
                width: cropped.width,
                height: cropped.height,
              }
            : img
        );
        setAttachedImages(currentBatch);
        setCropActive(false);
      }

      const dataUrlsToSend = currentBatch.map((img) => img.previewDataUrl);
      const batchTotalBytes = currentBatch.reduce((acc, img) => acc + img.sizeBytes, 0);
      if (batchTotalBytes > MAX_CAPAS_TOTAL_BYTES) {
        setFeedbackMsg({
          ok: false,
          text: `O total das imagens (${formatBytesCompact(batchTotalBytes)}) passa do limite de 6 MB.`,
        });
        return;
      }

      const cacheKey = await computeImageBatchModeHash(dataUrlsToSend, modoExtracao);
      const cached = extractionCacheRef.current.get(cacheKey);
      if (cached) {
        const dur = ((performance.now() - startMs) / 1000).toFixed(1).replace('.', ',');
        applyExtractedPayload(cached, dur, true);
        return;
      }

      const callApiOnce = async (useFallbackModel: boolean) => {
        const controller = new AbortController();
        abortControllerRef.current = controller;
        let timedOut = false;
        const timeoutId = window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 60_000);

        try {
          const res = await fetch('/api/capas/extract-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify(
              buildCapasExtractRequestBody({
                images: currentBatch,
                modo: modoExtracao,
                anoSugerido: selectedYear,
                useFallbackModel,
              })
            ),
          });
          const contentType = res.headers.get('content-type') || '';
          const rawText = await res.text();
          let json: {
            ok?: boolean;
            code?: string;
            message?: string;
            extracted?: ExtractedCapasResponsePayload;
          } | null = null;
          try {
            json = JSON.parse(rawText) as {
              ok?: boolean;
              code?: string;
              message?: string;
              extracted?: ExtractedCapasResponsePayload;
            };
          } catch {
            json = null;
          }

          if (!json || !res.ok || !json.ok || !json.extracted) {
            const classified = classifyCapasExtractError({
              online: typeof navigator === 'undefined' ? true : navigator.onLine,
              httpStatus: res.status,
              contentType,
              rawBody: rawText,
              serverMessage: json?.message,
              serverCode: json?.code,
              isTimeout: timedOut,
            });
            return {
              ok: false as const,
              retryable: classified.retryable,
              message: classified.message,
              httpCode: classified.httpCode ?? res.status,
              errorCode: classified.code,
            };
          }

          const hasRows =
            (json.extracted.jogadoresLinha?.length || 0) > 0 ||
            (json.extracted.goleiros?.length || 0) > 0;
          if (!hasRows) {
            const emptyClassified = classifyCapasExtractError({
              online: true,
              httpStatus: 422,
              serverCode: 'NADA_RECONHECIDO',
              serverMessage: 'Nada reconhecido na imagem. Tente recortar só a tabela ou use "Colar texto da tabela".',
            });
            return {
              ok: false as const,
              retryable: false,
              message: emptyClassified.message,
              httpCode: emptyClassified.httpCode,
              errorCode: emptyClassified.code,
            };
          }

          return { ok: true as const, retryable: false, extracted: json.extracted };
        } catch (err) {
          if (cancelledByUserRef.current) {
            throw err;
          }
          const classified = classifyCapasExtractError({
            online: typeof navigator === 'undefined' ? true : navigator.onLine,
            isTimeout: timedOut || (err instanceof DOMException && err.name === 'AbortError'),
            errorMessage: err instanceof Error ? err.message : String(err || ''),
          });
          return {
            ok: false as const,
            retryable: classified.retryable,
            message: classified.message,
            httpCode: classified.httpCode,
            errorCode: classified.code,
          };
        } finally {
          window.clearTimeout(timeoutId);
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
        }
      };

      let result = await callApiOnce(false);
      if (!result.ok && result.retryable && !cancelledByUserRef.current) {
        result = await callApiOnce(true);
      }

      if (cancelledByUserRef.current) {
        setFeedbackMsg({
          ok: false,
          text: 'Leitura cancelada pelo usuário.',
        });
        return;
      }

      if (!result.ok || !result.extracted) {
        setFeedbackMsg({
          ok: false,
          text: result.message,
          httpCode: result.httpCode,
          errorCode: result.errorCode,
          showPlanBPrompt: true,
        });
        return;
      }

      extractionCacheRef.current.set(cacheKey, result.extracted);
      const dur = ((performance.now() - startMs) / 1000).toFixed(1).replace('.', ',');
      applyExtractedPayload(result.extracted, dur, false);
    } catch (err) {
      if (cancelledByUserRef.current) {
        setFeedbackMsg({ ok: false, text: 'Leitura cancelada pelo usuário.' });
      } else {
        const classified = classifyCapasExtractError({
          online: typeof navigator === 'undefined' ? true : navigator.onLine,
          errorMessage: err instanceof Error ? err.message : String(err || ''),
        });
        setFeedbackMsg({
          ok: false,
          text: classified.message,
          httpCode: classified.httpCode,
          errorCode: classified.code,
          showPlanBPrompt: true,
        });
      }
    } finally {
      setExtracting(false);
      abortControllerRef.current = null;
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

  const handleCreateProfileForRow = async (row: DraftPlanilhaRow, isGk: boolean) => {
    const cleanNome = stripMarcacaoGoleiro(row.nomeExtraido) || row.nomeExtraido.trim();
    if (!cleanNome || !onCreateAssociadoWithInvite) return;
    setCreatingProfileRowId(row.localId);
    try {
      const { associado, inviteUrl } = await onCreateAssociadoWithInvite({
        nome: cleanNome,
        apelido: cleanNome,
        ehGoleiro: isGk || isMarcacaoGoleiro(row.nomeExtraido, { observacao: row.observacao }),
      });
      const updater = (prev: DraftPlanilhaRow[]) =>
        prev.map((item) =>
          item.localId === row.localId
            ? { ...item, nomeExtraido: cleanNome, associadoId: associado.id }
            : item
        );
      if (isGk) setDraftGoleiros(updater);
      else setDraftLinha(updater);
      void copiarTextoSeguro(inviteUrl);
      setCreatedInviteByRow((prev) => ({
        ...prev,
        [row.localId]: { url: inviteUrl, nome: associado.apelido || associado.nome },
      }));
      setAssignedFeedbackIds((prev) => ({
        ...prev,
        [row.localId]: `Perfil "${associado.apelido || associado.nome}" criado e link copiado!`,
      }));
    } finally {
      setCreatingProfileRowId(null);
    }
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
      const isGkFinal =
        ehGoleiro || isMarcacaoGoleiro(row.nomeExtraido, { observacao: row.observacao });
      const cleanName = stripMarcacaoGoleiro(row.nomeExtraido) || row.nomeExtraido.trim();
      const audit = auditarNomeExtraidoContraAssociados({
        rawNome: cleanName,
        associados,
        explicitAssociadoId: row.associadoId,
        preferGoleiro: isGkFinal,
        firstTokenCounts,
      });
      const resolvedId = row.associadoId || audit.associado?.id;
      const nomeFinal = cleanName || audit.associado?.apelido || audit.associado?.nome || '';
      if (!nomeFinal && !resolvedId) return null;

      return {
        id: row.localId.startsWith('plan-') ? row.localId : `plan-${selectedYear}-${makeLocalId(isGkFinal ? 'gk' : 'lin')}`,
        ano: selectedYear,
        nomeExtraido: nomeFinal,
        ...(resolvedId ? { associadoId: resolvedId } : {}),
        ehGoleiro: isGkFinal,
        capas: Math.max(0, Number(row.capas) || 0),
        gols: Math.max(0, Math.trunc(Number(row.gols) || 0)),
        jogos: Math.max(0, Math.trunc(Number(row.jogos) || 0)),
        ...(isGkFinal
          ? { golsSofridos: Math.max(0, Math.trunc(Number(row.golsSofridos) || 0)) }
          : {}),
        origemImagem: attachedImages.length > 0,
        ...(row.observacao.trim() || obsPrefix
          ? { observacao: row.observacao.trim() || obsPrefix }
          : {}),
        atualizadoEm: nowIso,
      };
    };

    const novosTodos = [
      ...draftLinha.map((r) => toRegistro(r, false)),
      ...draftGoleiros.map((r) => toRegistro(r, true)),
    ].filter((x): x is PlanilhaAnualAtletaRegistro => Boolean(x));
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

    const novosLinhaCount = novosTodos.filter((r) => !r.ehGoleiro).length;
    const novosGoleirosCount = novosTodos.filter((r) => r.ehGoleiro).length;
    onSavePlanilhaRegistros([...baseRestante, ...novosTodos]);
    setFeedbackMsg({
      ok: true,
      text: `Salvo com sucesso em ${selectedYear}: ${novosLinhaCount} jogador(es) de linha e ${novosGoleirosCount} goleiro(s) (quadros independentes).`,
    });
  };

  const handleDeleteSavedRow = (id: string) => {
    onSavePlanilhaRegistros(planilhaRegistros.filter((r) => r.id !== id));
  };

  const renderReviewTable = (rows: DraftPlanilhaRow[], isGk: boolean) => {
    const orderedOptions = [...associadosOrdenados].sort((a, b) => {
      const aMatch = (isGk ? atuaComoGoleiro(a) : atuaComoLinha(a)) ? 0 : 1;
      const bMatch = (isGk ? atuaComoGoleiro(b) : atuaComoLinha(b)) ? 0 : 1;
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
                            {a.jogaLinhaEGol ? ' [Linha + Gol]' : isAtletaGoleiro(a) ? ' [Goleiro]' : ''}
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

                      {!resolvedAssoc && row.nomeExtraido.trim() && onCreateAssociadoWithInvite && (
                        <button
                          type="button"
                          disabled={creatingProfileRowId === row.localId}
                          onClick={() => void handleCreateProfileForRow(row, isGk)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] font-extrabold cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          {creatingProfileRowId === row.localId ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <UserPlus className="w-3 h-3" />
                          )}
                          <span>Criar novo perfil + convite</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {createdInviteByRow[row.localId] && (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-emerald-700 dark:text-[#A3E635] truncate">
                        Convite gerado para {createdInviteByRow[row.localId].nome}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copiarTextoSeguro(createdInviteByRow[row.localId].url)}
                          className="px-2 py-0.5 rounded bg-white dark:bg-[#071716] border border-emerald-500/30 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Copiar link
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            compartilharTextoWhatsApp(
                              'Convite Baba da Chácara',
                              `Olá ${createdInviteByRow[row.localId].nome}! Seu perfil no app do Baba da Chácara foi criado. Acesse e complete seu cadastro aqui:\n${createdInviteByRow[row.localId].url}`
                            )
                          }
                          className="px-2 py-0.5 rounded bg-[#25D366] text-[#071716] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </button>
                      </div>
                    </div>
                  )}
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
                <span>Ctrl+V ou até {MAX_CAPAS_IMAGES} fotos (máx. 6 MB)</span>
              </span>
              {attachedImages.length > 0 && (
                <span
                  className={`text-[11px] font-mono font-bold ${
                    isOverTotalSizeLimit || isOverImageCountLimit
                      ? 'text-red-600 dark:text-red-300'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {attachedImages.length}/{MAX_CAPAS_IMAGES} foto(s) · {formatBytesCompact(totalImagesBytes)} / 6,00 MB
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Cada imagem é reduzida no navegador (máx. 1600 px, JPEG 0,8). Aceita até {MAX_CAPAS_IMAGES} fotos por vez (total até 6 MB).
            </p>
          </div>

          {attachedImages.length > 0 ? (
            <div className="space-y-2.5">
              {/* Lista de miniaturas com tamanho final */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {attachedImages.map((img, idx) => {
                  const isActive = activeImage?.id === img.id;
                  return (
                    <div
                      key={img.id}
                      onClick={() => {
                        setActiveImageId(img.id);
                        setCropActive(false);
                      }}
                      className={`relative rounded-xl border p-1.5 cursor-pointer transition-colors ${
                        isActive
                          ? 'border-[#A3E635] bg-[#A3E635]/10'
                          : 'border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422]'
                      }`}
                    >
                      <img
                        src={img.previewDataUrl}
                        alt={img.label}
                        className="w-full h-16 object-cover rounded-lg bg-[#071716]"
                      />
                      <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                          #{idx + 1}
                        </span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-[#A3E635] shrink-0">
                          {formatBytesCompact(img.sizeBytes)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveAttachedImage(img.id);
                        }}
                        aria-label={`Remover ${img.label}`}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {(isOverImageCountLimit || isOverTotalSizeLimit) && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/45 px-3 py-2 text-[11px] font-bold text-red-700 dark:text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {isOverImageCountLimit
                      ? `Você anexou ${attachedImages.length} fotos (limite de ${MAX_CAPAS_IMAGES} por envio). Remova o excedente.`
                      : `Total de ${formatBytesCompact(totalImagesBytes)} ultrapassa o limite de 6 MB. Recorte a tabela ou remova uma foto.`}
                  </span>
                </div>
              )}

              {activeImage && (
                <>
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-emerald-900/60 bg-[#071716] flex items-center justify-center">
                    <div className="relative inline-block max-w-full">
                      <img
                        src={cropActive ? activeImage.originalDataUrl : activeImage.previewDataUrl}
                        alt="Prévia da imagem para leitura de Capas e Artilheiros"
                        className="max-h-56 w-auto object-contain block"
                      />
                      {cropActive && (
                        <div
                          className="absolute border-2 border-[#A3E635] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] pointer-events-none"
                          style={{
                            top: `${cropRect.top}%`,
                            right: `${cropRect.right}%`,
                            bottom: `${cropRect.bottom}%`,
                            left: `${cropRect.left}%`,
                          }}
                        />
                      )}
                    </div>
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono text-[#A3E635]">
                      {activeImage.width}×{activeImage.height}px · {formatBytesCompact(activeImage.sizeBytes)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCropActive((prev) => !prev)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        cropActive
                          ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                          : 'bg-white dark:bg-[#0C2422] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-emerald-900/60'
                      }`}
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>Recortar só a tabela</span>
                    </button>

                    {cropActive && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApplyCrop()}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Aplicar recorte
                        </button>
                        {activeImage.previewDataUrl !== activeImage.originalDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setAttachedImages((prev) =>
                                prev.map((img) =>
                                  img.id === activeImage.id
                                    ? {
                                        ...img,
                                        previewDataUrl: img.originalDataUrl,
                                        sizeBytes: estimateDataUrlBytes(img.originalDataUrl),
                                      }
                                    : img
                                )
                              );
                              setCropRect({ top: 5, right: 5, bottom: 5, left: 5 });
                            }}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#112E2B] text-slate-800 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {cropActive && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[10px]">
                      <label className="space-y-0.5">
                        <span className="font-bold text-slate-500">Topo ({cropRect.top}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={80}
                          value={cropRect.top}
                          onChange={(e) =>
                            setCropRect((p) => ({
                              ...p,
                              top: Math.min(Number(e.target.value), 90 - p.bottom),
                            }))
                          }
                          className="w-full accent-[#A3E635]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="font-bold text-slate-500">Baixo ({cropRect.bottom}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={80}
                          value={cropRect.bottom}
                          onChange={(e) =>
                            setCropRect((p) => ({
                              ...p,
                              bottom: Math.min(Number(e.target.value), 90 - p.top),
                            }))
                          }
                          className="w-full accent-[#A3E635]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="font-bold text-slate-500">Esquerda ({cropRect.left}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={80}
                          value={cropRect.left}
                          onChange={(e) =>
                            setCropRect((p) => ({
                              ...p,
                              left: Math.min(Number(e.target.value), 90 - p.right),
                            }))
                          }
                          className="w-full accent-[#A3E635]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="font-bold text-slate-500">Direita ({cropRect.right}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={80}
                          value={cropRect.right}
                          onChange={(e) =>
                            setCropRect((p) => ({
                              ...p,
                              right: Math.min(Number(e.target.value), 90 - p.left),
                            }))
                          }
                          className="w-full accent-[#A3E635]"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma imagem carregada ainda — cole com <strong>Ctrl+V</strong> ou escolha até 4 fotos abaixo.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[40px] px-4 py-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-extrabold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:border-[#A3E635]">
              <Upload className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Escolher imagem(ns)</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileInputChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => setPlanBPasteOpen((prev) => !prev)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                planBPasteOpen
                  ? 'bg-[#A3E635] text-[#071716] border-[#A3E635]'
                  : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/60 text-slate-800 dark:text-slate-100 hover:border-[#A3E635]'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Colar texto da tabela</span>
            </button>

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

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={extracting || attachedImages.length === 0 || isOverImageCountLimit || isOverTotalSizeLimit}
              onClick={() => void handleExtractImage()}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {extracting
                  ? `Lendo ${attachedImages.length} imagem(ns)… ${elapsedSec}s`
                  : attachedImages.length > 1
                  ? `Extrair dados das ${attachedImages.length} imagens`
                  : 'Extrair dados da imagem para revisão'}
              </span>
            </button>
            {extracting && (
              <button
                type="button"
                onClick={handleCancelExtract}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-extrabold cursor-pointer"
              >
                Cancelar
              </button>
            )}
          </div>
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`rounded-xl px-3.5 py-3 border text-xs font-semibold space-y-2 ${
            feedbackMsg.ok
              ? 'bg-[#A3E635]/15 border-[#A3E635]/50 text-emerald-900 dark:text-[#A3E635]'
              : 'bg-amber-500/15 border-amber-500/45 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              {feedbackMsg.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <p>{feedbackMsg.text}</p>
                {((typeof feedbackMsg.httpCode === 'number' && feedbackMsg.httpCode > 0) ||
                  feedbackMsg.errorCode) && (
                  <p className="text-[10px] font-mono opacity-80">
                    Código recebido:{' '}
                    {typeof feedbackMsg.httpCode === 'number' && feedbackMsg.httpCode > 0
                      ? `HTTP ${feedbackMsg.httpCode}`
                      : ''}
                    {feedbackMsg.errorCode
                      ? `${typeof feedbackMsg.httpCode === 'number' && feedbackMsg.httpCode > 0 ? ' · ' : ''}${feedbackMsg.errorCode}`
                      : ''}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackMsg(null)}
              className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {!feedbackMsg.ok && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPlanBPasteOpen(true)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Colar texto da tabela</span>
              </button>
              <span className="text-[11px] opacity-85">
                ou adicione/edite as linhas manualmente nas tabelas abaixo.
              </span>
            </div>
          )}
        </div>
      )}

      {/* PLANO B VISÍVEL: Colar texto da tabela (extração instantânea sem IA) */}
      {planBPasteOpen && (
        <div className="rounded-2xl border border-[#A3E635]/60 bg-[#A3E635]/10 dark:bg-[#071716]/90 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-[#A3E635] flex items-center gap-1.5">
                <ClipboardPaste className="w-4 h-4" />
                <span>Plano B · Colar texto da tabela (sem IA)</span>
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Cole o texto copiado do WhatsApp, Excel ou planilha (ex.: &quot;1. Yuri 10 capas 8 gols 12 jogos&quot; ou colunas separadas por espaço/Tab). Para goleiros, use uma linha &quot;Goleiros&quot; ou &quot;(G)&quot;.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPlanBPasteOpen(false)}
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-[#112E2B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={6}
            data-capas-plan-b="true"
            value={planBRawText}
            onChange={(e) => setPlanBRawText(e.target.value)}
            placeholder={`Exemplo:\n1. Yuri   12   9   15\n2. Ronyelton - 10 capas - 11 gols - 14 jogos\n\nGoleiros\nDinho (G)   8   0   14   18`}
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] font-mono text-xs text-slate-900 dark:text-white"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPlanBPasteOpen(false)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#112E2B] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={!planBRawText.trim()}
              onClick={handleExtractPlanBText}
              className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Extrair instantaneamente para revisão</span>
            </button>
          </div>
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
