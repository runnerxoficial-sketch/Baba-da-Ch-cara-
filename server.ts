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
    torneio: {
      type: Type.OBJECT,
      properties: {
        nome: { type: Type.STRING },
        ano: { type: Type.INTEGER, nullable: true },
        campeao: { type: Type.STRING },
        vice: { type: Type.STRING },
        artilheiro: { type: Type.STRING },
        placarFinal: { type: Type.STRING },
      },
    },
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

const EXTRACTION_SYSTEM_INSTRUCTION = `Você é um extrator estruturado de dados esportivos do site Copa Fácil para o campeonato amador Baba da Chácara.
Analise o texto e/ou prints/PDFs fornecidos e retorne APENAS JSON válido seguindo exatamente o schema solicitado.
Regras:
- Todos os jogos são disputados no mesmo campo (não há mando de campo). Use "timeMandante" para a 1ª equipe listada no confronto (Time A) e "timeVisitante" para a 2ª equipe listada (Time B), com seus respectivos placares em "placarMandante" e "placarVisitante".
- Em "torneio": caso o print ou texto mostre título do torneio, ano, campeão, vice, artilheiro geral ou placar da final, preencha os campos correspondentes.
- Em "jogos": fase deve ser "turno", "returno" ou "final". status deve ser "finalizado", "agendado", "em_andamento" ou "adiado". Se o placar ainda não aconteceu, deixe placarMandante e placarVisitante como null e status "agendado". Se houver placar numérico, status "finalizado".
- Em "classificacao": extraia pontos, jogos, vitorias, empates, derrotas, golsPro, golsContra.
- Em "artilharia": extraia jogador, time (ou vazio se não informado) e gols.
- Em "cartoes": extraia jogador, time, amarelos e vermelhos.
- Em "penalidades": extraia jogador, time, motivo e jogosSuspensao (use 1 se não especificado).
- Se uma categoria não aparecer no conteúdo, retorne array vazio []. Nunca invente jogadores ou placares.`;

async function extractWithGemini(params: {
  text?: string;
  images?: Array<{ mimeType: string; dataBase64: string }>;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Use a extração instantânea de Texto/Tabela ou JSON/CSV, ou configure GEMINI_API_KEY em Settings > Secrets para leitura de imagens.'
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
      ? `Extraia resumo do torneio, jogos, rodadas, classificação, artilharia, cartões e penalidades do conteúdo e arquivos anexados abaixo:\n\n${params.text.slice(0, 60000)}`
      : 'Extraia resumo do torneio, jogos, rodadas, classificação, artilharia, cartões e penalidades dos arquivos (imagens e/ou PDFs) anexados do Copa Fácil.';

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
    torneio:
      parsed.torneio && typeof parsed.torneio === 'object'
        ? (parsed.torneio as Record<string, unknown>)
        : undefined,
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

  // Fallback para PDFs escaneados / sem texto selecionável na Importação Rápida dos 4 Times
  app.post('/api/baba-rapido/extract-pdf', async (req, res) => {
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : 'application/pdf';
    if (!dataBase64 || mimeType !== 'application/pdf') {
      res.status(400).json({
        ok: false,
        message: 'Envie um arquivo PDF válido.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(400).json({
        ok: false,
        message: 'Este PDF parece ser apenas imagem (escaneado) e a extração por IA não está configurada. Copie e cole os nomes na caixa de texto.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: dataBase64 } },
            {
              text: 'Transcreva em texto puro os times sorteados e os nomes dos jogadores exatamente como aparecem (ex: Time A, Time B, Time C, Time D e um jogador por linha, mantendo indicações de goleiro/linha se houver). Retorne apenas o texto organizado, sem explicações.',
            },
          ],
        },
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        res.status(422).json({
          ok: false,
          message: 'Não foi possível extrair nomes do PDF. Cole o texto diretamente na caixa acima.',
        });
        return;
      }
      res.json({ ok: true, text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao ler PDF.';
      res.status(500).json({
        ok: false,
        message: `Não foi possível ler o PDF: ${msg}. Cole os nomes na caixa de texto.`,
      });
    }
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

  // Relay de auto-cadastro pendente de Associados (aprovação pela Diretoria)
  interface RelayPendingAssociado {
    id: string;
    nome: string;
    apelido: string;
    posicao: 'Goleiro' | 'Zagueiro' | 'Meia' | 'Atacante' | 'Linha';
    ehGoleiro: boolean;
    criadoEm: string;
  }
  const PENDENTES_RELAY_FILE = path.resolve(__dirname, '.baba_pendentes_associados.json');
  const loadPendentesRelay = (): RelayPendingAssociado[] => {
    try {
      if (fs.existsSync(PENDENTES_RELAY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(PENDENTES_RELAY_FILE, 'utf-8'));
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  };
  const savePendentesRelay = (items: RelayPendingAssociado[]) => {
    try {
      fs.writeFileSync(PENDENTES_RELAY_FILE, JSON.stringify(items.slice(-100)), 'utf-8');
    } catch {
      // ignore
    }
  };
  let pendentesAssociadosRelay: RelayPendingAssociado[] = loadPendentesRelay();

  app.get('/api/associados/pendentes', (_req, res) => {
    res.json({ ok: true, pendentes: pendentesAssociadosRelay });
  });

  app.post('/api/associados/pendentes', (req, res) => {
    const nomeRaw = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
    const apelidoRaw = typeof req.body?.apelido === 'string' ? req.body.apelido.trim() : '';
    const posicaoRaw = typeof req.body?.posicao === 'string' ? req.body.posicao.trim() : 'Linha';
    if (nomeRaw.length < 2) {
      res.status(400).json({ ok: false, message: 'Informe seu nome completo.' });
      return;
    }
    const validPos: Array<RelayPendingAssociado['posicao']> = [
      'Goleiro',
      'Zagueiro',
      'Meia',
      'Atacante',
      'Linha',
    ];
    const posicao = validPos.includes(posicaoRaw as RelayPendingAssociado['posicao'])
      ? (posicaoRaw as RelayPendingAssociado['posicao'])
      : 'Linha';
    const item: RelayPendingAssociado = {
      id: `assoc-pend-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      nome: nomeRaw.slice(0, 80),
      apelido: (apelidoRaw || nomeRaw.split(/\s+/)[0] || nomeRaw).slice(0, 40),
      posicao,
      ehGoleiro: posicao === 'Goleiro',
      criadoEm: new Date().toISOString(),
    };
    pendentesAssociadosRelay = [item, ...pendentesAssociadosRelay].slice(0, 100);
    savePendentesRelay(pendentesAssociadosRelay);
    res.json({ ok: true, pendente: item });
  });

  app.post('/api/associados/pendentes/clear', (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!id) {
      res.status(400).json({ ok: false, message: 'ID inválido.' });
      return;
    }
    pendentesAssociadosRelay = pendentesAssociadosRelay.filter((p) => p.id !== id);
    savePendentesRelay(pendentesAssociadosRelay);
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
