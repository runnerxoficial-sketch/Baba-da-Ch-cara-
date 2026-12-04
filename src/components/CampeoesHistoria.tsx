import { useState } from 'react';
import { Award, Edit3, Plus, Shield, Sparkles, Trash2, Trophy } from 'lucide-react';
import {
  CampeaoHistorico,
  ConfiguracoesAssociacao,
  NivelAcesso,
  RecopaEdicao,
} from '../types/club';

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
}

export function CampeoesHistoria({
  nivelAcesso,
  configuracoes,
  campeoes,
  recopas,
  onUpdateConfig,
  onUpdateCampeao,
  onDeleteCampeao,
  onAddRecopa,
  onUpdateRecopa,
}: CampeoesHistoriaProps) {
  const [editingHistId, setEditingHistId] = useState<string | null>(null);
  const [editingRecopaId, setEditingRecopaId] = useState<string | null>(null);
  const [editingHistoria, setEditingHistoria] = useState(false);

  const [historiaDraft, setHistoriaDraft] = useState(configuracoes.historiaResumo);
  const [anoCriacaoDraft, setAnoCriacaoDraft] = useState(configuracoes.rotuloCriacao);

  const [temaDraft, setTemaDraft] = useState('');
  const [campeaoDraft, setCampeaoDraft] = useState('');
  const [viceDraft, setViceDraft] = useState('');
  const [artilheiroDraft, setArtilheiroDraft] = useState('');
  const [timesParticipantesDraft, setTimesParticipantesDraft] = useState('');
  const [jogadoresCampeoesDraft, setJogadoresCampeoesDraft] = useState('');

  const [recopaCamp1, setRecopaCamp1] = useState('');
  const [recopaCamp2, setRecopaCamp2] = useState('');
  const [recopaPlacar1, setRecopaPlacar1] = useState('');
  const [recopaPlacar2, setRecopaPlacar2] = useState('');
  const [recopaVencedor, setRecopaVencedor] = useState('');

  const startEditHist = (c: CampeaoHistorico) => {
    setEditingHistId(c.id);
    setTemaDraft(c.temaCampeonato);
    setCampeaoDraft(c.nomeTimeCampeao);
    setViceDraft(c.nomeVice);
    setArtilheiroDraft(c.artilheiro);
    setTimesParticipantesDraft((c.timesParticipantes ?? []).join(', '));
    setJogadoresCampeoesDraft((c.jogadoresCampeoes ?? []).join(', '));
  };

  const saveEditHist = (id: string) => {
    onUpdateCampeao(id, {
      temaCampeonato: temaDraft,
      nomeTimeCampeao: campeaoDraft,
      nomeVice: viceDraft,
      artilheiro: artilheiroDraft,
      timesParticipantes: timesParticipantesDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      jogadoresCampeoes: jogadoresCampeoesDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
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
              {nivelAcesso === 'direcao' && (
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

      {/* RECOPA BABA DA CHÁCARA (FINALÍSSIMA ANUAL — JOGO ÚNICO) */}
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
          {nivelAcesso === 'direcao' && (
            <button
              type="button"
              onClick={() =>
                onAddRecopa({
                  ano: 2024,
                  titulo: 'RECOPA Baba da Chácara 2024',
                  campeao1Semestre: '[Campeão 1º Semestre 2024]',
                  tema1Semestre: '1º Semestre 2024',
                  campeao2Semestre: '[Campeão 2º Semestre 2024]',
                  tema2Semestre: '2º Semestre 2024',
                  placar1Semestre: null,
                  placar2Semestre: null,
                  vencedorRecopa: '[Preencher Campeão]',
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
                {nivelAcesso === 'direcao' && (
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

      {/* Galeria de Edições: 12ª (Libertadores), 11ª (Copa do Mundo FIFA 2026) e 1ª–10ª */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>Galeria de Campeões (1ª à 12ª Edição)</span>
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            2 campeonatos anuais (1º e 2º semestre)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {campeoes.map((c) => {
            const isCopa2026 = c.numeroEdicao === 11;
            return (
              <div
                key={c.id}
                className={`bg-white dark:bg-[#0C2422] border rounded-2xl p-4 space-y-3 ${
                  isCopa2026
                    ? 'border-amber-400/60 ring-1 ring-amber-400/20'
                    : 'border-slate-200 dark:border-emerald-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold">
                        {c.rotuloEdicao}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {c.semestre}º Semestre / {c.ano}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-1">
                      {c.temaCampeonato}
                    </h3>
                  </div>

                  {nivelAcesso === 'direcao' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          editingHistId === c.id ? setEditingHistId(null) : startEditHist(c)
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#112E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {editingHistId === c.id ? 'Fechar' : 'Editar'}
                      </button>
                      {(c.numeroEdicao ?? 0) < 11 && (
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
                    <input
                      type="text"
                      value={temaDraft}
                      onChange={(e) => setTemaDraft(e.target.value)}
                      placeholder="Tema da edição"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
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
                    <input
                      type="text"
                      value={jogadoresCampeoesDraft}
                      onChange={(e) => setJogadoresCampeoesDraft(e.target.value)}
                      placeholder="Jogadores campeões (separados por vírgula)"
                      className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-emerald-900/60 bg-slate-50 dark:bg-[#071716] text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => saveEditHist(c.id)}
                      className="min-h-[36px] px-4 rounded-lg bg-[#A3E635] text-[#071716] font-bold cursor-pointer"
                    >
                      Salvar Edição Histórica
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <Award className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>Campeão: {c.nomeTimeCampeao}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Vice: {c.nomeVice} · Artilheiro: {c.artilheiro}
                    </p>
                    {c.timesParticipantes && c.timesParticipantes.length > 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Shield className="w-3 h-3 shrink-0" />
                        <span>Participantes: {c.timesParticipantes.join(' · ')}</span>
                      </p>
                    )}
                    {c.jogadoresCampeoes && c.jogadoresCampeoes.length > 0 && (
                      <p className="text-[11px] text-[#65A30D] dark:text-[#A3E635]">
                        Elenco Campeão: {c.jogadoresCampeoes.join(', ')}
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
