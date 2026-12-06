import { ChangeEvent, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Camera,
  Check,
  Edit3,
  MessageSquareHeart,
  Send,
  Star,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  Associado,
  CampeaoHistorico,
  Campeonato,
  MemorialData,
  MemorialHomenagem,
  NivelAcesso,
} from '../types/club';
import { comprimirComprovanteBase64, formatDataBR } from '../utils/financeiroHelpers';

interface MemorialSectionProps {
  nivelAcesso: NivelAcesso;
  isYuri: boolean;
  loggedAssociado: Associado | null;
  memorial: MemorialData;
  homenagens: MemorialHomenagem[];
  campeoesHistoricos: CampeaoHistorico[];
  campeonatoAtual: Campeonato;
  onUpdateMemorial: (patch: Partial<MemorialData>) => void;
  onAddHomenagem: (payload: { autorNome: string; mensagem: string }) => Promise<void> | void;
  onModerateHomenagem: (id: string, status: 'aprovado' | 'removido') => void;
}

export function MemorialSection({
  nivelAcesso,
  isYuri,
  loggedAssociado,
  memorial,
  homenagens,
  campeoesHistoricos,
  campeonatoAtual,
  onUpdateMemorial,
  onAddHomenagem,
  onModerateHomenagem,
}: MemorialSectionProps) {
  const isDirecao = nivelAcesso === 'direcao';

  const [editing, setEditing] = useState(false);
  const [tituloDraft, setTituloDraft] = useState(memorial.titulo);
  const [nascDraft, setNascDraft] = useState(memorial.dataNascimento);
  const [nascConfirmarDraft, setNascConfirmarDraft] = useState(
    Boolean(memorial.dataNascimentoConfirmar)
  );
  const [falecDraft, setFalecDraft] = useState(memorial.dataFalecimento);
  const [falecConfirmarDraft, setFalecConfirmarDraft] = useState(
    Boolean(memorial.dataFalecimentoConfirmar)
  );
  const [fraseDraft, setFraseDraft] = useState(memorial.fraseHomenagem);
  const [textoCopaDraft, setTextoCopaDraft] = useState(memorial.textoCopa);
  const [photoMsg, setPhotoMsg] = useState('');

  // Mural de homenagens
  const [autorDraft, setAutorDraft] = useState(
    loggedAssociado?.apelido || loggedAssociado?.nome || ''
  );
  const [mensagemDraft, setMensagemDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [enviadoFeedback, setEnviadoFeedback] = useState('');

  const edicoesCopaVM = useMemo(
    () =>
      campeoesHistoricos.filter(
        (c) =>
          c.nomeCopa === 'Copa Vinícius Moreira' ||
          c.temaCampeonato.toLowerCase().includes('vinícius moreira')
      ),
    [campeoesHistoricos]
  );

  const copaAtualEhMemorial = campeonatoAtual.nomeCopa === 'Copa Vinícius Moreira';

  const homenagensAprovadas = useMemo(
    () =>
      homenagens
        .filter((h) => h.status === 'aprovado')
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    [homenagens]
  );

  const homenagensPendentes = useMemo(
    () =>
      homenagens
        .filter((h) => h.status === 'pendente')
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    [homenagens]
  );

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!isYuri) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await comprimirComprovanteBase64(file);
      onUpdateMemorial({
        fotoDataUrl: dataUrl,
        atualizadoEm: new Date().toISOString(),
      });
      setPhotoMsg('Foto do memorial atualizada.');
      setTimeout(() => setPhotoMsg(''), 3000);
    } catch {
      setPhotoMsg('Não foi possível processar a imagem.');
    }
  };

  const handleSaveMemorial = () => {
    if (!isYuri) return;
    onUpdateMemorial({
      titulo: tituloDraft.trim() || memorial.titulo,
      dataNascimento: nascDraft.trim() || memorial.dataNascimento,
      dataNascimentoConfirmar: nascConfirmarDraft,
      dataFalecimento: falecDraft.trim() || memorial.dataFalecimento,
      dataFalecimentoConfirmar: falecConfirmarDraft,
      fraseHomenagem: fraseDraft.trim() || memorial.fraseHomenagem,
      textoCopa: textoCopaDraft.trim() || memorial.textoCopa,
      atualizadoEm: new Date().toISOString(),
    });
    setEditing(false);
  };

  const handleSendHomenagem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMsg = mensagemDraft.trim();
    if (!cleanMsg || sending) return;
    setSending(true);
    try {
      await onAddHomenagem({
        autorNome:
          autorDraft.trim() ||
          loggedAssociado?.apelido ||
          loggedAssociado?.nome ||
          'Associado Baba da Chácara',
        mensagem: cleanMsg.slice(0, 280),
      });
      setMensagemDraft('');
      setEnviadoFeedback(
        isDirecao
          ? 'Homenagem publicada no mural.'
          : 'Homenagem enviada! Ela aparecerá no mural assim que for aprovada pela Direção.'
      );
      setTimeout(() => setEnviadoFeedback(''), 5000);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner Memorial Principal — sóbrio, escuro e dourado discreto */}
      <section className="rounded-3xl bg-gradient-to-b from-[#0E1318] via-[#10161B] to-[#0B0F13] border border-[#C9A227]/35 text-slate-100 p-5 sm:p-7 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="relative w-24 h-24 rounded-2xl bg-[#161E24] border border-[#C9A227]/50 overflow-hidden flex items-center justify-center shrink-0">
              {memorial.fotoDataUrl ? (
                <img
                  src={memorial.fotoDataUrl}
                  alt={memorial.titulo}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Star className="w-9 h-9 text-[#D4AF37]" />
              )}
              {isYuri && (
                <label
                  title="Enviar foto de Vinícius 'Bolt'"
                  className="absolute bottom-1 right-1 w-7 h-7 rounded-lg bg-[#C9A227] text-[#0B0F13] flex items-center justify-center shadow cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                <Star className="w-3.5 h-3.5 fill-[#D4AF37]/30" />
                <span>In Memoriam · Baba da Chácara</span>
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {memorial.titulo}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#E7D494] font-mono tabular-nums">
                <span>
                  ★ {formatDataBR(memorial.dataNascimento)} —{' '}
                  {formatDataBR(memorial.dataFalecimento)}
                </span>
                {(memorial.dataNascimentoConfirmar || memorial.dataFalecimentoConfirmar) && (
                  <span className="px-2 py-0.5 rounded bg-[#C9A227]/15 border border-[#C9A227]/35 text-[10px] font-sans font-semibold text-[#E7D494]">
                    Datas para confirmar
                  </span>
                )}
              </div>
              {photoMsg && <p className="text-[11px] text-[#D4AF37]">{photoMsg}</p>}
            </div>
          </div>

          {isYuri && (
            <button
              type="button"
              onClick={() => {
                setTituloDraft(memorial.titulo);
                setNascDraft(memorial.dataNascimento);
                setNascConfirmarDraft(Boolean(memorial.dataNascimentoConfirmar));
                setFalecDraft(memorial.dataFalecimento);
                setFalecConfirmarDraft(Boolean(memorial.dataFalecimentoConfirmar));
                setFraseDraft(memorial.fraseHomenagem);
                setTextoCopaDraft(memorial.textoCopa);
                setEditing(!editing);
              }}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#182027] border border-[#C9A227]/45 text-[#E7D494] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editing ? 'Fechar edição' : 'Editar Memorial'}</span>
            </button>
          )}
        </div>

        {editing && isYuri ? (
          <div className="p-4 rounded-2xl bg-[#151C22] border border-[#C9A227]/30 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-[11px] text-slate-300 mb-1">
                  Nome e apelido
                </label>
                <input
                  type="text"
                  value={tituloDraft}
                  onChange={(e) => setTituloDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0B0F13] border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Data de nascimento
                </label>
                <input
                  type="date"
                  value={nascDraft}
                  onChange={(e) => setNascDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0B0F13] border border-slate-700 text-white"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={nascConfirmarDraft}
                    onChange={(e) => setNascConfirmarDraft(e.target.checked)}
                  />
                  <span>Marcar nascimento como &quot;Confirmar&quot;</span>
                </label>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Data de falecimento
                </label>
                <input
                  type="date"
                  value={falecDraft}
                  onChange={(e) => setFalecDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0B0F13] border border-slate-700 text-white"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={falecConfirmarDraft}
                    onChange={(e) => setFalecConfirmarDraft(e.target.checked)}
                  />
                  <span>Marcar falecimento como &quot;Confirmar&quot;</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Frase de homenagem
              </label>
              <textarea
                rows={2}
                value={fraseDraft}
                onChange={(e) => setFraseDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F13] border border-slate-700 text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                História da Copa Vinícius Moreira
              </label>
              <textarea
                rows={2}
                value={textoCopaDraft}
                onChange={(e) => setTextoCopaDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F13] border border-slate-700 text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveMemorial}
              className="min-h-[38px] px-4 rounded-xl bg-[#C9A227] text-[#0B0F13] font-extrabold cursor-pointer"
            >
              Salvar Alterações do Memorial
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <blockquote className="p-4 rounded-2xl bg-[#151C22]/90 border border-[#C9A227]/25 text-sm text-slate-200 leading-relaxed italic">
              &ldquo;{memorial.fraseHomenagem}&rdquo;
            </blockquote>

            <div className="p-4 rounded-2xl bg-[#141B21] border border-slate-800 space-y-1.5">
              <h2 className="font-display text-sm font-bold text-[#D4AF37] flex items-center gap-2">
                <Trophy className="w-4 h-4" />
                <span>Copa Vinícius Moreira</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {memorial.textoCopa}
              </p>
            </div>
          </div>
        )}

        {/* Linha do tempo */}
        {memorial.marcos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {memorial.marcos.map((marco) => (
              <div
                key={marco.id}
                className="p-3.5 rounded-2xl bg-[#141B21] border border-[#C9A227]/20 space-y-1"
              >
                <div className="text-[11px] font-mono font-bold text-[#D4AF37] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{marco.data}</span>
                </div>
                <p className="text-xs font-bold text-white">{marco.titulo}</p>
                {marco.descricao && (
                  <p className="text-[11px] text-slate-400">{marco.descricao}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Edições da Copa Vinícius Moreira (vinculadas dinamicamente ao histórico) */}
      <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-[#C9A227]" />
            <span>Edições da Copa Vinícius Moreira</span>
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Atualizado automaticamente pelo cadastro de campeonatos
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {copaAtualEhMemorial && (
            <div className="p-4 rounded-2xl bg-[#10161B] border border-[#C9A227]/45 text-white space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                ★ Edição Atual · Em homenagem a Vinícius &quot;Bolt&quot; Moreira
              </span>
              <p className="font-display text-sm font-bold">
                {campeonatoAtual.rotuloEdicao} — {campeonatoAtual.tema}
              </p>
              <p className="text-xs text-slate-300">
                Início: {formatDataBR(campeonatoAtual.dataInicio)} · {campeonatoAtual.localPadrao}
              </p>
            </div>
          )}

          {edicoesCopaVM.map((ed) => (
            <div
              key={ed.id}
              className="p-4 rounded-2xl bg-[#10161B] border border-[#C9A227]/35 text-white space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#D4AF37]">
                  {ed.rotuloEdicao}
                </span>
                {ed.confirmar && (
                  <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                    Confirmar
                  </span>
                )}
              </div>
              <p className="font-display text-sm font-bold">
                Campeão: {ed.nomeTimeCampeao}
              </p>
              <p className="text-[11px] text-slate-300">
                {ed.dataInicio ? `Início: ${formatDataBR(ed.dataInicio)} · ` : ''}
                {ed.formato || 'Copa Vinícius Moreira'}
              </p>
              {ed.confirmarMotivo && (
                <p className="text-[11px] text-amber-300/90">{ed.confirmarMotivo}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Mural de Homenagens dos Associados */}
      <section className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquareHeart className="w-5 h-5 text-[#C9A227]" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Mural de Homenagens
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deixe uma lembrança ou palavra em homenagem ao nosso irmão Bolt (até 280 caracteres).
            </p>
          </div>
        </div>

        {/* Formulário de envio para qualquer associado conectado */}
        <form
          onSubmit={handleSendHomenagem}
          className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={autorDraft}
              onChange={(e) => setAutorDraft(e.target.value)}
              placeholder="Seu nome ou apelido (opcional)"
              maxLength={80}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
            />
            <div className="sm:col-span-2 relative">
              <input
                type="text"
                required
                maxLength={280}
                value={mensagemDraft}
                onChange={(e) => setMensagemDraft(e.target.value)}
                placeholder="Escreva sua mensagem de homenagem ao Bolt..."
                className="w-full min-h-[40px] pl-3 pr-16 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#0C2422] text-xs text-slate-900 dark:text-white"
              />
              <span className="absolute right-3 top-3 text-[10px] font-mono text-slate-400">
                {mensagemDraft.length}/280
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {enviadoFeedback ? (
              <span className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635]">
                {enviadoFeedback}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isDirecao
                  ? 'Como Direção, sua mensagem entra direto no mural.'
                  : 'As mensagens passam por aprovação rápida da Direção.'}
              </span>
            )}
            <button
              type="submit"
              disabled={sending || !mensagemDraft.trim()}
              className="min-h-[40px] px-4 rounded-xl bg-[#C9A227] hover:bg-[#D4AF37] text-[#0B0F13] text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Enviando...' : 'Enviar Homenagem'}</span>
            </button>
          </div>
        </form>

        {/* Fila de Moderação (Exclusivo Direção) */}
        {isDirecao && homenagensPendentes.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-400/10 border border-amber-400/35 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
              Aguardando moderação ({homenagensPendentes.length})
            </h3>
            <div className="space-y-2">
              {homenagensPendentes.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {h.autorNome}{' '}
                      <span className="font-normal text-slate-400">
                        · {formatDataBR(h.dataIso)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {h.mensagem}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onModerateHomenagem(h.id, 'aprovado')}
                      className="min-h-[34px] px-3 rounded-lg bg-[#A3E635] text-[#071716] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Aprovar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onModerateHomenagem(h.id, 'removido')}
                      className="min-h-[34px] px-2.5 rounded-lg bg-red-500/15 text-red-500 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Homenagens Aprovadas */}
        {homenagensAprovadas.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            Nenhuma homenagem publicada ainda. Seja o primeiro a deixar sua mensagem para o Bolt.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {homenagensAprovadas.map((h) => (
              <div
                key={h.id}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-[#C9A227]" />
                    <span>{h.autorNome}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400 font-mono">
                      {formatDataBR(h.dataIso)}
                    </span>
                    {isDirecao && (
                      <button
                        type="button"
                        onClick={() => onModerateHomenagem(h.id, 'removido')}
                        aria-label="Remover homenagem"
                        className="text-red-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  &ldquo;{h.mensagem}&rdquo;
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
