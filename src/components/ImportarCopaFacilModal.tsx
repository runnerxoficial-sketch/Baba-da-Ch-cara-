import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  FileText,
  History,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { PublicPublishResult } from '../services/firestoreSync';
import {
  Associado,
  CampeaoHistorico,
  ClassificacaoImportadaItem,
  ClubStoreState,
  Jogo,
  JogoEvento,
  NivelAcesso,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';
import {
  ParsedCopaFacilBundle,
  parseCopaFacilJsonOrCsv,
  parseCopaFacilText,
  resolveTeamDisplayName,
} from '../utils/copaFacilParser';
import { chaveCanonicaJogo, isValidIsoDateYmd } from '../utils/tournamentEngine';
import { buildRotuloDataFromIso } from '../utils/calendarioAudit';
import { resolveOfficialTeamIdByName } from '../utils/rosterRepair';

interface ImportarCopaFacilModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  store: ClubStoreState;
  hasBackup: boolean;
  initialTargetId?: string;
  onApplyImport: (nextStore: ClubStoreState) => Promise<PublicPublishResult> | void;
  onUndoImport: () => void;
}

type ImportCategory = 'jogos' | 'classificacao' | 'artilharia' | 'cartoes' | 'penalidades';
type MergeMode = 'substituir' | 'mesclar';
type InputMethodTab = 'files' | 'text' | 'json' | 'link';

interface DraftJogo {
  uid: string;
  rodada: number;
  rodadaGlobal?: number;
  fase: 'turno' | 'returno' | 'final';
  rawMandante: string;
  rawVisitante: string;
  timeMandanteId: string;
  timeVisitanteId: string;
  placarMandante: string;
  placarVisitante: string;
  data: string;
  semData?: boolean;
  horario: string;
  status: 'agendado' | 'em_andamento' | 'finalizado' | 'adiado';
}

interface DraftClassificacao {
  uid: string;
  rawTime: string;
  timeId: string;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
}

interface DraftArtilharia {
  uid: string;
  rawJogador: string;
  rawTime: string;
  associadoId: string;
  novoNome: string;
  timeId: string;
  gols: number;
}

interface DraftCartao {
  uid: string;
  rawJogador: string;
  rawTime: string;
  associadoId: string;
  novoNome: string;
  timeId: string;
  amarelos: number;
  vermelhos: number;
}

interface DraftPenalidade {
  uid: string;
  rawJogador: string;
  rawTime: string;
  associadoId: string;
  novoNome: string;
  timeId: string;
  motivo: string;
  jogosSuspensao: number;
}

interface ExtractedApiResponse {
  ok: boolean;
  blockedOrUnrecognized?: boolean;
  message?: string;
  fetchedUrl?: string;
  data?: {
    torneio?: {
      nome?: string;
      ano?: number | null;
      campeao?: string;
      vice?: string;
      artilheiro?: string;
      placarFinal?: string;
    };
    jogos?: Array<{
      rodada?: number;
      rodadaGlobal?: number;
      fase?: string;
      timeMandante?: string;
      timeVisitante?: string;
      placarMandante?: number | null;
      placarVisitante?: number | null;
      data?: string;
      horario?: string;
      status?: string;
    }>;
    classificacao?: Array<{
      time?: string;
      pontos?: number;
      jogos?: number;
      vitorias?: number;
      empates?: number;
      derrotas?: number;
      golsPro?: number;
      golsContra?: number;
    }>;
    artilharia?: Array<{ jogador?: string; time?: string; gols?: number }>;
    cartoes?: Array<{ jogador?: string; time?: string; amarelos?: number; vermelhos?: number }>;
    penalidades?: Array<{
      jogador?: string;
      time?: string;
      motivo?: string;
      jogosSuspensao?: number;
    }>;
  };
}

interface AttachedCopaFacilFile {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  dataBase64: string;
  previewUrl: string;
  isPdf: boolean;
}

const MAX_COPAFACIL_FILES = 8;
const MAX_COPAFACIL_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_COPAFACIL_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    torneio: {
      nome: '2ª Copa Vinícius Moreira',
      ano: 2026,
      campeao: 'Brasil',
      vice: 'Argentina',
      artilheiro: 'Felipe (4 gols)',
      placarFinal: 'Brasil 2 x 1 Argentina',
    },
    classificacao: [
      { time: 'Boca Juniors', pontos: 10, jogos: 4, vitorias: 3, empates: 1, derrotas: 0, golsPro: 8, golsContra: 3 },
      { time: 'River Plate', pontos: 7, jogos: 4, vitorias: 2, empates: 1, derrotas: 1, golsPro: 6, golsContra: 4 },
    ],
    jogos: [
      { rodada: 1, fase: 'turno', timeA: 'Peñarol', placarA: 1, placarB: 2, timeB: 'River Plate' },
      { rodada: 1, fase: 'turno', timeA: 'Boca Juniors', placarA: 1, placarB: 0, timeB: 'Independiente del Valle' },
    ],
    artilharia: [
      { jogador: 'Felipe', time: 'Boca Juniors', gols: 3 },
    ],
  },
  null,
  2
);

function normStr(v: string): string {
  return (v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchTimeId(rawName: string, times: TimeCampeonato[]): string {
  const resolved = resolveTeamDisplayName(rawName);
  const n = normStr(resolved);
  if (!n) return '';

  // 1. Casa pelo nome oficial normalizado (sem criar/renomear time nem usar inclusão frouxa)
  const officialId = resolveOfficialTeamIdByName(resolved) || resolveOfficialTeamIdByName(rawName);
  if (officialId && times.some((t) => t.id === officialId)) {
    return officialId;
  }

  for (const t of times) {
    const tn = normStr(t.nomeTime);
    const ts = normStr(t.sigla || '');
    if (n === tn || (ts && n === ts)) return t.id;
  }
  return '';
}

function matchAssociadoId(
  rawName: string,
  rawTimeId: string,
  associados: Associado[]
): string {
  const n = normStr(rawName);
  if (!n) return '';
  const candidates = rawTimeId
    ? associados.filter((a) => a.timeId === rawTimeId)
    : associados;
  const searchPool = candidates.length > 0 ? [...candidates, ...associados] : associados;

  for (const a of searchPool) {
    if (normStr(a.nome) === n || (a.apelido && normStr(a.apelido) === n)) {
      return a.id;
    }
  }
  for (const a of searchPool) {
    const an = normStr(a.nome);
    const aa = normStr(a.apelido || '');
    if (an.includes(n) || n.includes(an) || (aa && (aa.includes(n) || n.includes(aa)))) {
      return a.id;
    }
  }
  return '';
}

export function normalizeDateToIso(
  rawDate?: string | null,
  defaultYear = '2026'
): string | undefined {
  const d = (rawDate || '').trim();
  if (!d) return undefined;
  const isoMatch = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const candidate = isoMatch[0];
    return isValidIsoDateYmd(candidate) ? candidate : undefined;
  }
  const brMatch = d.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
  if (brMatch) {
    const year = brMatch[3] || defaultYear;
    const candidate = `${year}-${brMatch[2]}-${brMatch[1]}`;
    return isValidIsoDateYmd(candidate) ? candidate : undefined;
  }
  return undefined;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function fileToCopaFacilPayload(file: File): Promise<AttachedCopaFacilFile> {
  const rawType = (file.type || '').toLowerCase();
  const inferredMime =
    rawType ||
    (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');

  if (!ALLOWED_COPAFACIL_MIMES.has(inferredMime)) {
    throw new Error(
      `Formato não aceito em "${file.name}". Envie apenas PNG, JPG, WEBP ou PDF.`
    );
  }
  if (file.size > MAX_COPAFACIL_FILE_BYTES) {
    throw new Error(
      `O arquivo "${file.name}" tem ${formatFileSize(file.size)} (limite de 10 MB por arquivo).`
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error(`Não foi possível ler o arquivo "${file.name}".`));
        return;
      }
      const mimeMatch = dataUrl
        .slice(0, commaIdx)
        .match(/data:([a-zA-Z0-9.+/-]+);base64/);
      const mimeType = (mimeMatch?.[1] || inferredMime).toLowerCase();
      resolve({
        id: `cf-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name || `print-${Date.now()}.png`,
        sizeBytes: file.size,
        mimeType,
        dataBase64: dataUrl.slice(commaIdx + 1),
        previewUrl: dataUrl,
        isPdf: mimeType === 'application/pdf',
      });
    };
    reader.onerror = () => reject(new Error(`Falha ao carregar "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function ImportarCopaFacilModal({
  open,
  onClose,
  nivelAcesso,
  store,
  hasBackup,
  initialTargetId = 'atual',
  onApplyImport,
  onUndoImport,
}: ImportarCopaFacilModalProps) {
  const savedLink = store.copaFacilMeta?.link || store.campeonatoAtual.linkCopaFacil || '';
  const ultimaImportacao = store.copaFacilMeta?.ultimaImportacaoEm || null;

  const [targetId, setTargetId] = useState<string>(initialTargetId || 'atual');
  const [inputTab, setInputTab] = useState<InputMethodTab>('files');
  const [linkInput, setLinkInput] = useState(savedLink);
  const [pasteText, setPasteText] = useState('');
  const [jsonCsvInput, setJsonCsvInput] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<AttachedCopaFacilFile[]>([]);

  const [loading, setLoading] = useState(false);
  const [loadingSource, setLoadingSource] = useState<'files' | 'text' | 'link' | null>(null);
  const [savingImport, setSavingImport] = useState(false);
  const [linkBlocked, setLinkBlocked] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [unmatchedWarnings, setUnmatchedWarnings] = useState<string[]>([]);
  const [confirmUnmatchedSave, setConfirmUnmatchedSave] = useState(false);

  // Campos editáveis para edição histórica (quando targetId !== 'atual')
  const [histRotulo, setHistRotulo] = useState('');
  const [histTema, setHistTema] = useState('');
  const [histNomeCopa, setHistNomeCopa] = useState('Copa Baba da Chácara');
  const [histAno, setHistAno] = useState('');
  const [histSemestre, setHistSemestre] = useState('');
  const [histCampeao, setHistCampeao] = useState('');
  const [histVice, setHistVice] = useState('');
  const [histArtilheiro, setHistArtilheiro] = useState('');
  const [histPlacarFinal, setHistPlacarFinal] = useState('');
  const [histParticipantes, setHistParticipantes] = useState('');
  const [histObservacoes, setHistObservacoes] = useState('');

  // Rascunhos editáveis após extração
  const [hasPreview, setHasPreview] = useState(false);
  const [activeCategory, setActiveCategory] = useState<ImportCategory>('jogos');
  const [draftJogos, setDraftJogos] = useState<DraftJogo[]>([]);
  const [draftClassificacao, setDraftClassificacao] = useState<DraftClassificacao[]>([]);
  const [draftArtilharia, setDraftArtilharia] = useState<DraftArtilharia[]>([]);
  const [draftCartoes, setDraftCartoes] = useState<DraftCartao[]>([]);
  const [draftPenalidades, setDraftPenalidades] = useState<DraftPenalidade[]>([]);

  const [includeCat, setIncludeCat] = useState<Record<ImportCategory, boolean>>({
    jogos: true,
    classificacao: true,
    artilharia: true,
    cartoes: true,
    penalidades: true,
  });

  const [mergeMode, setMergeMode] = useState<Record<ImportCategory, MergeMode>>({
    jogos: 'mesclar',
    classificacao: 'substituir',
    artilharia: 'substituir',
    cartoes: 'substituir',
    penalidades: 'substituir',
  });

  const isHistoricalTarget = targetId !== 'atual';

  const historicalChoices = useMemo(
    () => store.campeoesHistoricos.filter((c) => c.id !== 'hist-12'),
    [store.campeoesHistoricos]
  );

  const selectedHistRecord = useMemo(
    () =>
      isHistoricalTarget && targetId !== '__new_hist__'
        ? store.campeoesHistoricos.find((c) => c.id === targetId) || null
        : null,
    [isHistoricalTarget, targetId, store.campeoesHistoricos]
  );

  useEffect(() => {
    if (!open) return;
    setTargetId(initialTargetId || 'atual');
    setErrorMsg('');
    setStatusMsg('');
    setLinkBlocked(false);
    setUnmatchedWarnings([]);
    setConfirmUnmatchedSave(false);
  }, [open, initialTargetId]);

  useEffect(() => {
    if (!open) return;
    if (targetId === 'atual') return;
    if (targetId === '__new_hist__') {
      setHistRotulo('Edição Histórica');
      setHistTema('');
      setHistNomeCopa('Copa Baba da Chácara');
      setHistAno('2026');
      setHistSemestre('');
      setHistCampeao('');
      setHistVice('');
      setHistArtilheiro('');
      setHistPlacarFinal('');
      setHistParticipantes('');
      setHistObservacoes('');
      return;
    }
    const found = store.campeoesHistoricos.find((c) => c.id === targetId);
    if (found) {
      setHistRotulo(found.rotuloEdicao || '');
      setHistTema(found.temaCampeonato || '');
      setHistNomeCopa(found.nomeCopa || 'Copa Baba da Chácara');
      setHistAno(found.ano ? String(found.ano) : '');
      setHistSemestre(found.semestre ? String(found.semestre) : '');
      setHistCampeao(found.nomeTimeCampeao === 'A preencher' ? '' : found.nomeTimeCampeao || '');
      setHistVice(found.nomeVice === 'A preencher' ? '' : found.nomeVice || '');
      setHistArtilheiro(found.artilheiro === 'A preencher' ? '' : found.artilheiro || '');
      setHistPlacarFinal(found.placarFinal || '');
      setHistParticipantes((found.timesParticipantes || []).join(', '));
      setHistObservacoes(found.observacoes || '');
      if (found.linkCopaFacil) setLinkInput(found.linkCopaFacil);
    }
  }, [open, targetId, store.campeoesHistoricos]);

  // Suporte global a Ctrl+V de imagem enquanto o modal está aberto
  useEffect(() => {
    if (!open || nivelAcesso !== 'direcao') return;
    const handleGlobalPaste = async (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imageItem = items.find((it) => it.type.startsWith('image/'));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      if (attachedFiles.length >= MAX_COPAFACIL_FILES) {
        setErrorMsg(`Limite de ${MAX_COPAFACIL_FILES} arquivos atingido. Remova um item para colar outro.`);
        return;
      }
      try {
        const namedFile = new File(
          [file],
          file.name && file.name !== 'image.png'
            ? file.name
            : `print-copafacil-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`,
          { type: file.type || 'image/png' }
        );
        const payload = await fileToCopaFacilPayload(namedFile);
        setAttachedFiles((prev) => [...prev, payload].slice(0, MAX_COPAFACIL_FILES));
        setInputTab('files');
        setErrorMsg('');
        setStatusMsg('Print colado da área de transferência (Ctrl+V)! Clique em "Extrair Dados com IA".');
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Não foi possível carregar a imagem colada.'
        );
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [open, nivelAcesso, attachedFiles.length]);

  const totalPreviewCount =
    draftJogos.length +
    draftClassificacao.length +
    draftArtilharia.length +
    draftCartoes.length +
    draftPenalidades.length;

  const sortedAssociados = useMemo(
    () => [...store.associados].sort((a, b) => a.nome.localeCompare(b.nome)),
    [store.associados]
  );

  if (!open || nivelAcesso !== 'direcao') return null;

  const populatePreviewFromData = (
    data: NonNullable<ExtractedApiResponse['data']> | ParsedCopaFacilBundle
  ) => {
    const times = store.times;
    const assocList = store.associados;

    const jList: DraftJogo[] = (data.jogos || []).map((j, idx) => {
      const mRaw = resolveTeamDisplayName(j.timeMandante || '');
      const vRaw = resolveTeamDisplayName(j.timeVisitante || '');
      const mId = isHistoricalTarget ? '' : matchTimeId(mRaw, times);
      const vId = isHistoricalTarget ? '' : matchTimeId(vRaw, times);
      const pm =
        j.placarMandante === null || j.placarMandante === undefined
          ? ''
          : String(j.placarMandante);
      const pv =
        j.placarVisitante === null || j.placarVisitante === undefined
          ? ''
          : String(j.placarVisitante);
      const faseRaw = normStr(j.fase || '');
      const fase: DraftJogo['fase'] = faseRaw.includes('final')
        ? 'final'
        : faseRaw.includes('returno')
        ? 'returno'
        : 'turno';
      const statusRaw = normStr(j.status || '');
      const status: DraftJogo['status'] =
        pm !== '' && pv !== ''
          ? 'finalizado'
          : statusRaw.includes('andamento')
          ? 'em_andamento'
          : statusRaw.includes('adiado')
          ? 'adiado'
          : 'agendado';

      const defaultYear = store.campeonatoAtual.dataInicio?.slice(0, 4) || '2026';
      const parsedIso = normalizeDateToIso(j.data, defaultYear);
      const existingSameConfronto =
        !isHistoricalTarget && mId && vId
          ? store.jogos.find(
              (ex) =>
                ex.fase === fase &&
                ((ex.timeMandanteId === mId && ex.timeVisitanteId === vId) ||
                  (ex.timeMandanteId === vId && ex.timeVisitanteId === mId)) &&
                isValidIsoDateYmd(ex.dataIso)
            )
          : undefined;
      const resolvedDataIso =
        parsedIso ||
        (existingSameConfronto?.dataIso ? existingSameConfronto.dataIso.slice(0, 10) : '');

      return {
        uid: `dj-${idx}-${Date.now()}`,
        rodada: Number(j.rodada) || (fase === 'final' ? 4 : 1),
        rodadaGlobal: j.rodadaGlobal !== undefined ? Number(j.rodadaGlobal) : undefined,
        fase,
        rawMandante: mRaw,
        rawVisitante: vRaw,
        timeMandanteId: mId,
        timeVisitanteId: vId,
        placarMandante: pm,
        placarVisitante: pv,
        data: resolvedDataIso || '',
        semData: !resolvedDataIso,
        horario: j.horario || '',
        status,
      };
    });

    const cList: DraftClassificacao[] = (data.classificacao || []).map((c, idx) => {
      const rawT = resolveTeamDisplayName(c.time || '');
      return {
        uid: `dc-${idx}-${Date.now()}`,
        rawTime: rawT,
        timeId: isHistoricalTarget ? '' : matchTimeId(rawT, times),
        pontos: Number(c.pontos) || 0,
        jogos: Number(c.jogos) || 0,
        vitorias: Number(c.vitorias) || 0,
        empates: Number(c.empates) || 0,
        derrotas: Number(c.derrotas) || 0,
        golsPro: Number(c.golsPro) || 0,
        golsContra: Number(c.golsContra) || 0,
      };
    });

    const aList: DraftArtilharia[] = (data.artilharia || []).map((a, idx) => {
      const rawT = resolveTeamDisplayName(a.time || '');
      const tId = isHistoricalTarget ? '' : matchTimeId(rawT, times);
      const assocId = isHistoricalTarget ? '' : matchAssociadoId(a.jogador || '', tId, assocList);
      return {
        uid: `da-${idx}-${Date.now()}`,
        rawJogador: a.jogador || '',
        rawTime: rawT,
        associadoId: assocId,
        novoNome: a.jogador || '',
        timeId: tId || (!isHistoricalTarget ? assocList.find((x) => x.id === assocId)?.timeId || '' : ''),
        gols: Math.max(0, Number(a.gols) || 0),
      };
    });

    const kList: DraftCartao[] = (data.cartoes || []).map((c, idx) => {
      const rawT = resolveTeamDisplayName(c.time || '');
      const tId = isHistoricalTarget ? '' : matchTimeId(rawT, times);
      const assocId = isHistoricalTarget ? '' : matchAssociadoId(c.jogador || '', tId, assocList);
      return {
        uid: `dk-${idx}-${Date.now()}`,
        rawJogador: c.jogador || '',
        rawTime: rawT,
        associadoId: assocId,
        novoNome: c.jogador || '',
        timeId: tId || (!isHistoricalTarget ? assocList.find((x) => x.id === assocId)?.timeId || '' : ''),
        amarelos: Math.max(0, Number(c.amarelos) || 0),
        vermelhos: Math.max(0, Number(c.vermelhos) || 0),
      };
    });

    const pList: DraftPenalidade[] = (data.penalidades || []).map((p, idx) => {
      const rawT = resolveTeamDisplayName(p.time || '');
      const tId = isHistoricalTarget ? '' : matchTimeId(rawT, times);
      const assocId = isHistoricalTarget ? '' : matchAssociadoId(p.jogador || '', tId, assocList);
      return {
        uid: `dp-${idx}-${Date.now()}`,
        rawJogador: p.jogador || '',
        rawTime: rawT,
        associadoId: assocId,
        novoNome: p.jogador || '',
        timeId: tId || (!isHistoricalTarget ? assocList.find((x) => x.id === assocId)?.timeId || '' : ''),
        motivo: p.motivo || 'Penalidade importada do Copa Fácil',
        jogosSuspensao: Math.max(1, Number(p.jogosSuspensao) || 1),
      };
    });

    // Autopopula metadados históricos se detectados
    if (isHistoricalTarget) {
      const tInfo = data.torneio;
      if (tInfo?.nome && !histTema.trim()) {
        setHistTema(tInfo.nome);
      }
      if (tInfo?.ano && !histAno.trim()) {
        setHistAno(String(tInfo.ano));
      }
      if (tInfo?.campeao) {
        setHistCampeao(tInfo.campeao);
      } else if (cList.length > 0 && !histCampeao.trim()) {
        setHistCampeao(cList[0].rawTime);
      }
      if (tInfo?.vice) {
        setHistVice(tInfo.vice);
      } else if (cList.length > 1 && !histVice.trim()) {
        setHistVice(cList[1].rawTime);
      }
      if (tInfo?.artilheiro) {
        setHistArtilheiro(tInfo.artilheiro);
      } else if (aList.length > 0 && !histArtilheiro.trim()) {
        const top = [...aList].sort((x, y) => y.gols - x.gols)[0];
        if (top) setHistArtilheiro(`${top.rawJogador} (${top.gols} gols)`);
      }
      if (tInfo?.placarFinal) {
        setHistPlacarFinal(tInfo.placarFinal);
      } else {
        const finalJ = jList.find((j) => j.fase === 'final' && j.placarMandante !== '' && j.placarVisitante !== '');
        if (finalJ) {
          setHistPlacarFinal(
            `${finalJ.rawMandante} ${finalJ.placarMandante} × ${finalJ.placarVisitante} ${finalJ.rawVisitante}`
          );
        }
      }
      if (!histParticipantes.trim() && cList.length > 0) {
        setHistParticipantes(cList.map((c) => c.rawTime).filter(Boolean).join(', '));
      }
    }

    setDraftJogos(jList);
    setDraftClassificacao(cList);
    setDraftArtilharia(aList);
    setDraftCartoes(kList);
    setDraftPenalidades(pList);
    setIncludeCat({
      jogos: jList.length > 0,
      classificacao: cList.length > 0,
      artilharia: aList.length > 0,
      cartoes: kList.length > 0,
      penalidades: pList.length > 0,
    });

    const firstWithData: ImportCategory =
      jList.length > 0
        ? 'jogos'
        : cList.length > 0
        ? 'classificacao'
        : aList.length > 0
        ? 'artilharia'
        : kList.length > 0
        ? 'cartoes'
        : 'penalidades';
    setActiveCategory(firstWithData);
    setHasPreview(true);
  };

  const handleFetchByLink = async (targetUrl?: string) => {
    const urlToFetch = (targetUrl ?? linkInput).trim();
    if (!urlToFetch) {
      setErrorMsg('Cole o link público do Copa Fácil primeiro.');
      return;
    }
    setLoading(true);
    setLoadingSource('link');
    setLinkBlocked(false);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/copafacil/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlToFetch }),
      });
      const rawText = await resp.text();
      let json: ExtractedApiResponse = { ok: false };
      try {
        json = JSON.parse(rawText) as ExtractedApiResponse;
      } catch {
        json = {
          ok: false,
          message:
            'O servidor retornou uma resposta inesperada ao ler o link. Use "Colar Texto / Tabela" ou "Print / Imagem".',
        };
      }
      if (!resp.ok || !json.ok || !json.data) {
        setLinkBlocked(true);
        setErrorMsg(
          json.message ||
            'O Copa Fácil bloqueou a leitura direta do link (página dinâmica). Use "Colar Texto / Tabela" ou "Print / Imagem (Ctrl+V)".'
        );
        return;
      }
      populatePreviewFromData(json.data);
      setStatusMsg('Dados extraídos do link! Confira na pré-visualização abaixo antes de salvar.');
    } catch {
      setLinkBlocked(true);
      setErrorMsg(
        'Não foi possível ler o link automaticamente. Use "Colar Texto / Tabela" ou "Print / Imagem (Ctrl+V)" abaixo.'
      );
    } finally {
      setLoading(false);
      setLoadingSource(null);
    }
  };

  const handleFilesUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = '';
    if (incoming.length === 0) return;

    const remainingSlots = Math.max(0, MAX_COPAFACIL_FILES - attachedFiles.length);
    if (remainingSlots === 0) {
      setErrorMsg(`Limite de ${MAX_COPAFACIL_FILES} arquivos atingido. Remova um arquivo para anexar outro.`);
      return;
    }

    const toProcess = incoming.slice(0, remainingSlots);
    const ignoredCount = incoming.length - toProcess.length;

    try {
      const loaded = await Promise.all(toProcess.map((f) => fileToCopaFacilPayload(f)));
      setAttachedFiles((prev) => [...prev, ...loaded].slice(0, MAX_COPAFACIL_FILES));
      setErrorMsg(
        ignoredCount > 0
          ? `Apenas os primeiros ${toProcess.length} arquivo(s) foram adicionados (máximo de ${MAX_COPAFACIL_FILES}).`
          : ''
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar um dos arquivos selecionados.'
      );
    }
  };

  const handleExtractWithAI = async (mode: 'files' | 'text') => {
    const hasFiles = mode === 'files' && attachedFiles.length > 0;
    const textBody = pasteText.trim();
    if (mode === 'files' && !hasFiles && !textBody) {
      setErrorMsg('Anexe pelo menos 1 print (ou cole com Ctrl+V) ou PDF.');
      return;
    }
    if (mode === 'text' && !textBody) {
      setErrorMsg('Cole o texto ou tabela do Copa Fácil primeiro.');
      return;
    }

    setLoading(true);
    setLoadingSource(mode);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/copafacil/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textBody,
          files:
            mode === 'files'
              ? attachedFiles.map((f) => ({
                  name: f.name,
                  mimeType: f.mimeType,
                  dataBase64: f.dataBase64,
                }))
              : [],
        }),
      });
      const rawText = await resp.text();
      let json: ExtractedApiResponse = { ok: false };
      try {
        json = JSON.parse(rawText) as ExtractedApiResponse;
      } catch {
        json = {
          ok: false,
          message:
            'A leitura por IA retornou uma resposta inválida. Tente novamente ou use "Colar Texto / Tabela".',
        };
      }
      if (!resp.ok || !json.ok || !json.data) {
        setErrorMsg(
          json.message ||
            'A leitura automática por IA falhou ou não está disponível no momento. Você pode usar "Colar Texto / Tabela" (extração instantânea offline) ou "JSON / CSV".'
        );
        return;
      }
      populatePreviewFromData(json.data);
      setStatusMsg('Leitura por IA concluída! Revise cada aba abaixo antes de confirmar.');
    } catch {
      setErrorMsg(
        'Falha de conexão com a leitura por IA. Use a aba "Colar Texto / Tabela" (instantânea offline) ou "JSON / CSV".'
      );
    } finally {
      setLoading(false);
      setLoadingSource(null);
    }
  };

  const handleParseTextOffline = () => {
    const raw = pasteText.trim();
    if (!raw) {
      setErrorMsg('Cole o texto da tabela, jogos, placares ou artilharia antes de extrair.');
      return;
    }
    setErrorMsg('');
    setStatusMsg('');
    const parsed = parseCopaFacilText(raw);
    const total =
      parsed.jogos.length +
      parsed.classificacao.length +
      parsed.artilharia.length +
      parsed.cartoes.length +
      parsed.penalidades.length;
    if (total === 0) {
      setErrorMsg(
        'Não foi possível identificar jogos ou classificação no formato colado. Tente colar linhas como "Boca Juniors 2 x 1 Peñarol" ou use o botão "Extrair com IA".'
      );
      return;
    }
    populatePreviewFromData(parsed);
    setStatusMsg(
      `Extração instantânea concluída (${total} registro(s))! Confira os dados abaixo antes de salvar.`
    );
  };

  const handleUploadJsonCsvFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      setJsonCsvInput(content);
      setErrorMsg('');
      setStatusMsg(`Arquivo "${file.name}" carregado! Clique em "Ler JSON / CSV".`);
    } catch {
      setErrorMsg(`Não foi possível ler o arquivo "${file.name}".`);
    }
  };

  const handleParseJsonOrCsv = () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const parsed = parseCopaFacilJsonOrCsv(jsonCsvInput);
      const total =
        parsed.jogos.length +
        parsed.classificacao.length +
        parsed.artilharia.length +
        parsed.cartoes.length +
        parsed.penalidades.length;
      if (total === 0) {
        setErrorMsg('O JSON/CSV foi lido, mas nenhum jogo, classificação ou artilheiro foi encontrado.');
        return;
      }
      populatePreviewFromData(parsed);
      setStatusMsg(`JSON/CSV carregado (${total} registro(s))! Confira a pré-visualização abaixo.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Formato JSON/CSV inválido. Confira a estrutura ou use "Inserir Exemplo".'
      );
    }
  };

  const handleAddBlankJogo = () => {
    setDraftJogos((prev) => [
      ...prev,
      {
        uid: `dj-manual-${Date.now()}`,
        rodada: 1,
        fase: 'turno',
        rawMandante: isHistoricalTarget ? 'Time 1' : '',
        rawVisitante: isHistoricalTarget ? 'Time 2' : '',
        timeMandanteId: '',
        timeVisitanteId: '',
        placarMandante: '',
        placarVisitante: '',
        data: '',
        horario: '16:00',
        status: 'agendado',
      },
    ]);
    setIncludeCat((prev) => ({ ...prev, jogos: true }));
    setHasPreview(true);
    setConfirmUnmatchedSave(false);
  };

  const handleAddBlankClassificacao = () => {
    setDraftClassificacao((prev) => [
      ...prev,
      {
        uid: `dc-manual-${Date.now()}`,
        rawTime: isHistoricalTarget ? 'Novo Time' : '',
        timeId: '',
        pontos: 0,
        jogos: 0,
        vitorias: 0,
        empates: 0,
        derrotas: 0,
        golsPro: 0,
        golsContra: 0,
      },
    ]);
    setIncludeCat((prev) => ({ ...prev, classificacao: true }));
    setHasPreview(true);
  };

  const applyHistPreset = (preset: 'vm2' | 'america' | 'nordeste') => {
    setTargetId('__new_hist__');
    if (preset === 'vm2') {
      setHistRotulo('2ª Copa Vinícius Moreira');
      setHistTema('2ª Copa Vinícius Moreira');
      setHistNomeCopa('Copa Vinícius Moreira');
      setHistAno('2026');
      setHistSemestre('1');
    } else if (preset === 'america') {
      setHistRotulo('Edição Histórica');
      setHistTema('Copa América');
      setHistNomeCopa('Copa Baba da Chácara');
    } else {
      setHistRotulo('Edição Histórica');
      setHistTema('Copa do Nordeste');
      setHistNomeCopa('Copa Baba da Chácara');
    }
  };

  const handleConfirmImport = async () => {
    setErrorMsg('');
    const nowIso = new Date().toISOString();
    const cleanSavedLink = linkInput.trim() || savedLink;

    // FLUXO 1: TORNEIO HISTÓRICO (não altera campeonatoAtual nem jogos atuais)
    if (isHistoricalTarget) {
      const classificacaoSnapshot =
        includeCat.classificacao && draftClassificacao.length > 0
          ? draftClassificacao
              .map((c, idx) => ({
                posicao: idx + 1,
                timeNome: (c.rawTime || '').trim() || `Time ${idx + 1}`,
                pontos: c.pontos,
                jogos: c.jogos,
                vitorias: c.vitorias,
                empates: c.empates,
                derrotas: c.derrotas,
                golsPro: c.golsPro,
                golsContra: c.golsContra,
              }))
              .filter((r) => Boolean(r.timeNome))
          : selectedHistRecord?.classificacaoSnapshot;

      const jogosSnapshot =
        includeCat.jogos && draftJogos.length > 0
          ? draftJogos
              .map((dj) => ({
                rodada: dj.rodada,
                fase: dj.fase,
                timeA: (dj.rawMandante || '').trim(),
                timeB: (dj.rawVisitante || '').trim(),
                placarA: dj.placarMandante !== '' ? Number(dj.placarMandante) : null,
                placarB: dj.placarVisitante !== '' ? Number(dj.placarVisitante) : null,
                data: dj.data || undefined,
              }))
              .filter((j) => j.timeA && j.timeB)
          : selectedHistRecord?.jogosSnapshot;

      const artilhariaSnapshot =
        includeCat.artilharia && draftArtilharia.length > 0
          ? draftArtilharia
              .map((a) => ({
                jogador: (a.novoNome || a.rawJogador || '').trim(),
                time: (a.rawTime || '').trim() || undefined,
                gols: a.gols,
              }))
              .filter((a) => a.jogador)
          : selectedHistRecord?.artilhariaSnapshot;

      const participantesList = histParticipantes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const finalParticipantes =
        participantesList.length > 0
          ? participantesList
          : classificacaoSnapshot && classificacaoSnapshot.length > 0
          ? classificacaoSnapshot.map((r) => r.timeNome)
          : selectedHistRecord?.timesParticipantes || [];

      const campeaoFinal =
        histCampeao.trim() ||
        classificacaoSnapshot?.[0]?.timeNome ||
        selectedHistRecord?.nomeTimeCampeao ||
        'A preencher';
      const viceFinal =
        histVice.trim() ||
        classificacaoSnapshot?.[1]?.timeNome ||
        selectedHistRecord?.nomeVice ||
        'A preencher';
      const artilheiroFinal =
        histArtilheiro.trim() ||
        (artilhariaSnapshot && artilhariaSnapshot[0]
          ? `${artilhariaSnapshot[0].jogador} (${artilhariaSnapshot[0].gols} gols)`
          : selectedHistRecord?.artilheiro || 'A preencher');

      const semNum: 1 | 2 | null =
        histSemestre === '1' ? 1 : histSemestre === '2' ? 2 : null;
      const anoNum = histAno.trim() ? Number(histAno) || null : null;

      let nextCampeoes = [...store.campeoesHistoricos];
      if (targetId === '__new_hist__') {
        const newHist: CampeaoHistorico = {
          id: `hist-cf-${Date.now()}`,
          numeroEdicao: null,
          rotuloEdicao: histRotulo.trim() || 'Edição Histórica',
          semestre: semNum,
          ano: anoNum,
          temaCampeonato: histTema.trim() || histRotulo.trim() || 'Torneio Histórico',
          nomeCopa: histNomeCopa.trim() || 'Copa Baba da Chácara',
          formato: selectedHistRecord?.formato || 'Importado via Copa Fácil',
          nomeTimeCampeao: campeaoFinal,
          nomeVice: viceFinal,
          artilheiro: artilheiroFinal,
          placarFinal: histPlacarFinal.trim() || undefined,
          observacoes:
            histObservacoes.trim() || 'Dados importados pelo módulo Copa Fácil.',
          timesParticipantes: finalParticipantes,
          jogadoresCampeoes: [],
          elencoDetalhado: [],
          classificacaoSnapshot,
          jogosSnapshot,
          artilhariaSnapshot,
          linkCopaFacil: cleanSavedLink || undefined,
          importadoEm: nowIso,
        };
        nextCampeoes = [newHist, ...nextCampeoes];
      } else {
        nextCampeoes = nextCampeoes.map((item) =>
          item.id === targetId
            ? {
                ...item,
                rotuloEdicao: histRotulo.trim() || item.rotuloEdicao,
                temaCampeonato: histTema.trim() || item.temaCampeonato,
                nomeCopa: histNomeCopa.trim() || item.nomeCopa,
                ano: anoNum !== null ? anoNum : item.ano,
                semestre: semNum !== null ? semNum : item.semestre,
                nomeTimeCampeao: campeaoFinal,
                nomeVice: viceFinal,
                artilheiro: artilheiroFinal,
                placarFinal: histPlacarFinal.trim() || item.placarFinal,
                observacoes: histObservacoes.trim() || item.observacoes,
                timesParticipantes: finalParticipantes,
                classificacaoSnapshot,
                jogosSnapshot,
                artilhariaSnapshot,
                linkCopaFacil: cleanSavedLink || item.linkCopaFacil,
                importadoEm: nowIso,
                confirmar: false,
              }
            : item
        );
      }

      const nextStoreHist: ClubStoreState = {
        ...store,
        campeoesHistoricos: nextCampeoes,
        copaFacilMeta: {
          link: cleanSavedLink,
          ultimaImportacaoEm: nowIso,
        },
      };

      setSavingImport(true);
      try {
        const res = await onApplyImport(nextStoreHist);
        if (res && !res.ok && !res.queued) {
          setErrorMsg(res.message || 'Falha ao publicar a edição histórica no Firestore.');
          return;
        }
        setHasPreview(false);
        setStatusMsg(
          'Torneio histórico salvo em Galeria de Campeões e sincronizado sem alterar o campeonato atual!'
        );
      } finally {
        setSavingImport(false);
      }
      return;
    }

    // FLUXO 2: CAMPEONATO ATUAL (12º Campeonato) — trava criação/renomeação de times e exige confirmação se algo não casar
    const validTeamIds = new Set(store.times.map((t) => t.id));
    const warnings: string[] = [];

    if (includeCat.jogos) {
      draftJogos.forEach((j, idx) => {
        if (!j.timeMandanteId || !validTeamIds.has(j.timeMandanteId)) {
          warnings.push(`Jogo #${idx + 1}: time mandante "${j.rawMandante || 'vazio'}" não casado.`);
        }
        if (!j.timeVisitanteId || !validTeamIds.has(j.timeVisitanteId)) {
          warnings.push(`Jogo #${idx + 1}: time visitante "${j.rawVisitante || 'vazio'}" não casado.`);
        }
        if (j.timeMandanteId && j.timeVisitanteId && j.timeMandanteId === j.timeVisitanteId) {
          warnings.push(`Jogo #${idx + 1}: mandante e visitante são o mesmo time.`);
        }
      });
    }
    if (includeCat.classificacao) {
      draftClassificacao.forEach((c, idx) => {
        if (!c.timeId || !validTeamIds.has(c.timeId)) {
          warnings.push(`Classificação #${idx + 1}: time "${c.rawTime || 'vazio'}" não casado.`);
        }
      });
    }
    if (includeCat.artilharia) {
      draftArtilharia.forEach((a, idx) => {
        if (a.rawTime.trim() && (!a.timeId || !validTeamIds.has(a.timeId))) {
          warnings.push(`Artilharia #${idx + 1} (${a.rawJogador}): time "${a.rawTime}" não casado.`);
        }
      });
    }
    if (includeCat.cartoes) {
      draftCartoes.forEach((c, idx) => {
        if (c.rawTime.trim() && (!c.timeId || !validTeamIds.has(c.timeId))) {
          warnings.push(`Cartão #${idx + 1} (${c.rawJogador}): time "${c.rawTime}" não casado.`);
        }
      });
    }
    if (includeCat.penalidades) {
      draftPenalidades.forEach((p, idx) => {
        if (!p.timeId || !validTeamIds.has(p.timeId)) {
          warnings.push(`Penalidade #${idx + 1}: time "${p.rawTime || 'vazio'}" não casado.`);
        }
      });
    }

    if (warnings.length > 0 && !confirmUnmatchedSave) {
      setUnmatchedWarnings(warnings);
      setErrorMsg(
        'Há itens não casados com os 5 times oficiais. Revise ou confirme abaixo antes de publicar.'
      );
      return;
    }

    const nextAssociados: Associado[] = [...store.associados];
    const createdByKey = new Map<string, string>();

    const ensurePlayer = (
      associadoId: string,
      novoNome: string,
      timeId: string
    ): string => {
      if (associadoId && associadoId !== '__new__') return associadoId;
      const cleanName = novoNome.trim();
      if (!cleanName) return '';
      const key = `${normStr(cleanName)}_${timeId}`;
      if (createdByKey.has(key)) return createdByKey.get(key)!;

      const existing = nextAssociados.find((a) => normStr(a.nome) === normStr(cleanName));
      if (existing) return existing.id;

      const newId = `assoc-cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const novo: Associado = {
        id: newId,
        nome: cleanName,
        apelido: cleanName.split(' ')[0] || cleanName,
        telefone: '',
        email: '',
        posicao: 'Linha',
        perfil: 'visitante',
        ehAssociadoOficial: false,
        cargoDirecao: 'Visitante Campeonato',
        timeId: timeId || undefined,
        ehGoleiro: false,
        ehCapitao: false,
        status: 'ativo',
        aprovado: true,
        dataEntrada: new Date().toISOString().slice(0, 10),
      };
      nextAssociados.push(novo);
      createdByKey.set(key, newId);
      return newId;
    };

    // 1. JOGOS
    let nextJogos: Jogo[] = [...store.jogos];
    let nextSumulas: SumulaJogo[] = [...store.sumulas];
    let nextClassificacaoImportada: ClassificacaoImportadaItem[] | null | undefined =
      store.classificacaoImportada ?? null;
    const finalizedGameIds = new Set<string>();
    const ignoredOverwriteWarnings: string[] = [];

    if (includeCat.jogos && draftJogos.length > 0) {
      const validDraftJogos = draftJogos.filter(
        (j) =>
          j.timeMandanteId &&
          j.timeVisitanteId &&
          j.timeMandanteId !== j.timeVisitanteId &&
          validTeamIds.has(j.timeMandanteId) &&
          validTeamIds.has(j.timeVisitanteId)
      );

      const isFinalizadoComPlacar = (j?: Jogo | null): boolean =>
        Boolean(
          j &&
            j.status === 'finalizado' &&
            j.placarMandante !== null &&
            j.placarMandante !== undefined &&
            j.placarVisitante !== null &&
            j.placarVisitante !== undefined
        );

      const defaultYear = store.campeonatoAtual.dataInicio?.slice(0, 4) || '2026';
      const findExistingSameConfronto = (
        fase: Jogo['fase'],
        timeMandanteId: string,
        timeVisitanteId: string,
        rodada: number
      ) => {
        const draftKey = chaveCanonicaJogo({
          fase,
          rodada,
          timeMandanteId,
          timeVisitanteId,
        });
        const byCanonical = store.jogos.find((ex) => chaveCanonicaJogo(ex) === draftKey);
        if (byCanonical) return byCanonical;
        return store.jogos.find(
          (ex) =>
            ex.fase === fase &&
            ex.rodada === rodada &&
            ((ex.timeMandanteId === timeMandanteId && ex.timeVisitanteId === timeVisitanteId) ||
              (ex.timeMandanteId === timeVisitanteId && ex.timeVisitanteId === timeMandanteId))
        );
      };

      if (mergeMode.jogos === 'substituir') {
        const mappedByKey = new Map<string, Jogo>();
        validDraftJogos.forEach((dj, idx) => {
          const draftKey = chaveCanonicaJogo({
            fase: dj.fase,
            rodada: dj.rodada,
            timeMandanteId: dj.timeMandanteId,
            timeVisitanteId: dj.timeVisitanteId,
          });
          const existingMatch = findExistingSameConfronto(
            dj.fase,
            dj.timeMandanteId,
            dj.timeVisitanteId,
            dj.rodada
          );
          if (
            existingMatch &&
            isFinalizadoComPlacar(existingMatch) &&
            (existingMatch.fase !== dj.fase || existingMatch.rodada !== dj.rodada)
          ) {
            const labelM = dj.rawMandante || dj.timeMandanteId;
            const labelV = dj.rawVisitante || dj.timeVisitanteId;
            ignoredOverwriteWarnings.push(
              `${labelM} × ${labelV} (${dj.fase}, R${dj.rodada}): jogo ignorado para não sobrescrever resultado existente.`
            );
            mappedByKey.set(chaveCanonicaJogo(existingMatch), existingMatch);
            return;
          }
          const pmRaw = dj.placarMandante !== '' ? Number(dj.placarMandante) : null;
          const pvRaw = dj.placarVisitante !== '' ? Number(dj.placarVisitante) : null;
          const swapped = Boolean(
            existingMatch &&
              existingMatch.timeMandanteId === dj.timeVisitanteId &&
              existingMatch.timeVisitanteId === dj.timeMandanteId
          );
          const pm = swapped ? pvRaw : pmRaw;
          const pv = swapped ? pmRaw : pvRaw;
          const finalStatus = pm !== null && pv !== null ? 'finalizado' : dj.status;
          const gameId = existingMatch?.id || `jogo-cf-${idx + 1}-${Date.now()}`;
          if (finalStatus === 'finalizado') finalizedGameIds.add(gameId);

          const parsedIso = normalizeDateToIso(dj.data, defaultYear);
          const existingValidIso = isValidIsoDateYmd(existingMatch?.dataIso)
            ? existingMatch!.dataIso!.slice(0, 10)
            : '';
          const dataIso = parsedIso || existingValidIso || '';
          const horarioFinal = dj.horario || existingMatch?.horario || '16:00';
          const rotuloData = dataIso
            ? buildRotuloDataFromIso(dataIso, horarioFinal)
            : existingMatch?.rotuloData || 'SEM DATA';
          mappedByKey.set(draftKey, {
            id: gameId,
            campeonatoId: store.campeonatoAtual.id,
            numeroJogo: existingMatch?.numeroJogo ?? idx + 1,
            fase: dj.fase,
            rodada: dj.rodada,
            rodadaGlobal: dj.rodadaGlobal ?? existingMatch?.rodadaGlobal,
            timeMandanteId: existingMatch ? existingMatch.timeMandanteId : dj.timeMandanteId,
            timeVisitanteId: existingMatch ? existingMatch.timeVisitanteId : dj.timeVisitanteId,
            placarMandante: pm,
            placarVisitante: pv,
            horario: horarioFinal,
            dataIso,
            local: existingMatch?.local || store.campeonatoAtual.localPadrao,
            rotuloData,
            status: finalStatus,
          });
        });
        const mappedNew = Array.from(mappedByKey.values());
        if (mappedNew.length > 0) {
          nextJogos = mappedNew;
          if (!includeCat.classificacao) {
            nextClassificacaoImportada = null;
          }
        }
      } else {
        // Mesclar sem duplicar usando chave canônica (Time A / Time B trocados colidem na mesma fase+rodada)
        validDraftJogos.forEach((dj, idx) => {
          const pmRaw = dj.placarMandante !== '' ? Number(dj.placarMandante) : null;
          const pvRaw = dj.placarVisitante !== '' ? Number(dj.placarVisitante) : null;
          const draftKey = chaveCanonicaJogo({
            fase: dj.fase,
            rodada: dj.rodada,
            timeMandanteId: dj.timeMandanteId,
            timeVisitanteId: dj.timeVisitanteId,
          });

          let matchIdx = nextJogos.findIndex((ex) => chaveCanonicaJogo(ex) === draftKey);
          if (matchIdx === -1) {
            matchIdx = nextJogos.findIndex(
              (ex) =>
                ex.fase === dj.fase &&
                ex.rodada === dj.rodada &&
                ((ex.timeMandanteId === dj.timeMandanteId &&
                  ex.timeVisitanteId === dj.timeVisitanteId) ||
                  (ex.timeMandanteId === dj.timeVisitanteId &&
                    ex.timeVisitanteId === dj.timeMandanteId))
            );
          }

          if (matchIdx !== -1) {
            const cur = nextJogos[matchIdx];
            if (
              isFinalizadoComPlacar(cur) &&
              (cur.fase !== dj.fase || cur.rodada !== dj.rodada)
            ) {
              const labelM = dj.rawMandante || dj.timeMandanteId;
              const labelV = dj.rawVisitante || dj.timeVisitanteId;
              ignoredOverwriteWarnings.push(
                `${labelM} × ${labelV} (${dj.fase}, R${dj.rodada}): jogo ignorado para não sobrescrever resultado existente.`
              );
              return;
            }
            const swapped =
              cur.timeMandanteId === dj.timeVisitanteId &&
              cur.timeVisitanteId === dj.timeMandanteId;
            const pm = swapped ? pvRaw : pmRaw;
            const pv = swapped ? pmRaw : pvRaw;
            const finalStatus =
              pm !== null && pv !== null
                ? 'finalizado'
                : cur.status === 'finalizado'
                ? 'finalizado'
                : dj.status;
            if (finalStatus === 'finalizado') finalizedGameIds.add(cur.id);
            const parsedIso = normalizeDateToIso(dj.data, defaultYear);
            const curValidIso = isValidIsoDateYmd(cur.dataIso) ? cur.dataIso!.slice(0, 10) : '';
            const nextDataIso = parsedIso || curValidIso || '';
            const horarioFinal = dj.horario || cur.horario;
            nextJogos[matchIdx] = {
              ...cur,
              rodadaGlobal: dj.rodadaGlobal ?? cur.rodadaGlobal,
              placarMandante: pm !== null ? pm : cur.placarMandante,
              placarVisitante: pv !== null ? pv : cur.placarVisitante,
              horario: horarioFinal,
              dataIso: nextDataIso,
              rotuloData: nextDataIso
                ? buildRotuloDataFromIso(nextDataIso, horarioFinal)
                : cur.rotuloData || 'SEM DATA',
              status: finalStatus,
            };
          } else {
            const finalStatus = pmRaw !== null && pvRaw !== null ? 'finalizado' : dj.status;
            const newId = `jogo-cf-${nextJogos.length + idx + 1}-${Date.now()}`;
            if (finalStatus === 'finalizado') finalizedGameIds.add(newId);
            const parsedIso = normalizeDateToIso(dj.data, defaultYear);
            const dataIso = parsedIso || '';
            const horarioFinal = dj.horario || '16:00';
            nextJogos.push({
              id: newId,
              campeonatoId: store.campeonatoAtual.id,
              numeroJogo: nextJogos.length + 1,
              fase: dj.fase,
              rodada: dj.rodada,
              rodadaGlobal: dj.rodadaGlobal,
              timeMandanteId: dj.timeMandanteId,
              timeVisitanteId: dj.timeVisitanteId,
              placarMandante: pmRaw,
              placarVisitante: pvRaw,
              horario: horarioFinal,
              dataIso,
              local: store.campeonatoAtual.localPadrao,
              rotuloData: dataIso ? buildRotuloDataFromIso(dataIso, horarioFinal) : 'SEM DATA',
              status: finalStatus,
            });
          }
        });
        if (!includeCat.classificacao) {
          nextClassificacaoImportada = null;
        }
      }
      if (ignoredOverwriteWarnings.length > 0) {
        setStatusMsg(ignoredOverwriteWarnings.join('\n'));
      }
    }

    // Garante que súmulas de jogos finalizados pela importação não fiquem travadas como 'parada: true'
    if (finalizedGameIds.size > 0) {
      nextSumulas = nextSumulas.map((s) =>
        finalizedGameIds.has(s.jogoId)
          ? {
              ...s,
              encerrada: true,
              parada: false,
              periodoAtual: 'encerrado',
              cronometroIniciadoEm: null,
            }
          : s
      );
    }

    // 2. CLASSIFICAÇÃO
    if (includeCat.classificacao && draftClassificacao.length > 0) {
      const validClass = draftClassificacao.filter((c) => Boolean(c.timeId));
      if (validClass.length > 0) {
        if (mergeMode.classificacao === 'substituir' || !nextClassificacaoImportada) {
          nextClassificacaoImportada = validClass.map((c) => ({
            timeId: c.timeId,
            pontos: c.pontos,
            jogos: c.jogos,
            vitorias: c.vitorias,
            empates: c.empates,
            derrotas: c.derrotas,
            golsPro: c.golsPro,
            golsContra: c.golsContra,
          }));
        } else {
          const map = new Map(nextClassificacaoImportada.map((row) => [row.timeId, row]));
          validClass.forEach((c) => {
            map.set(c.timeId, {
              timeId: c.timeId,
              pontos: c.pontos,
              jogos: c.jogos,
              vitorias: c.vitorias,
              empates: c.empates,
              derrotas: c.derrotas,
              golsPro: c.golsPro,
              golsContra: c.golsContra,
            });
          });
          nextClassificacaoImportada = Array.from(map.values());
        }
      }
    }

    // 3 & 4. ARTILHARIA E CARTÕES via eventos vinculados à súmula resumo 'cf-import-summary'
    let nextEventos: JogoEvento[] = [...store.eventos];
    let nextGolsLegacy = [...store.gols];

    const ensureSummarySumula = () => {
      if (!nextSumulas.some((s) => s.jogoId === 'cf-import-summary')) {
        nextSumulas = [
          ...nextSumulas,
          {
            jogoId: 'cf-import-summary',
            arbitro: 'Copa Fácil',
            local: store.campeonatoAtual.localPadrao,
            dataHora: new Date().toLocaleDateString('pt-BR'),
            duracaoTempoMin: 20,
            periodoAtual: 'encerrado',
            cronometroIniciadoEm: null,
            segundosAcumulados: 0,
            escalacaoMandanteIds: [],
            escalacaoVisitanteIds: [],
            observacoesArbitro: 'Eventos importados do Copa Fácil.',
            encerrada: true,
          },
        ];
      }
    };

    if (includeCat.artilharia && draftArtilharia.length > 0) {
      ensureSummarySumula();
      if (mergeMode.artilharia === 'substituir') {
        nextEventos = nextEventos.filter((ev) => !ev.id.startsWith('cf-ev-gol-'));
        nextGolsLegacy = [];
      }
      draftArtilharia.forEach((item, idx) => {
        const pid = ensurePlayer(item.associadoId, item.novoNome, item.timeId);
        if (!pid || item.gols <= 0) return;
        const playerTeam = item.timeId || nextAssociados.find((a) => a.id === pid)?.timeId || '';
        const existingGoals = nextEventos.filter(
          (ev) => ev.associadoId === pid && (ev.tipo === 'gol' || ev.tipo === 'penalti_marcado')
        ).length;
        const toAdd =
          mergeMode.artilharia === 'substituir'
            ? item.gols
            : Math.max(0, item.gols - existingGoals);
        for (let g = 0; g < toAdd; g++) {
          nextEventos.push({
            id: `cf-ev-gol-${idx}-${g}-${Date.now()}`,
            jogoId: 'cf-import-summary',
            minuto: 1,
            periodo: '1T',
            tipo: 'gol',
            timeId: playerTeam,
            associadoId: pid,
            criadoEm: nowIso,
            observacao: 'Importado do Copa Fácil',
          });
        }
      });
    }

    if (includeCat.cartoes && draftCartoes.length > 0) {
      ensureSummarySumula();
      if (mergeMode.cartoes === 'substituir') {
        nextEventos = nextEventos.filter((ev) => !ev.id.startsWith('cf-ev-card-'));
      }
      draftCartoes.forEach((item, idx) => {
        const pid = ensurePlayer(item.associadoId, item.novoNome, item.timeId);
        if (!pid) return;
        const playerTeam = item.timeId || nextAssociados.find((a) => a.id === pid)?.timeId || '';
        const curY = nextEventos.filter(
          (ev) => ev.associadoId === pid && ev.tipo === 'amarelo'
        ).length;
        const curR = nextEventos.filter(
          (ev) => ev.associadoId === pid && ev.tipo === 'vermelho'
        ).length;
        const addY =
          mergeMode.cartoes === 'substituir'
            ? item.amarelos
            : Math.max(0, item.amarelos - curY);
        const addR =
          mergeMode.cartoes === 'substituir'
            ? item.vermelhos
            : Math.max(0, item.vermelhos - curR);

        for (let y = 0; y < addY; y++) {
          nextEventos.push({
            id: `cf-ev-card-y-${idx}-${y}-${Date.now()}`,
            jogoId: 'cf-import-summary',
            minuto: 1,
            periodo: '1T',
            tipo: 'amarelo',
            timeId: playerTeam,
            associadoId: pid,
            criadoEm: nowIso,
            observacao: 'Importado do Copa Fácil',
          });
        }
        for (let r = 0; r < addR; r++) {
          nextEventos.push({
            id: `cf-ev-card-r-${idx}-${r}-${Date.now()}`,
            jogoId: 'cf-import-summary',
            minuto: 1,
            periodo: '1T',
            tipo: 'vermelho',
            timeId: playerTeam,
            associadoId: pid,
            criadoEm: nowIso,
            observacao: 'Importado do Copa Fácil',
          });
        }
      });
    }

    // 5. PENALIDADES / SUSPENSÕES
    let nextSuspensoesExtras = {
      ...(store.disciplinaConfig.suspensoesExtrasPorJogador || {}),
    };
    if (includeCat.penalidades && draftPenalidades.length > 0) {
      if (mergeMode.penalidades === 'substituir') {
        nextSuspensoesExtras = {};
      }
      draftPenalidades.forEach((item) => {
        const pid = ensurePlayer(item.associadoId, item.novoNome, item.timeId);
        if (!pid) return;
        const prevVal = nextSuspensoesExtras[pid] || 0;
        nextSuspensoesExtras[pid] =
          mergeMode.penalidades === 'substituir'
            ? Math.max(1, item.jogosSuspensao)
            : Math.max(prevVal, item.jogosSuspensao);
      });
    }

    const nextStore: ClubStoreState = {
      ...store,
      associados: nextAssociados,
      jogos: nextJogos,
      eventos: nextEventos,
      sumulas: nextSumulas,
      gols: nextGolsLegacy,
      classificacaoImportada: nextClassificacaoImportada,
      disciplinaConfig: {
        ...store.disciplinaConfig,
        suspensoesExtrasPorJogador: nextSuspensoesExtras,
      },
      campeonatoAtual: {
        ...store.campeonatoAtual,
        linkCopaFacil: cleanSavedLink || store.campeonatoAtual.linkCopaFacil,
      },
      copaFacilMeta: {
        link: cleanSavedLink,
        ultimaImportacaoEm: nowIso,
      },
    };

    setSavingImport(true);
    try {
      const res = await onApplyImport(nextStore);
      if (res && !res.ok && !res.queued) {
        setErrorMsg(res.message || 'Não foi possível salvar e sincronizar no Firestore.');
        return;
      }
      setHasPreview(false);
      const baseMsg = res?.queued
        ? 'Importação salva localmente e na fila para publicar assim que a conexão voltar.'
        : 'Importação salva e publicada no Firestore! Todos os aparelhos já recebem os dados atualizados.';
      setStatusMsg(
        ignoredOverwriteWarnings.length > 0
          ? `${baseMsg}\n${ignoredOverwriteWarnings.join('\n')}`
          : baseMsg
      );
    } finally {
      setSavingImport(false);
    }
  };

  const categoryTabs: Array<{ id: ImportCategory; label: string; count: number }> = [
    { id: 'jogos', label: 'Jogos / Rodadas', count: draftJogos.length },
    { id: 'classificacao', label: 'Classificação', count: draftClassificacao.length },
    { id: 'artilharia', label: 'Artilharia', count: draftArtilharia.length },
    { id: 'cartoes', label: 'Cartões', count: draftCartoes.length },
    { id: 'penalidades', label: 'Penalidades', count: draftPenalidades.length },
  ];

  const inputTabs: Array<{ id: InputMethodTab; label: string; icon: typeof ImagePlus }> = [
    { id: 'files', label: 'Print / Imagem / PDF', icon: ImagePlus },
    { id: 'text', label: 'Colar Texto / Tabela', icon: ClipboardPaste },
    { id: 'json', label: 'JSON / CSV', icon: FileSpreadsheet },
    { id: 'link', label: 'Por Link (URL)', icon: Link2 },
  ];

  const showReplaceWarning =
    !isHistoricalTarget &&
    activeCategory === 'jogos' &&
    mergeMode.jogos === 'substituir' &&
    draftJogos.length > 0 &&
    draftJogos.length < store.jogos.length;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold uppercase">
              Direção · Integração Copa Fácil
            </span>
            <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
              Importar Campeonato ou Edição Histórica
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ultimaImportacao
                ? `Última importação: ${new Date(ultimaImportacao).toLocaleString('pt-BR')}`
                : 'Escolha o torneio de destino e importe via Print (Ctrl+V), Texto, JSON/CSV ou Link.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasBackup && (
              <button
                type="button"
                onClick={() => {
                  onUndoImport();
                  setStatusMsg('Última importação desfeita e estado anterior restaurado.');
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Desfazer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
              aria-label="Fechar modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* 1. SELETOR DE TORNEIO DE DESTINO */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Destino da Importação
                </span>
              </div>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full self-start sm:self-center ${
                  isHistoricalTarget
                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                    : 'bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635]'
                }`}
              >
                {isHistoricalTarget
                  ? 'Edição Histórica (preserva o 12º Campeonato Atual)'
                  : '12º Campeonato Atual (tabela & jogos ao vivo)'}
              </span>
            </div>

            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs sm:text-sm font-bold text-slate-900 dark:text-white"
            >
              <option value="atual">
                {store.campeonatoAtual.rotuloEdicao} — {store.campeonatoAtual.tema} (Atual)
              </option>
              <option value="__new_hist__">
                + Criar Nova Edição Histórica (Copa América, 2ª Copa Vinícius Moreira, etc.)
              </option>
              {historicalChoices.map((c) => (
                <option key={c.id} value={c.id}>
                  Histórico: {c.rotuloEdicao} — {c.temaCampeonato}
                  {c.ano ? ` (${c.ano})` : ''}
                </option>
              ))}
            </select>

            {targetId === '__new_hist__' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Atalhos rápidos:
                </span>
                <button
                  type="button"
                  onClick={() => applyHistPreset('vm2')}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer"
                >
                  2ª Copa Vinícius Moreira
                </button>
                <button
                  type="button"
                  onClick={() => applyHistPreset('america')}
                  className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                >
                  Copa América
                </button>
                <button
                  type="button"
                  onClick={() => applyHistPreset('nordeste')}
                  className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                >
                  Copa do Nordeste
                </button>
              </div>
            )}

            {isHistoricalTarget && (
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 space-y-2.5 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Resumo da Edição Histórica (salvo em Campeões)</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={histRotulo}
                    onChange={(e) => setHistRotulo(e.target.value)}
                    placeholder="Rótulo (ex.: 11ª Edição)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={histTema}
                    onChange={(e) => setHistTema(e.target.value)}
                    placeholder="Tema / Torneio (ex.: Copa América)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <select
                    value={histNomeCopa}
                    onChange={(e) => setHistNomeCopa(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  >
                    <option value="Copa Baba da Chácara">Copa Baba da Chácara</option>
                    <option value="Copa Vinícius Moreira">Copa Vinícius Moreira</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="number"
                    value={histAno}
                    onChange={(e) => setHistAno(e.target.value)}
                    placeholder="Ano (ex.: 2025)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <select
                    value={histSemestre}
                    onChange={(e) => setHistSemestre(e.target.value)}
                    className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  >
                    <option value="">Semestre...</option>
                    <option value="1">1º Semestre</option>
                    <option value="2">2º Semestre</option>
                  </select>
                  <input
                    type="text"
                    value={histCampeao}
                    onChange={(e) => setHistCampeao(e.target.value)}
                    placeholder="Time Campeão"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={histVice}
                    onChange={(e) => setHistVice(e.target.value)}
                    placeholder="Vice-campeão"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={histArtilheiro}
                    onChange={(e) => setHistArtilheiro(e.target.value)}
                    placeholder="Artilheiro (ex.: Pedro - 6 gols)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={histPlacarFinal}
                    onChange={(e) => setHistPlacarFinal(e.target.value)}
                    placeholder="Placar da Final (opcional)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={histParticipantes}
                    onChange={(e) => setHistParticipantes(e.target.value)}
                    placeholder="Times participantes (vírgula)"
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                  />
                </div>
                <input
                  type="text"
                  value={histObservacoes}
                  onChange={(e) => setHistObservacoes(e.target.value)}
                  placeholder="Observações da edição (opcional)"
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* 2. ABAS DE ENTRADA (4 FORMAS DE IMPORTAR) */}
          <div className="rounded-2xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#071716]/75 overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0C2422]">
              {inputTabs.map((tab) => {
                const active = inputTab === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setInputTab(tab.id);
                      setErrorMsg('');
                    }}
                    className={`min-h-[44px] px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#A3E635] bg-white dark:bg-[#071716] text-slate-900 dark:text-[#A3E635]'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* TAB 1: PRINT / IMAGEM / PDF */}
              {inputTab === 'files' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <Upload className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>Prints, Imagens (Ctrl+V) ou PDF do Copa Fácil</span>
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Anexe até {MAX_COPAFACIL_FILES} arquivos (PNG, JPG, WEBP ou PDF, até 10 MB cada) ou cole um print diretamente com <strong>Ctrl+V</strong>.
                      </p>
                    </div>
                    <label className="min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      <span>Selecionar ({attachedFiles.length}/{MAX_COPAFACIL_FILES})</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        multiple
                        onChange={handleFilesUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {attachedFiles.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {attachedFiles.map((file) => (
                        <div
                          key={file.id}
                          className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-emerald-800/50 bg-slate-50 dark:bg-[#0C2422] flex flex-col"
                        >
                          {file.isPdf ? (
                            <div className="h-24 px-2.5 flex flex-col items-center justify-center text-center bg-slate-100 dark:bg-[#112E2B]/70">
                              <FileText className="w-7 h-7 text-red-500 mb-1" />
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-red-500">
                                PDF
                              </span>
                            </div>
                          ) : (
                            <div className="h-24 bg-black">
                              <img
                                src={file.previewUrl}
                                alt={file.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="px-2 py-1.5 border-t border-slate-200 dark:border-emerald-900/50">
                            <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                              {file.name}
                            </p>
                            <p className="text-[10px] text-slate-400">{formatFileSize(file.sizeBytes)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachedFiles((prev) => prev.filter((item) => item.id !== file.id))
                            }
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 hover:bg-red-600 text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                            aria-label={`Remover ${file.name}`}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-emerald-800/60 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhum print ou PDF anexado ainda. Tire um print da tabela/jogos no Copa Fácil e pressione <strong>Ctrl+V</strong> aqui, ou clique em <strong>Selecionar</strong>.
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleExtractWithAI('files')}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading && loadingSource === 'files' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Lendo imagens / PDF com IA…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Extrair Dados com IA (Prints / PDF)</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* TAB 2: COLAR TEXTO / TABELA */}
              {inputTab === 'text' && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      Colar Texto, Placares ou Tabela do Copa Fácil
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Funciona instantaneamente offline! Cole a tabela de classificação, linhas de jogos (<code>Peñarol 1 x 2 River Plate</code>) ou artilharia copiados do site/WhatsApp.
                    </p>
                  </div>
                  <textarea
                    rows={7}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`Exemplo:\n1ª Rodada\nPeñarol 1 x 2 River Plate\nBoca Juniors 1 x 0 Independiente del Valle\n\nClassificação\n1º Boca Juniors   10   4   3   1   0   8   3\n2º River Plate    7   4   2   1   1   6   4`}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0C2422] text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleParseTextOffline}
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ClipboardPaste className="w-4 h-4" />
                      <span>Extrair Instantaneamente (Texto / Tabela)</span>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleExtractWithAI('text')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#112E2B] hover:bg-slate-200 dark:hover:bg-[#163A36] border border-slate-200 dark:border-emerald-800/60 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loading && loadingSource === 'text' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Lendo com IA…</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>Extrair com IA (Texto complexo)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: JSON / CSV */}
              {inputTab === 'json' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        Importar Arquivo ou Texto JSON / CSV
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Aceita CSV exportado de jogos ou classificação, ou JSON estruturado com torneios completos.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setJsonCsvInput(SAMPLE_JSON_TEMPLATE)}
                        className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Inserir Exemplo
                      </button>
                      <label className="min-h-[36px] px-3 rounded-xl bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Subir .json/.csv</span>
                        <input
                          type="file"
                          accept=".json,.csv,.txt,application/json,text/csv"
                          onChange={handleUploadJsonCsvFile}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <textarea
                    rows={7}
                    value={jsonCsvInput}
                    onChange={(e) => setJsonCsvInput(e.target.value)}
                    placeholder="Cole seu JSON ou CSV aqui (ex.: Rodada;Data;TimeA;GolsA;GolsB;TimeB)..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0C2422] text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleParseJsonOrCsv}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Ler JSON / CSV e Gerar Pré-visualização</span>
                  </button>
                </div>
              )}

              {/* TAB 4: POR LINK (URL) */}
              {inputTab === 'link' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
                    O Copa Fácil carrega as tabelas dinamicamente no navegador. Se o link direto estiver bloqueado ou retornar vazio, use <strong>Colar Texto / Tabela</strong> ou <strong>Print / Imagem (Ctrl+V)</strong>.
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="https://copafacil.com/12campeonatobabadachacara"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#0C2422] text-xs font-mono text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleFetchByLink()}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loading && loadingSource === 'link' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Buscando Link…</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4" />
                          <span>Buscar Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  {linkBlocked && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setInputTab('text')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#A3E635] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        <span>Usar Colar Texto / Tabela</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputTab('files')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Usar Print / Imagem (Ctrl+V)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/50 text-xs text-amber-800 dark:text-amber-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {inputTab === 'files' && (
                <button
                  type="button"
                  onClick={() => setInputTab('text')}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500/20 font-bold hover:bg-amber-500/30 cursor-pointer"
                >
                  Ir p/ Texto
                </button>
              )}
            </div>
          )}

          {statusMsg && (
            <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-bold text-emerald-900 dark:text-[#A3E635] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* PRÉ-VISUALIZAÇÃO E EDIÇÃO ANTES DE SALVAR */}
          {hasPreview && (
            <div className="border-2 border-[#A3E635]/50 rounded-2xl p-4 space-y-4 bg-slate-50/70 dark:bg-[#071716]/75">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    Pré-visualização Editável ({totalPreviewCount} itens)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHistoricalTarget
                      ? 'Edição histórica: times e jogadores são salvos diretamente no histórico sem precisar vincular aos 5 times atuais.'
                      : 'Confira os times e placares antes de salvar. Campos em âmbar aguardam vínculo com o elenco atual.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddBlankJogo}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Jogo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBlankClassificacao}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Classificação</span>
                  </button>
                </div>
              </div>

              {/* Abas das categorias sem rolagem horizontal */}
              <div className="flex flex-wrap items-center gap-1.5">
                {categoryTabs.map((tab) => {
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300 hover:dark:bg-[#112E2B]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                          active
                            ? 'bg-[#071716]/15 text-[#071716]'
                            : 'bg-slate-100 dark:bg-[#112E2B] text-[#65A30D] dark:text-[#A3E635]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Controle de inclusão + Substituir/Mesclar da categoria ativa */}
              <div className="p-3 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCat[activeCategory]}
                    onChange={(e) =>
                      setIncludeCat((prev) => ({
                        ...prev,
                        [activeCategory]: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#A3E635]"
                  />
                  <span>Incluir esta categoria ao salvar</span>
                </label>

                {!isHistoricalTarget && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Modo:</span>
                    {(['mesclar', 'substituir'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setMergeMode((prev) => ({ ...prev, [activeCategory]: m }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          mergeMode[activeCategory] === m
                            ? 'bg-[#A3E635] text-[#071716]'
                            : 'bg-slate-100 dark:bg-[#071716] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m === 'substituir' ? 'Substituir tudo' : 'Mesclar sem duplicar'}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {showReplaceWarning && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/50 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Atenção: &quot;Substituir tudo&quot; deixará apenas os {draftJogos.length} jogo(s) desta lista no campeonato (atualmente existem {store.jogos.length}). Para atualizar só alguns resultados sem apagar outras rodadas, prefira <strong>Mesclar sem duplicar</strong>.
                  </span>
                </div>
              )}

              {/* Tabela Editável: JOGOS */}
              {activeCategory === 'jogos' && (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {(() => {
                    const undated = draftJogos.filter((dj) => !normalizeDateToIso(dj.data));
                    if (undated.length === 0) return null;
                    return (
                      <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/50 text-xs space-y-2">
                        <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 font-bold">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <span>
                            {undated.length} jogo(s) marcados como SEM DATA. Informe a data antes de salvar para evitar alocação errada:
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {undated.map((uj) => (
                            <div
                              key={`undated-${uj.uid}`}
                              className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#071716]/80 border border-amber-400/40"
                            >
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {uj.rawMandante} × {uj.rawVisitante} ({uj.fase === 'final' ? 'Final' : uj.fase === 'returno' ? '2ª Fase' : '1ª Fase'} · R{uj.rodada}) ·{' '}
                                <span className="text-amber-700 dark:text-amber-300">SEM DATA</span>
                              </span>
                              <input
                                type="date"
                                value={normalizeDateToIso(uj.data) || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === uj.uid
                                        ? { ...x, data: val, semData: !val }
                                        : x
                                    )
                                  );
                                }}
                                className="min-h-[30px] px-2 rounded-lg border border-amber-500 bg-white dark:bg-[#071716] text-xs font-mono"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  {draftJogos.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhum jogo identificado neste conteúdo.
                    </p>
                  ) : (
                    draftJogos.map((j) => {
                      const unresolved =
                        !isHistoricalTarget && (!j.timeMandanteId || !j.timeVisitanteId);
                      const resolvedDateIso = normalizeDateToIso(j.data) || '';
                      const isSemData = !resolvedDateIso;
                      return (
                        <div
                          key={j.uid}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            unresolved || isSemData
                              ? 'bg-amber-500/10 border-amber-400/70'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500">Rodada</span>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={j.rodada}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid
                                        ? { ...x, rodada: Number(e.target.value) || 1 }
                                        : x
                                    )
                                  )
                                }
                                className="w-12 min-h-[30px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
                              />
                              <select
                                value={j.fase}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid
                                        ? { ...x, fase: e.target.value as DraftJogo['fase'] }
                                        : x
                                    )
                                  )
                                }
                                className="min-h-[30px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                              >
                                <option value="turno">1ª Fase</option>
                                <option value="returno">2ª Fase</option>
                                <option value="final">Final</option>
                              </select>
                              <input
                                type="date"
                                value={resolvedDateIso}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid
                                        ? { ...x, data: val, semData: !val }
                                        : x
                                    )
                                  );
                                }}
                                title="Data do jogo (obrigatória para agrupar no sábado correto)"
                                className={`min-h-[30px] px-2 rounded-lg border font-mono text-[11px] bg-slate-50 dark:bg-[#071716] ${
                                  isSemData
                                    ? 'border-amber-500 text-amber-700 dark:text-amber-300'
                                    : 'border-slate-200 dark:border-emerald-900/60'
                                }`}
                              />
                              {isSemData && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold">
                                  SEM DATA
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftJogos((prev) => prev.filter((x) => x.uid !== j.uid))
                              }
                              className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                            <div>
                              {isHistoricalTarget ? (
                                <input
                                  type="text"
                                  value={j.rawMandante}
                                  onChange={(e) =>
                                    setDraftJogos((prev) =>
                                      prev.map((x) =>
                                        x.uid === j.uid ? { ...x, rawMandante: e.target.value } : x
                                      )
                                    )
                                  }
                                  placeholder="Time A"
                                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                                />
                              ) : (
                                <select
                                  value={j.timeMandanteId}
                                  onChange={(e) =>
                                    setDraftJogos((prev) =>
                                      prev.map((x) =>
                                        x.uid === j.uid
                                          ? { ...x, timeMandanteId: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className={`w-full min-h-[34px] px-2 rounded-lg border bg-slate-50 dark:bg-[#071716] ${
                                    !j.timeMandanteId
                                      ? 'border-amber-500 text-amber-600 dark:text-amber-300'
                                      : 'border-slate-200 dark:border-emerald-900/60'
                                  }`}
                                >
                                  <option value="">Time A ({j.rawMandante || 'Selecionar'})...</option>
                                  {store.times.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.nomeTime}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                min={0}
                                value={j.placarMandante}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid
                                        ? { ...x, placarMandante: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder="-"
                                className="w-11 min-h-[34px] px-1 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                              />
                              <span className="font-bold text-slate-400">×</span>
                              <input
                                type="number"
                                min={0}
                                value={j.placarVisitante}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid
                                        ? { ...x, placarVisitante: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder="-"
                                className="w-11 min-h-[34px] px-1 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                              />
                            </div>

                            <div>
                              {isHistoricalTarget ? (
                                <input
                                  type="text"
                                  value={j.rawVisitante}
                                  onChange={(e) =>
                                    setDraftJogos((prev) =>
                                      prev.map((x) =>
                                        x.uid === j.uid ? { ...x, rawVisitante: e.target.value } : x
                                      )
                                    )
                                  }
                                  placeholder="Time B"
                                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                                />
                              ) : (
                                <select
                                  value={j.timeVisitanteId}
                                  onChange={(e) =>
                                    setDraftJogos((prev) =>
                                      prev.map((x) =>
                                        x.uid === j.uid
                                          ? { ...x, timeVisitanteId: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className={`w-full min-h-[34px] px-2 rounded-lg border bg-slate-50 dark:bg-[#071716] ${
                                    !j.timeVisitanteId
                                      ? 'border-amber-500 text-amber-600 dark:text-amber-300'
                                      : 'border-slate-200 dark:border-emerald-900/60'
                                  }`}
                                >
                                  <option value="">Time B ({j.rawVisitante || 'Selecionar'})...</option>
                                  {store.times.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.nomeTime}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tabela Editável: CLASSIFICAÇÃO */}
              {activeCategory === 'classificacao' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {draftClassificacao.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhuma linha de classificação identificada.
                    </p>
                  ) : (
                    draftClassificacao.map((c) => (
                      <div
                        key={c.uid}
                        className={`p-3 rounded-xl border text-xs grid grid-cols-2 sm:grid-cols-10 gap-2 items-center ${
                          !isHistoricalTarget && !c.timeId
                            ? 'bg-amber-500/10 border-amber-400/70'
                            : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="col-span-2 sm:col-span-2">
                          {isHistoricalTarget ? (
                            <input
                              type="text"
                              value={c.rawTime}
                              onChange={(e) =>
                                setDraftClassificacao((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid ? { ...x, rawTime: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Nome do Time"
                              className="w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            />
                          ) : (
                            <select
                              value={c.timeId}
                              onChange={(e) =>
                                setDraftClassificacao((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid ? { ...x, timeId: e.target.value } : x
                                  )
                                )
                              }
                              className="w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            >
                              <option value="">Vincular ({c.rawTime})...</option>
                              {store.times.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.nomeTime}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        {(
                          [
                            ['pontos', 'PTS'],
                            ['jogos', 'J'],
                            ['vitorias', 'V'],
                            ['empates', 'E'],
                            ['derrotas', 'D'],
                            ['golsPro', 'GP'],
                            ['golsContra', 'GC'],
                          ] as const
                        ).map(([field, label]) => (
                          <div key={field}>
                            <span className="block text-[9px] text-slate-400">{label}</span>
                            <input
                              type="number"
                              value={c[field]}
                              onChange={(e) =>
                                setDraftClassificacao((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid
                                      ? { ...x, [field]: Number(e.target.value) || 0 }
                                      : x
                                  )
                                )
                              }
                              className="w-full min-h-[30px] px-1 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                            />
                          </div>
                        ))}
                        <div className="flex items-end justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftClassificacao((prev) => prev.filter((x) => x.uid !== c.uid))
                            }
                            className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tabela Editável: ARTILHARIA */}
              {activeCategory === 'artilharia' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {draftArtilharia.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhum artilheiro identificado.
                    </p>
                  ) : (
                    draftArtilharia.map((a) => {
                      const unresolved = !isHistoricalTarget && !a.associadoId;
                      return (
                        <div
                          key={a.uid}
                          className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center gap-2 ${
                            unresolved
                              ? 'bg-amber-500/10 border-amber-400/70'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex-1 space-y-1.5">
                            {isHistoricalTarget ? (
                              <input
                                type="text"
                                value={a.novoNome}
                                onChange={(e) =>
                                  setDraftArtilharia((prev) =>
                                    prev.map((x) =>
                                      x.uid === a.uid ? { ...x, novoNome: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="Nome do jogador"
                                className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                              />
                            ) : (
                              <>
                                <select
                                  value={a.associadoId}
                                  onChange={(e) =>
                                    setDraftArtilharia((prev) =>
                                      prev.map((x) =>
                                        x.uid === a.uid ? { ...x, associadoId: e.target.value } : x
                                      )
                                    )
                                  }
                                  className="w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                                >
                                  <option value="">Não vinculado ({a.rawJogador})...</option>
                                  <option value="__new__">+ Criar novo associado: {a.rawJogador}</option>
                                  {sortedAssociados.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nome} ({p.apelido})
                                    </option>
                                  ))}
                                </select>
                                {a.associadoId === '__new__' && (
                                  <input
                                    type="text"
                                    value={a.novoNome}
                                    onChange={(e) =>
                                      setDraftArtilharia((prev) =>
                                        prev.map((x) =>
                                          x.uid === a.uid ? { ...x, novoNome: e.target.value } : x
                                        )
                                      )
                                    }
                                    placeholder="Nome do novo jogador"
                                    className="w-full min-h-[32px] px-2 rounded-lg border border-[#A3E635]/60 bg-slate-50 dark:bg-[#071716]"
                                  />
                                )}
                              </>
                            )}
                          </div>
                          {isHistoricalTarget ? (
                            <input
                              type="text"
                              value={a.rawTime}
                              onChange={(e) =>
                                setDraftArtilharia((prev) =>
                                  prev.map((x) =>
                                    x.uid === a.uid ? { ...x, rawTime: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Time (opcional)"
                              className="sm:w-40 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            />
                          ) : (
                            <select
                              value={a.timeId}
                              onChange={(e) =>
                                setDraftArtilharia((prev) =>
                                  prev.map((x) =>
                                    x.uid === a.uid ? { ...x, timeId: e.target.value } : x
                                  )
                                )
                              }
                              className="sm:w-40 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            >
                              <option value="">Time...</option>
                              {store.times.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.nomeTime}
                                </option>
                              ))}
                            </select>
                          )}
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-400">Gols</span>
                            <input
                              type="number"
                              min={0}
                              value={a.gols}
                              onChange={(e) =>
                                setDraftArtilharia((prev) =>
                                  prev.map((x) =>
                                    x.uid === a.uid
                                      ? { ...x, gols: Math.max(0, Number(e.target.value) || 0) }
                                      : x
                                  )
                                )
                              }
                              className="w-16 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftArtilharia((prev) => prev.filter((x) => x.uid !== a.uid))
                              }
                              className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tabela Editável: CARTÕES */}
              {activeCategory === 'cartoes' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {draftCartoes.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhum cartão identificado.
                    </p>
                  ) : (
                    draftCartoes.map((c) => {
                      const unresolved = !isHistoricalTarget && !c.associadoId;
                      return (
                        <div
                          key={c.uid}
                          className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center gap-2 ${
                            unresolved
                              ? 'bg-amber-500/10 border-amber-400/70'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex-1 space-y-1.5">
                            <select
                              value={c.associadoId}
                              onChange={(e) =>
                                setDraftCartoes((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid ? { ...x, associadoId: e.target.value } : x
                                  )
                                )
                              }
                              className="w-full min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            >
                              <option value="">Não vinculado ({c.rawJogador})...</option>
                              <option value="__new__">+ Criar novo: {c.rawJogador}</option>
                              {sortedAssociados.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.nome} ({p.apelido})
                                </option>
                              ))}
                            </select>
                            {c.associadoId === '__new__' && (
                              <input
                                type="text"
                                value={c.novoNome}
                                onChange={(e) =>
                                  setDraftCartoes((prev) =>
                                    prev.map((x) =>
                                      x.uid === c.uid ? { ...x, novoNome: e.target.value } : x
                                    )
                                  )
                                }
                                className="w-full min-h-[32px] px-2 rounded-lg border border-[#A3E635]/60 bg-slate-50 dark:bg-[#071716]"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px]">🟨</span>
                            <input
                              type="number"
                              min={0}
                              value={c.amarelos}
                              onChange={(e) =>
                                setDraftCartoes((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid
                                      ? { ...x, amarelos: Math.max(0, Number(e.target.value) || 0) }
                                      : x
                                  )
                                )
                              }
                              className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                            />
                            <span className="text-[10px]">🟥</span>
                            <input
                              type="number"
                              min={0}
                              value={c.vermelhos}
                              onChange={(e) =>
                                setDraftCartoes((prev) =>
                                  prev.map((x) =>
                                    x.uid === c.uid
                                      ? { ...x, vermelhos: Math.max(0, Number(e.target.value) || 0) }
                                      : x
                                  )
                                )
                              }
                              className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftCartoes((prev) => prev.filter((x) => x.uid !== c.uid))
                              }
                              className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tabela Editável: PENALIDADES */}
              {activeCategory === 'penalidades' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {draftPenalidades.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhuma penalidade ou suspensão identificada.
                    </p>
                  ) : (
                    draftPenalidades.map((p) => {
                      const unresolved = !isHistoricalTarget && !p.associadoId;
                      return (
                        <div
                          key={p.uid}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            unresolved
                              ? 'bg-amber-500/10 border-amber-400/70'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <select
                              value={p.associadoId}
                              onChange={(e) =>
                                setDraftPenalidades((prev) =>
                                  prev.map((x) =>
                                    x.uid === p.uid ? { ...x, associadoId: e.target.value } : x
                                  )
                                )
                              }
                              className="flex-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                            >
                              <option value="">Não vinculado ({p.rawJogador})...</option>
                              <option value="__new__">+ Criar novo: {p.rawJogador}</option>
                              {sortedAssociados.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.nome} ({a.apelido})
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-slate-400">Jogos susp.:</span>
                              <input
                                type="number"
                                min={1}
                                value={p.jogosSuspensao}
                                onChange={(e) =>
                                  setDraftPenalidades((prev) =>
                                    prev.map((x) =>
                                      x.uid === p.uid
                                        ? {
                                            ...x,
                                            jogosSuspensao: Math.max(1, Number(e.target.value) || 1),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftPenalidades((prev) => prev.filter((x) => x.uid !== p.uid))
                                }
                                className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={p.motivo}
                            onChange={(e) =>
                              setDraftPenalidades((prev) =>
                                prev.map((x) =>
                                  x.uid === p.uid ? { ...x, motivo: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Motivo da penalidade"
                            className="w-full min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716]"
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {!isHistoricalTarget && unmatchedWarnings.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-400/60 text-xs space-y-2">
                  <p className="font-extrabold text-amber-800 dark:text-amber-200">
                    Times não casados com os 5 clubes oficiais (nenhum clube novo será criado):
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-900 dark:text-amber-100 max-h-32 overflow-y-auto">
                    {unmatchedWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmUnmatchedSave(true);
                        setUnmatchedWarnings([]);
                        setErrorMsg('');
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                    >
                      Confirmar mesmo assim (ignorar não casados)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUnmatchedWarnings([]);
                        setConfirmUnmatchedSave(false);
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 font-semibold cursor-pointer"
                    >
                      Voltar para corrigir
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-emerald-900/60">
                <button
                  type="button"
                  disabled={savingImport}
                  onClick={() => {
                    setHasPreview(false);
                    setUnmatchedWarnings([]);
                    setConfirmUnmatchedSave(false);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Descartar Prévia
                </button>
                <button
                  type="button"
                  disabled={savingImport}
                  onClick={() => void handleConfirmImport()}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  {savingImport ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Salvando e Sincronizando…</span>
                    </>
                  ) : (
                    <>
                      <Award className="w-4 h-4" />
                      <span>
                        {isHistoricalTarget
                          ? 'Salvar Edição Histórica no Firestore'
                          : confirmUnmatchedSave
                          ? 'Publicar Ignorando Não Casados'
                          : 'Confirmar e Publicar no Campeonato'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Caso histórico sem prévia de jogos/tabela: permite salvar apenas o resumo preenchido */}
          {isHistoricalTarget && !hasPreview && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingImport}
                onClick={() => void handleConfirmImport()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                {savingImport ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando…</span>
                  </>
                ) : (
                  <>
                    <Award className="w-4 h-4" />
                    <span>Salvar Resumo Histórico no Firestore</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
