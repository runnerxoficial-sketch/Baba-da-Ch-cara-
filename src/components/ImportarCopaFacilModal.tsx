import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  Associado,
  ClassificacaoImportadaItem,
  ClubStoreState,
  Jogo,
  JogoEvento,
  NivelAcesso,
  SumulaJogo,
  TimeCampeonato,
} from '../types/club';

interface ImportarCopaFacilModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  store: ClubStoreState;
  hasBackup: boolean;
  onApplyImport: (nextStore: ClubStoreState) => void;
  onUndoImport: () => void;
}

type ImportCategory = 'jogos' | 'classificacao' | 'artilharia' | 'cartoes' | 'penalidades';
type MergeMode = 'substituir' | 'mesclar';

interface DraftJogo {
  uid: string;
  rodada: number;
  fase: 'turno' | 'returno' | 'final';
  rawMandante: string;
  rawVisitante: string;
  timeMandanteId: string;
  timeVisitanteId: string;
  placarMandante: string;
  placarVisitante: string;
  data: string;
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
  associadoId: string; // '__new__' para criar novo associado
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
    jogos?: Array<{
      rodada?: number;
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
  const n = normStr(rawName);
  if (!n) return '';
  for (const t of times) {
    const tn = normStr(t.nomeTime);
    const ts = normStr(t.sigla || '');
    if (n === tn || (ts && n === ts)) return t.id;
  }
  for (const t of times) {
    const tn = normStr(t.nomeTime);
    if (tn.includes(n) || n.includes(tn)) return t.id;
    const words = tn.split(' ').filter((w) => w.length >= 4);
    if (words.some((w) => n.includes(w))) return t.id;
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

function normalizeDateToIso(rawDate: string, rodada: number): string | undefined {
  const d = (rawDate || '').trim();
  const isoMatch = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) return d;
  const brMatch = d.match(/(\d{2})\/(\d{2})(?:\/(\d{4}))?/);
  if (brMatch) {
    const year = brMatch[3] || '2026';
    return `${year}-${brMatch[2]}-${brMatch[1]}`;
  }
  if (rodada === 1) return '2026-12-05';
  if (rodada === 2) return '2026-12-12';
  if (rodada === 3 || rodada === 4) return '2026-12-19';
  return undefined;
}

const MAX_COPAFACIL_FILES = 8;
const MAX_COPAFACIL_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_COPAFACIL_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

interface AttachedCopaFacilFile {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  dataBase64: string;
  previewUrl: string;
  isPdf: boolean;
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
        name: file.name,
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
  onApplyImport,
  onUndoImport,
}: ImportarCopaFacilModalProps) {
  const savedLink = store.copaFacilMeta?.link || store.campeonatoAtual.linkCopaFacil || '';
  const ultimaImportacao = store.copaFacilMeta?.ultimaImportacaoEm || null;

  const [showLinkMethod, setShowLinkMethod] = useState(false);
  const [linkInput, setLinkInput] = useState(savedLink);
  const [pasteText, setPasteText] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<AttachedCopaFacilFile[]>([]);

  const [loading, setLoading] = useState(false);
  const [loadingSource, setLoadingSource] = useState<'files' | 'link' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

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

  const populatePreviewFromApi = (data: NonNullable<ExtractedApiResponse['data']>) => {
    const times = store.times;
    const assocList = store.associados;

    const jList: DraftJogo[] = (data.jogos || []).map((j, idx) => {
      const mRaw = j.timeMandante || '';
      const vRaw = j.timeVisitante || '';
      const mId = matchTimeId(mRaw, times);
      const vId = matchTimeId(vRaw, times);
      const pm = j.placarMandante === null || j.placarMandante === undefined ? '' : String(j.placarMandante);
      const pv = j.placarVisitante === null || j.placarVisitante === undefined ? '' : String(j.placarVisitante);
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

      return {
        uid: `dj-${idx}-${Date.now()}`,
        rodada: Number(j.rodada) || (fase === 'final' ? 4 : 1),
        fase,
        rawMandante: mRaw,
        rawVisitante: vRaw,
        timeMandanteId: mId,
        timeVisitanteId: vId,
        placarMandante: pm,
        placarVisitante: pv,
        data: j.data || '',
        horario: j.horario || '',
        status,
      };
    });

    const cList: DraftClassificacao[] = (data.classificacao || []).map((c, idx) => ({
      uid: `dc-${idx}-${Date.now()}`,
      rawTime: c.time || '',
      timeId: matchTimeId(c.time || '', times),
      pontos: Number(c.pontos) || 0,
      jogos: Number(c.jogos) || 0,
      vitorias: Number(c.vitorias) || 0,
      empates: Number(c.empates) || 0,
      derrotas: Number(c.derrotas) || 0,
      golsPro: Number(c.golsPro) || 0,
      golsContra: Number(c.golsContra) || 0,
    }));

    const aList: DraftArtilharia[] = (data.artilharia || []).map((a, idx) => {
      const tId = matchTimeId(a.time || '', times);
      const assocId = matchAssociadoId(a.jogador || '', tId, assocList);
      return {
        uid: `da-${idx}-${Date.now()}`,
        rawJogador: a.jogador || '',
        rawTime: a.time || '',
        associadoId: assocId,
        novoNome: a.jogador || '',
        timeId: tId || assocList.find((x) => x.id === assocId)?.timeId || '',
        gols: Math.max(0, Number(a.gols) || 0),
      };
    });

    const kList: DraftCartao[] = (data.cartoes || []).map((c, idx) => {
      const tId = matchTimeId(c.time || '', times);
      const assocId = matchAssociadoId(c.jogador || '', tId, assocList);
      return {
        uid: `dk-${idx}-${Date.now()}`,
        rawJogador: c.jogador || '',
        rawTime: c.time || '',
        associadoId: assocId,
        novoNome: c.jogador || '',
        timeId: tId || assocList.find((x) => x.id === assocId)?.timeId || '',
        amarelos: Math.max(0, Number(c.amarelos) || 0),
        vermelhos: Math.max(0, Number(c.vermelhos) || 0),
      };
    });

    const pList: DraftPenalidade[] = (data.penalidades || []).map((p, idx) => {
      const tId = matchTimeId(p.time || '', times);
      const assocId = matchAssociadoId(p.jogador || '', tId, assocList);
      return {
        uid: `dp-${idx}-${Date.now()}`,
        rawJogador: p.jogador || '',
        rawTime: p.time || '',
        associadoId: assocId,
        novoNome: p.jogador || '',
        timeId: tId || assocList.find((x) => x.id === assocId)?.timeId || '',
        motivo: p.motivo || 'Penalidade importada do Copa Fácil',
        jogosSuspensao: Math.max(1, Number(p.jogosSuspensao) || 1),
      };
    });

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
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/copafacil/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlToFetch }),
      });
      const json = (await resp.json()) as ExtractedApiResponse;
      if (!resp.ok || !json.ok || !json.data) {
        setErrorMsg(
          json.message ||
            'Não foi possível ler o link automaticamente. Use prints (PNG/JPG/WEBP) ou PDF no bloco principal acima.'
        );
        return;
      }
      populatePreviewFromApi(json.data);
      setStatusMsg('Dados extraídos do link! Confira, ajuste nomes se necessário e confirme.');
    } catch {
      setErrorMsg(
        'Erro de conexão com o servidor ao buscar o link. Use prints ou PDF no bloco principal acima.'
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

  const handleExtractFilesAndText = async () => {
    if (!pasteText.trim() && attachedFiles.length === 0) {
      setErrorMsg('Anexe pelo menos 1 print ou PDF, ou cole o texto do Copa Fácil.');
      return;
    }
    setLoading(true);
    setLoadingSource('files');
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/copafacil/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: pasteText.trim(),
          files: attachedFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
        }),
      });
      const json = (await resp.json().catch(() => ({ ok: false }))) as ExtractedApiResponse;
      if (!resp.ok || !json.ok || !json.data) {
        setErrorMsg(
          json.message ||
            'Não foi possível extrair os dados. Verifique se as imagens ou PDF estão nítidos e tente novamente.'
        );
        return;
      }
      populatePreviewFromApi(json.data);
      setStatusMsg('Leitura concluída! Revise cada aba abaixo antes de salvar no campeonato.');
    } catch {
      setErrorMsg(
        'Falha de conexão ao enviar os arquivos para leitura. Verifique sua internet e tente novamente.'
      );
    } finally {
      setLoading(false);
      setLoadingSource(null);
    }
  };

  const handleConfirmImport = () => {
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
        perfil: 'associado',
        ehAssociadoOficial: false,
        cargoDirecao: 'Convidado Campeonato',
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
    let nextClassificacaoImportada: ClassificacaoImportadaItem[] | null | undefined =
      store.classificacaoImportada ?? null;

    if (includeCat.jogos && draftJogos.length > 0) {
      const validDraftJogos = draftJogos.filter((j) => j.timeMandanteId && j.timeVisitanteId);

      if (mergeMode.jogos === 'substituir') {
        const mappedNew: Jogo[] = validDraftJogos.map((dj, idx) => {
          const existingMatch = store.jogos.find(
            (ex) =>
              ex.fase === dj.fase &&
              ex.rodada === dj.rodada &&
              ex.timeMandanteId === dj.timeMandanteId &&
              ex.timeVisitanteId === dj.timeVisitanteId
          );
          const pm = dj.placarMandante !== '' ? Number(dj.placarMandante) : null;
          const pv = dj.placarVisitante !== '' ? Number(dj.placarVisitante) : null;
          const dataIso = normalizeDateToIso(dj.data, dj.rodada) || existingMatch?.dataIso;
          return {
            id: existingMatch?.id || `jogo-cf-${idx + 1}-${Date.now()}`,
            campeonatoId: store.campeonatoAtual.id,
            numeroJogo: existingMatch?.numeroJogo ?? idx + 1,
            fase: dj.fase,
            rodada: dj.rodada,
            timeMandanteId: dj.timeMandanteId,
            timeVisitanteId: dj.timeVisitanteId,
            placarMandante: pm,
            placarVisitante: pv,
            horario: dj.horario || existingMatch?.horario || '16:00',
            dataIso,
            local: existingMatch?.local || store.campeonatoAtual.localPadrao,
            rotuloData: dj.data || existingMatch?.rotuloData || `${dj.rodada}ª Rodada`,
            status: pm !== null && pv !== null ? 'finalizado' : dj.status,
          };
        });
        if (mappedNew.length > 0) {
          nextJogos = mappedNew;
          nextClassificacaoImportada = null;
        }
      } else {
        // Mesclar sem duplicar: atualiza jogos existentes correspondentes ou adiciona se não existir
        validDraftJogos.forEach((dj, idx) => {
          const pm = dj.placarMandante !== '' ? Number(dj.placarMandante) : null;
          const pv = dj.placarVisitante !== '' ? Number(dj.placarVisitante) : null;
          const matchIdx = nextJogos.findIndex(
            (ex) =>
              ((ex.rodada === dj.rodada && ex.fase === dj.fase) ||
                dj.fase === 'final') &&
              ex.timeMandanteId === dj.timeMandanteId &&
              ex.timeVisitanteId === dj.timeVisitanteId
          );
          const fallbackIdx =
            matchIdx === -1
              ? nextJogos.findIndex(
                  (ex) =>
                    ex.fase === dj.fase &&
                    ex.timeMandanteId === dj.timeMandanteId &&
                    ex.timeVisitanteId === dj.timeVisitanteId
                )
              : matchIdx;

          if (fallbackIdx !== -1) {
            const cur = nextJogos[fallbackIdx];
            nextJogos[fallbackIdx] = {
              ...cur,
              placarMandante: pm !== null ? pm : cur.placarMandante,
              placarVisitante: pv !== null ? pv : cur.placarVisitante,
              horario: dj.horario || cur.horario,
              dataIso: normalizeDateToIso(dj.data, dj.rodada) || cur.dataIso,
              rotuloData: dj.data || cur.rotuloData,
              status: pm !== null && pv !== null ? 'finalizado' : dj.status,
            };
          } else {
            nextJogos.push({
              id: `jogo-cf-${nextJogos.length + idx + 1}-${Date.now()}`,
              campeonatoId: store.campeonatoAtual.id,
              numeroJogo: nextJogos.length + 1,
              fase: dj.fase,
              rodada: dj.rodada,
              timeMandanteId: dj.timeMandanteId,
              timeVisitanteId: dj.timeVisitanteId,
              placarMandante: pm,
              placarVisitante: pv,
              horario: dj.horario || '16:00',
              dataIso: normalizeDateToIso(dj.data, dj.rodada),
              local: store.campeonatoAtual.localPadrao,
              rotuloData: dj.data || `${dj.rodada}ª Rodada`,
              status: pm !== null && pv !== null ? 'finalizado' : dj.status,
            });
          }
        });
        nextClassificacaoImportada = null;
      }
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
    let nextSumulas: SumulaJogo[] = [...store.sumulas];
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
      const nowIso = new Date().toISOString();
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
      const nowIso = new Date().toISOString();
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

    const cleanSavedLink = linkInput.trim() || savedLink;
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
        ultimaImportacaoEm: new Date().toISOString(),
      },
    };

    onApplyImport(nextStore);
    setHasPreview(false);
    setStatusMsg('Importação salva! Classificação, tabela, artilharia e disciplina atualizadas.');
  };

  const categoryTabs: Array<{ id: ImportCategory; label: string; count: number }> = [
    { id: 'jogos', label: 'Jogos / Rodadas', count: draftJogos.length },
    { id: 'classificacao', label: 'Classificação', count: draftClassificacao.length },
    { id: 'artilharia', label: 'Artilharia', count: draftArtilharia.length },
    { id: 'cartoes', label: 'Cartões', count: draftCartoes.length },
    { id: 'penalidades', label: 'Penalidades', count: draftPenalidades.length },
  ];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[10px] font-bold uppercase">
              Direção · Integração
            </span>
            <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
              Importar do Copa Fácil
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ultimaImportacao
                ? `Última importação: ${new Date(ultimaImportacao).toLocaleString('pt-BR')}`
                : 'Nenhuma importação realizada ainda.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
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
                <span>Desfazer importação</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* CAMINHO PRINCIPAL: Importar por print, PDF ou texto */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border-2 border-[#A3E635]/45 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Importar por print, PDF ou texto</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Anexe até {MAX_COPAFACIL_FILES} arquivos (prints PNG, JPG, WEBP ou PDF de até 10 MB cada) de jogos, classificação, artilharia, cartões ou penalidades — tudo é lido de uma vez.
                </p>
              </div>
              <label className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>Anexar Prints / PDF ({attachedFiles.length}/{MAX_COPAFACIL_FILES})</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  multiple
                  onChange={handleFilesUpload}
                  className="hidden"
                />
              </label>
            </div>

            {attachedFiles.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {attachedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="relative rounded-xl overflow-hidden border border-emerald-800/50 bg-white dark:bg-[#0C2422] flex flex-col"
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
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Texto copiado do Copa Fácil (opcional)
              </label>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Se preferir, cole aqui também o texto copiado de qualquer aba do Copa Fácil..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleExtractFilesAndText()}
              className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && loadingSource === 'files' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Lendo seus arquivos…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Ler Arquivos e Gerar Pré-visualização</span>
                </>
              )}
            </button>
          </div>

          {/* CAMINHO SECUNDÁRIO RECOLHIDO: Por link */}
          <div className="rounded-2xl bg-slate-50 dark:bg-[#071716]/60 border border-slate-200 dark:border-emerald-900/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowLinkMethod((prev) => !prev)}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-[#0C2422] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Link2 className="w-4 h-4 text-slate-400" />
                <span>Por link (opção secundária)</span>
              </span>
              {showLinkMethod ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showLinkMethod && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-200 dark:border-emerald-900/50 space-y-3">
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-800 dark:text-amber-200">
                  O Copa Fácil monta as tabelas pelo navegador, então a leitura por link normalmente não funciona. Use prints ou PDF.
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="https://copafacil.com/12campeonatobabadachacara"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleFetchByLink()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 dark:bg-[#112E2B] hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading && loadingSource === 'link' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Lendo link…</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        <span>Tentar ler link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/50 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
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
                    Pré-visualização Antes de Salvar ({totalPreviewCount} itens encontrados)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Campos destacados em âmbar precisam de vínculo manual ou criação de novo jogador.
                  </p>
                </div>
              </div>

              {/* Abas das categorias */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categoryTabs.map((tab) => {
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveCategory(tab.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-[#A3E635] text-[#071716]'
                          : 'bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-300'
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
                  <span>Importar esta categoria</span>
                </label>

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
              </div>

              {/* Tabela Editável: JOGOS */}
              {activeCategory === 'jogos' && (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {draftJogos.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhum jogo identificado neste conteúdo.
                    </p>
                  ) : (
                    draftJogos.map((j) => {
                      const unresolved = !j.timeMandanteId || !j.timeVisitanteId;
                      return (
                        <div
                          key={j.uid}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            unresolved
                              ? 'bg-amber-500/10 border-amber-400/70'
                              : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500">Rodada</span>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                value={j.rodada}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid ? { ...x, rodada: Number(e.target.value) || 1 } : x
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
                                <option value="turno">Turno</option>
                                <option value="returno">Returno</option>
                                <option value="final">Final</option>
                              </select>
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
                              <select
                                value={j.timeMandanteId}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid ? { ...x, timeMandanteId: e.target.value } : x
                                    )
                                  )
                                }
                                className={`w-full min-h-[34px] px-2 rounded-lg border bg-slate-50 dark:bg-[#071716] ${
                                  !j.timeMandanteId
                                    ? 'border-amber-500 text-amber-600 dark:text-amber-300'
                                    : 'border-slate-200 dark:border-emerald-900/60'
                                }`}
                              >
                                <option value="">Vincular ({j.rawMandante})...</option>
                                {store.times.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nomeTime}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                min={0}
                                value={j.placarMandante}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid ? { ...x, placarMandante: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="-"
                                className="w-11 min-h-[34px] px-1 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
                              />
                              <span className="font-bold text-slate-400">×</span>
                              <input
                                type="number"
                                min={0}
                                value={j.placarVisitante}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid ? { ...x, placarVisitante: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="-"
                                className="w-11 min-h-[34px] px-1 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
                              />
                            </div>

                            <div>
                              <select
                                value={j.timeVisitanteId}
                                onChange={(e) =>
                                  setDraftJogos((prev) =>
                                    prev.map((x) =>
                                      x.uid === j.uid ? { ...x, timeVisitanteId: e.target.value } : x
                                    )
                                  )
                                }
                                className={`w-full min-h-[34px] px-2 rounded-lg border bg-slate-50 dark:bg-[#071716] ${
                                  !j.timeVisitanteId
                                    ? 'border-amber-500 text-amber-600 dark:text-amber-300'
                                    : 'border-slate-200 dark:border-emerald-900/60'
                                }`}
                              >
                                <option value="">Vincular ({j.rawVisitante})...</option>
                                {store.times.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nomeTime}
                                  </option>
                                ))}
                              </select>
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
                        className={`p-3 rounded-xl border text-xs grid grid-cols-2 sm:grid-cols-8 gap-2 items-center ${
                          !c.timeId
                            ? 'bg-amber-500/10 border-amber-400/70'
                            : 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                        }`}
                      >
                        <div className="col-span-2 sm:col-span-2">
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
                        </div>
                        {(
                          [
                            ['pontos', 'PTS'],
                            ['jogos', 'J'],
                            ['vitorias', 'V'],
                            ['empates', 'E'],
                            ['derrotas', 'D'],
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
                              className="w-full min-h-[30px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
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
                      const unresolved = !a.associadoId;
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
                          </div>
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
                              className="w-16 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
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
                      const unresolved = !c.associadoId;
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
                              className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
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
                              className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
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
                      const unresolved = !p.associadoId;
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
                                className="w-14 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-center font-mono font-bold"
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-emerald-900/60">
                <button
                  type="button"
                  onClick={() => setHasPreview(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Descartar Prévia
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Confirmar e Salvar Importação</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
