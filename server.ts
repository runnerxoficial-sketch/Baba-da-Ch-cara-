import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Cliente Gemini exclusivamente no servidor
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Proteção SSRF: permite apenas links públicos do domínio copafacil.com
function validateCopaFacilUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost =
      host === 'copafacil.com' ||
      host === 'www.copafacil.com' ||
      host.endsWith('.copafacil.com');
    if (!isAllowedHost) return null;
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

function htmlToReadableText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n');

  const withBreaks = withoutScripts
    .replace(/<\/(tr|p|div|li|h1|h2|h3|h4|section|article)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ');

  return withBreaks
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    jogos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          rodada: { type: Type.INTEGER },
          fase: { type: Type.STRING },
          timeMandante: { type: Type.STRING },
          timeVisitante: { type: Type.STRING },
          placarMandante: { type: Type.INTEGER, nullable: true },
          placarVisitante: { type: Type.INTEGER, nullable: true },
          data: { type: Type.STRING },
          horario: { type: Type.STRING },
          status: { type: Type.STRING },
        },
        required: ['timeMandante', 'timeVisitante'],
      },
    },
    classificacao: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          time: { type: Type.STRING },
          pontos: { type: Type.INTEGER },
          jogos: { type: Type.INTEGER },
          vitorias: { type: Type.INTEGER },
          empates: { type: Type.INTEGER },
          derrotas: { type: Type.INTEGER },
          golsPro: { type: Type.INTEGER },
          golsContra: { type: Type.INTEGER },
        },
        required: ['time', 'pontos'],
      },
    },
    artilharia: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          jogador: { type: Type.STRING },
          time: { type: Type.STRING },
          gols: { type: Type.INTEGER },
        },
        required: ['jogador', 'gols'],
      },
    },
    cartoes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          jogador: { type: Type.STRING },
          time: { type: Type.STRING },
          amarelos: { type: Type.INTEGER },
          vermelhos: { type: Type.INTEGER },
        },
        required: ['jogador'],
      },
    },
    penalidades: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          jogador: { type: Type.STRING },
          time: { type: Type.STRING },
          motivo: { type: Type.STRING },
          jogosSuspensao: { type: Type.INTEGER },
        },
        required: ['jogador'],
      },
    },
  },
};

const EXTRACTION_SYSTEM_INSTRUCTION = `Você é um extrator estruturado de dados esportivos do site Copa Fácil para um campeonato de futebol amador.
Analise o texto e/ou prints fornecidos e retorne APENAS JSON válido seguindo exatamente o schema solicitado.
Regras:
- Em "jogos": fase deve ser "turno", "returno" ou "final". status deve ser "finalizado", "agendado", "em_andamento" ou "adiado". Se o placar ainda não aconteceu, deixe placarMandante e placarVisitante como null e status "agendado". Se houver placar numérico, status "finalizado".
- Em "classificacao": extraia pontos, jogos, vitorias, empates, derrotas, golsPro, golsContra.
- Em "artilharia": extraia jogador, time (ou vazio se não informado) e gols.
- Em "cartoes": extraia jogador, time, amarelos e vermelhos.
- Em "penalidades": extraia jogador, time, motivo e jogosSuspensao (use 1 se não especificado).
- Se uma categoria não aparecer no conteúdo, retorne array vazio []. Nunca invente jogadores ou placares.`;

interface RelayVoterRecord {
  rodada: number;
  token: string;
  eleitorId: string;
  nome: string;
  tipo: string;
  ehAssociado?: boolean;
  associadoId?: string;
}

interface RelayVotePayload {
  id: string;
  rodada: number;
  eleitorId: string;
  eleitorNome: string;
  eleitorTipo: string;
  capitaoAssociadoId: string;
  timeId: string;
  melhorJogadorId: string;
  goleiroId?: string;
  linhaIds?: string[];
  linhaEscalacao?: Array<{ associadoId: string; zona: string }>;
  enviadoEm: string;
}

interface RelayState {
  updatedAt: string;
  votersByRound: Record<string, RelayVoterRecord[]>;
  votesByRound: Record<string, RelayVotePayload[]>;
  snapshot: Record<string, unknown> | null;
}

const RELAY_FILE = path.join('/tmp', 'baba_chacara_voting_relay.json');

function normalizeRelayVoter(v: RelayVoterRecord): RelayVoterRecord {
  if (v.tipo === 'associado') {
    return { ...v, tipo: 'convidado', ehAssociado: true };
  }
  return v;
}

function normalizeRelayVote(v: RelayVotePayload): RelayVotePayload {
  const isGuest =
    v.eleitorTipo === 'convidado' ||
    v.eleitorTipo === 'associado' ||
    (!v.eleitorTipo && Boolean(v.eleitorId?.startsWith('extra-')));
  if (isGuest) {
    return {
      id: v.id,
      rodada: v.rodada,
      eleitorId: v.eleitorId,
      eleitorNome: v.eleitorNome,
      eleitorTipo: 'convidado',
      capitaoAssociadoId: v.capitaoAssociadoId,
      timeId: v.timeId || '',
      melhorJogadorId: v.melhorJogadorId,
      enviadoEm: v.enviadoEm,
    };
  }
  return v;
}

function normalizeRelayState(raw: RelayState): RelayState {
  const votersByRound: Record<string, RelayVoterRecord[]> = {};
  for (const [k, list] of Object.entries(raw.votersByRound || {})) {
    votersByRound[k] = Array.isArray(list) ? list.map(normalizeRelayVoter) : [];
  }
  const votesByRound: Record<string, RelayVotePayload[]> = {};
  for (const [k, list] of Object.entries(raw.votesByRound || {})) {
    votesByRound[k] = Array.isArray(list) ? list.map(normalizeRelayVote) : [];
  }
  return {
    updatedAt: raw.updatedAt || new Date().toISOString(),
    votersByRound,
    votesByRound,
    snapshot: raw.snapshot ?? null,
  };
}

function loadRelayState(): RelayState {
  try {
    if (fs.existsSync(RELAY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RELAY_FILE, 'utf-8')) as RelayState;
      if (parsed && typeof parsed === 'object') return normalizeRelayState(parsed);
    }
  } catch {
    // ignore
  }
  return {
    updatedAt: new Date().toISOString(),
    votersByRound: {},
    votesByRound: {},
    snapshot: null,
  };
}

function saveRelayState(next: RelayState): void {
  try {
    fs.writeFileSync(RELAY_FILE, JSON.stringify(next), 'utf-8');
  } catch {
    // ignore
  }
}

let relayState: RelayState = loadRelayState();

async function extractWithGemini(params: {
  text?: string;
  images?: Array<{ mimeType: string; dataBase64: string }>;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Configure em Settings > Secrets para usar a extração inteligente.'
    );
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.images && params.images.length > 0) {
    for (const img of params.images) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.dataBase64,
        },
      });
    }
  }

  const promptText =
    params.text && params.text.trim().length > 0
      ? `Extraia jogos, rodadas, classificação, artilharia, cartões e penalidades do conteúdo e arquivos anexados abaixo:\n\n${params.text.slice(0, 60000)}`
      : 'Extraia jogos, rodadas, classificação, artilharia, cartões e penalidades dos arquivos (imagens e/ou PDFs) anexados do Copa Fácil.';

  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;

  return {
    jogos: Array.isArray(parsed.jogos) ? parsed.jogos : [],
    classificacao: Array.isArray(parsed.classificacao) ? parsed.classificacao : [],
    artilharia: Array.isArray(parsed.artilharia) ? parsed.artilharia : [],
    cartoes: Array.isArray(parsed.cartoes) ? parsed.cartoes : [],
    penalidades: Array.isArray(parsed.penalidades) ? parsed.penalidades : [],
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '120mb' }));

  app.use(
    (
      err: { type?: string; status?: number } | null,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err && (err.type === 'entity.too.large' || err.status === 413)) {
        res.status(413).json({
          ok: false,
          message:
            'Os arquivos anexados ultrapassaram o limite de envio (máximo 8 arquivos de até 10 MB cada). Remova algum arquivo ou envie prints menores.',
        });
        return;
      }
      next(err);
    }
  );

  // ROTA MÉTODO A: Buscar link público do Copa Fácil no servidor
  app.post('/api/copafacil/fetch-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const validUrl = validateCopaFacilUrl(rawUrl);

    if (!validUrl) {
      res.status(400).json({
        ok: false,
        blockedOrUnrecognized: true,
        message:
          'Informe um link válido do domínio copafacil.com (ex.: https://copafacil.com/12campeonatobabadachacara).',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      let currentUrl = validUrl;
      let html = '';
      let finalStatus = 0;

      // Segue no máximo 3 redirecionamentos validando o domínio em cada passo
      for (let hop = 0; hop < 3; hop++) {
        const resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (compatible; BabaDaChacaraBot/1.0; +https://copafacil.com)',
            Accept: 'text/html,application/xhtml+xml,application/json',
          },
        });
        finalStatus = resp.status;

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          const nextParsed = validateCopaFacilUrl(new URL(loc, currentUrl).toString());
          if (!nextParsed) {
            clearTimeout(timeoutId);
            res.status(422).json({
              ok: false,
              blockedOrUnrecognized: true,
              message:
                'O link redirecionou para um domínio externo não suportado. Use o Método B (colar texto ou enviar print).',
            });
            return;
          }
          currentUrl = nextParsed;
          continue;
        }

        if (!resp.ok) {
          clearTimeout(timeoutId);
          res.status(422).json({
            ok: false,
            blockedOrUnrecognized: true,
            message: `O Copa Fácil respondeu com status ${resp.status} e bloqueou a leitura direta. Use o Método B: copie o texto da página ou envie um print.`,
          });
          return;
        }

        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 2 * 1024 * 1024) {
          clearTimeout(timeoutId);
          res.status(422).json({
            ok: false,
            blockedOrUnrecognized: true,
            message: 'Página excedeu o limite de leitura. Use o Método B (colar texto ou print).',
          });
          return;
        }
        html = new TextDecoder('utf-8').decode(buf);
        break;
      }

      clearTimeout(timeoutId);

      const readableText = htmlToReadableText(html);
      const looksLikeEmptySpa =
        readableText.length < 180 ||
        /enable javascript|cloudflare|just a moment|captcha/i.test(readableText);

      if (looksLikeEmptySpa || finalStatus >= 400) {
        res.status(422).json({
          ok: false,
          blockedOrUnrecognized: true,
          message:
            'O link do Copa Fácil exige navegador interativo ou bloqueou leitura automática. Use o Método B abaixo: cole o texto copiado das abas ou envie prints da tela.',
        });
        return;
      }

      const extracted = await extractWithGemini({ text: readableText });
      const totalItems =
        extracted.jogos.length +
        extracted.classificacao.length +
        extracted.artilharia.length +
        extracted.cartoes.length +
        extracted.penalidades.length;

      if (totalItems === 0) {
        res.status(422).json({
          ok: false,
          blockedOrUnrecognized: true,
          message:
            'A página não trouxe tabelas reconhecíveis diretamente no HTML (formato dinâmico). Use o Método B: copie o texto da página no Copa Fácil ou envie um print.',
        });
        return;
      }

      res.json({ ok: true, data: extracted, fetchedUrl: currentUrl.toString() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao acessar o link.';
      const isKeyMissing = msg.includes('GEMINI_API_KEY');
      res.status(isKeyMissing ? 400 : 422).json({
        ok: false,
        blockedOrUnrecognized: !isKeyMissing,
        message: isKeyMissing
          ? msg
          : 'Não foi possível ler o link automaticamente (bloqueio ou tempo esgotado). Use o Método B: cole o texto copiado ou envie um print.',
      });
    }
  });

  // ROTA PRINCIPAL: Extrair prints (PNG/JPG/WEBP), PDFs e/ou texto colado via Gemini no servidor
  app.post('/api/copafacil/extract', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const rawFiles = Array.isArray(req.body?.files)
      ? req.body.files
      : Array.isArray(req.body?.images)
      ? req.body.images
      : [];

    if (rawFiles.length > 8) {
      res.status(400).json({
        ok: false,
        message: 'Envie no máximo 8 arquivos por vez (prints PNG/JPG/WEBP ou PDFs).',
      });
      return;
    }

    const allowedMimes = new Set([
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
    ]);
    const MAX_FILE_BYTES = 10 * 1024 * 1024;
    const validFiles: Array<{ mimeType: string; dataBase64: string }> = [];

    for (const file of rawFiles) {
      if (!file || typeof file !== 'object') continue;
      const mimeType = typeof file.mimeType === 'string' ? file.mimeType.trim().toLowerCase() : '';
      const dataBase64 = typeof file.dataBase64 === 'string' ? file.dataBase64.trim() : '';
      const fileName = typeof file.name === 'string' && file.name ? file.name : 'arquivo';

      if (!allowedMimes.has(mimeType)) {
        res.status(400).json({
          ok: false,
          message: `Formato não suportado em "${fileName}". Use apenas PNG, JPG, WEBP ou PDF.`,
        });
        return;
      }
      if (!dataBase64) {
        res.status(400).json({
          ok: false,
          message: `O arquivo "${fileName}" está vazio ou ilegível. Tente anexá-lo novamente.`,
        });
        return;
      }

      const approxBytes = Math.floor((dataBase64.length * 3) / 4);
      if (approxBytes > MAX_FILE_BYTES) {
        res.status(413).json({
          ok: false,
          message: `O arquivo "${fileName}" passa de 10 MB. Comprima ou envie um print/PDF menor.`,
        });
        return;
      }

      validFiles.push({ mimeType, dataBase64 });
    }

    if (!text.trim() && validFiles.length === 0) {
      res.status(400).json({
        ok: false,
        message: 'Anexe pelo menos 1 print ou PDF, ou cole o texto do Copa Fácil.',
      });
      return;
    }

    try {
      const extracted = await extractWithGemini({ text, images: validFiles });
      const totalItems =
        extracted.jogos.length +
        extracted.classificacao.length +
        extracted.artilharia.length +
        extracted.cartoes.length +
        extracted.penalidades.length;

      if (totalItems === 0) {
        res.status(422).json({
          ok: false,
          message:
            'Não foi possível identificar jogos, classificação, artilharia, cartões ou penalidades nos arquivos enviados. Tente prints mais nítidos das tabelas do Copa Fácil ou cole o texto abaixo.',
        });
        return;
      }

      res.json({ ok: true, data: extracted });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao processar os arquivos com Gemini.';
      const isKeyMissing = msg.includes('GEMINI_API_KEY');
      res.status(isKeyMissing ? 400 : 500).json({
        ok: false,
        message: isKeyMissing
          ? msg
          : `Não foi possível ler os arquivos: ${msg}. Tente enviar prints mais nítidos ou colar o texto.`,
      });
    }
  });

  // ROTAS DE VOTAÇÃO POR LINK INDIVIDUAL (permite abrir link único sem login)
  app.get('/api/votacao/state', (req, res) => {
    const rodada = typeof req.query.rodada === 'string' ? req.query.rodada : '';
    const token = typeof req.query.token === 'string' ? req.query.token : '';

    if (rodada && token) {
      const voters = relayState.votersByRound[rodada] || [];
      const voter = voters.find((v) => v.token === token) || null;
      if (!voter) {
        res.status(404).json({ ok: false, message: 'Link de votação inválido ou removido.' });
        return;
      }
      const existingVote =
        (relayState.votesByRound[rodada] || []).find((v) => v.eleitorId === voter.eleitorId) ||
        null;
      res.json({
        ok: true,
        voter,
        existingVote,
        snapshot: relayState.snapshot,
      });
      return;
    }

    res.json({
      ok: true,
      updatedAt: relayState.updatedAt,
      votesByRound: relayState.votesByRound,
    });
  });

  app.post('/api/votacao/sync', (req, res) => {
    const votersByRound = req.body?.votersByRound;
    const snapshot = req.body?.snapshot;
    if (votersByRound && typeof votersByRound === 'object') {
      const normalizedVoters: Record<string, RelayVoterRecord[]> = {};
      for (const [k, list] of Object.entries(votersByRound as Record<string, RelayVoterRecord[]>)) {
        normalizedVoters[k] = Array.isArray(list) ? list.map(normalizeRelayVoter) : [];
      }
      relayState.votersByRound = normalizedVoters;
    }
    if (snapshot && typeof snapshot === 'object') {
      relayState.snapshot = snapshot as Record<string, unknown>;
    }
    if (req.body?.votesByRound && typeof req.body.votesByRound === 'object') {
      const normalizedVotes: Record<string, RelayVotePayload[]> = {};
      for (const [k, list] of Object.entries(
        req.body.votesByRound as Record<string, RelayVotePayload[]>
      )) {
        normalizedVotes[k] = Array.isArray(list) ? list.map(normalizeRelayVote) : [];
      }
      relayState.votesByRound = normalizedVotes;
    }
    relayState.updatedAt = new Date().toISOString();
    saveRelayState(relayState);
    res.json({ ok: true, updatedAt: relayState.updatedAt });
  });

  app.post('/api/votacao/voto', (req, res) => {
    const rodadaNum = Number(req.body?.rodada);
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const voto = req.body?.voto as Partial<RelayVotePayload> | undefined;

    if (!rodadaNum || !token || !voto) {
      res.status(400).json({ ok: false, message: 'Dados de voto inválidos.' });
      return;
    }

    const rodadaKey = String(rodadaNum);
    const voters = relayState.votersByRound[rodadaKey] || [];
    const voter = voters.find((v) => v.token === token);
    if (!voter) {
      res.status(403).json({ ok: false, message: 'Token de eleitor inválido ou removido.' });
      return;
    }

    // Valida prazo da rodada no servidor
    const snap = relayState.snapshot as
      | {
          selecaoPrazos?: Record<string, { encerraEm?: string | null; encerrada?: boolean }>;
          jogadoresDoDiaByRound?: Record<string, string[]>;
        }
      | null;
    const prazo = snap?.selecaoPrazos?.[rodadaKey];
    if (prazo) {
      const expMs = prazo.encerraEm ? Date.parse(prazo.encerraEm) : NaN;
      const isClosed = Boolean(prazo.encerrada) || (!Number.isNaN(expMs) && Date.now() > expMs);
      if (isClosed) {
        res.status(403).json({ ok: false, message: 'A votação desta rodada já foi encerrada.' });
        return;
      }
    }

    const effectiveTipo = voter.tipo === 'associado' ? 'convidado' : voter.tipo;
    let cleanVote: RelayVotePayload;

    if (effectiveTipo === 'convidado') {
      // Convidado vota SOMENTE no Melhor Jogador (sem goleiroId / linhaIds)
      if (
        (typeof voto.goleiroId === 'string' && voto.goleiroId.trim().length > 0) ||
        (Array.isArray(voto.linhaIds) && voto.linhaIds.length > 0) ||
        (Array.isArray(voto.linhaEscalacao) && voto.linhaEscalacao.length > 0)
      ) {
        res.status(400).json({
          ok: false,
          message: 'Eleitores convidados votam apenas no Melhor Jogador do dia e não podem montar o Time do Dia.',
        });
        return;
      }
      if (typeof voto.melhorJogadorId !== 'string' || !voto.melhorJogadorId.trim()) {
        res.status(400).json({
          ok: false,
          message: 'Selecione um jogador que atuou nesta rodada para votar no Melhor Jogador.',
        });
        return;
      }
      const allowedIds = snap?.jogadoresDoDiaByRound?.[rodadaKey];
      if (Array.isArray(allowedIds) && allowedIds.length > 0 && !allowedIds.includes(voto.melhorJogadorId)) {
        res.status(400).json({
          ok: false,
          message: 'Você só pode votar em jogadores que atuaram nesta rodada.',
        });
        return;
      }

      cleanVote = {
        id: `voto-sel-r${rodadaNum}-${voter.eleitorId}`,
        rodada: rodadaNum,
        eleitorId: voter.eleitorId,
        eleitorNome: voter.nome,
        eleitorTipo: 'convidado',
        capitaoAssociadoId: voter.associadoId || voter.eleitorId,
        timeId: typeof voto.timeId === 'string' ? voto.timeId : '',
        melhorJogadorId: voto.melhorJogadorId,
        enviadoEm: new Date().toISOString(),
      };
    } else {
      const linhaIds = Array.isArray(voto.linhaIds)
        ? voto.linhaIds.filter((x) => typeof x === 'string')
        : [];
      const uniquePlayers = new Set([voto.goleiroId, ...linhaIds].filter(Boolean));
      if (
        typeof voto.goleiroId !== 'string' ||
        !voto.goleiroId ||
        linhaIds.length !== 6 ||
        uniquePlayers.size !== 7 ||
        typeof voto.melhorJogadorId !== 'string' ||
        !uniquePlayers.has(voto.melhorJogadorId)
      ) {
        res.status(400).json({
          ok: false,
          message: 'Selecione 1 goleiro, 6 jogadores de linha únicos e 1 Melhor Jogador entre os 7.',
        });
        return;
      }

      cleanVote = {
        id: `voto-sel-r${rodadaNum}-${voter.eleitorId}`,
        rodada: rodadaNum,
        eleitorId: voter.eleitorId,
        eleitorNome: voter.nome,
        eleitorTipo: effectiveTipo === 'presidente' ? 'presidente' : 'capitao',
        capitaoAssociadoId: voter.associadoId || voter.eleitorId,
        timeId: typeof voto.timeId === 'string' ? voto.timeId : '',
        melhorJogadorId: voto.melhorJogadorId,
        goleiroId: voto.goleiroId,
        linhaIds,
        linhaEscalacao: Array.isArray(voto.linhaEscalacao) ? voto.linhaEscalacao : [],
        enviadoEm: new Date().toISOString(),
      };
    }

    const existingList = relayState.votesByRound[rodadaKey] || [];
    relayState.votesByRound[rodadaKey] = [
      ...existingList.filter(
        (item) =>
          item.eleitorId !== voter.eleitorId &&
          !(voter.associadoId && item.capitaoAssociadoId === voter.associadoId)
      ),
      cleanVote,
    ];
    relayState.updatedAt = new Date().toISOString();
    saveRelayState(relayState);

    res.json({
      ok: true,
      voto: cleanVote,
      tokenHash: crypto.createHash('sha256').update(token).digest('hex').slice(0, 8),
    });
  });

  // ROTAS DO MURAL DO MEMORIAL (permite associados enviarem homenagens com moderação da Direção)
  const MEMORIAL_RELAY_FILE = path.join('/tmp', 'baba_chacara_memorial_relay.json');
  interface RelayMemorialItem {
    id: string;
    autorNome: string;
    autorAssociadoId?: string;
    mensagem: string;
    dataIso: string;
    status: 'pendente' | 'aprovado' | 'removido';
    criadoEm: string;
    moderadoPor?: string;
    moderadoEm?: string;
  }
  const loadMemorialRelay = (): RelayMemorialItem[] => {
    try {
      if (fs.existsSync(MEMORIAL_RELAY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MEMORIAL_RELAY_FILE, 'utf-8'));
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  };
  const saveMemorialRelay = (items: RelayMemorialItem[]) => {
    try {
      fs.writeFileSync(MEMORIAL_RELAY_FILE, JSON.stringify(items.slice(-200)), 'utf-8');
    } catch {
      // ignore
    }
  };

  let memorialHomenagensRelay: RelayMemorialItem[] = loadMemorialRelay();

  app.get('/api/memorial/homenagens', (_req, res) => {
    res.json({ ok: true, homenagens: memorialHomenagensRelay });
  });

  app.post('/api/memorial/homenagens', (req, res) => {
    const mensagemRaw = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : '';
    const autorRaw = typeof req.body?.autorNome === 'string' ? req.body.autorNome.trim() : '';
    const autorAssociadoId =
      typeof req.body?.autorAssociadoId === 'string' ? req.body.autorAssociadoId.trim() : undefined;

    if (!mensagemRaw) {
      res.status(400).json({ ok: false, message: 'Escreva uma mensagem de homenagem.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const item: RelayMemorialItem = {
      id: `hom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      autorNome: (autorRaw || 'Associado Baba da Chácara').slice(0, 120),
      ...(autorAssociadoId ? { autorAssociadoId: autorAssociadoId.slice(0, 128) } : {}),
      mensagem: mensagemRaw.slice(0, 280),
      dataIso: nowIso.slice(0, 10),
      status: 'pendente',
      criadoEm: nowIso,
    };

    memorialHomenagensRelay = [item, ...memorialHomenagensRelay].slice(0, 200);
    saveMemorialRelay(memorialHomenagensRelay);
    res.json({ ok: true, homenagem: item });
  });

  app.post('/api/memorial/homenagens/moderate', (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const status = req.body?.status;
    const moderadoPor = typeof req.body?.moderadoPor === 'string' ? req.body.moderadoPor : 'Direção';
    if (!id || (status !== 'aprovado' && status !== 'removido' && status !== 'pendente')) {
      res.status(400).json({ ok: false, message: 'Parâmetros de moderação inválidos.' });
      return;
    }
    const nowIso = new Date().toISOString();
    memorialHomenagensRelay = memorialHomenagensRelay.map((item) =>
      item.id === id ? { ...item, status, moderadoPor, moderadoEm: nowIso } : item
    );
    saveMemorialRelay(memorialHomenagensRelay);
    res.json({ ok: true });
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Baba da Chácara server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
