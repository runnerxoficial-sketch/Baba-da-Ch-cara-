import { useState } from 'react';
import { Check, Copy, Database, Download, X } from 'lucide-react';
import { SQL_SCHEMA_TEXT } from '../data/sqlSchema';

interface SqlSchemaModalProps {
  open: boolean;
  onClose: () => void;
}

const TABLES_OVERVIEW = [
  {
    name: 'associados',
    purpose: '28 Associados Oficiais (eh_associado_oficial) + 22 Convidados do Campeonato.',
  },
  {
    name: 'sumulas_jogo & jogo_eventos',
    purpose: 'Cronômetro persistente, escalação, gols, assistências, cartões, substituições e pênaltis.',
  },
  {
    name: 'disciplina_config',
    purpose: 'Regra configurável de 3 amarelos = suspensão, vermelho e reset pós-grupos.',
  },
  {
    name: 'presencas_rodada & votos_craque',
    purpose: 'Confirmação pré-rodada (Vou/Talvez/Não vou) e votação de Craque do Jogo.',
  },
  {
    name: 'competencias & participacoes',
    purpose: 'Mensalidade variável por sábados/campo e aviso de desistência temporária.',
  },
  {
    name: 'campeoes_historicos & recopas',
    purpose: '1ª a 12ª edições, Copa Vinícius Moreira, elencos campeões e RECOPA anual.',
  },
  {
    name: 'financeiro_config & movimentos',
    purpose: 'Regime de caixa à vista: saldo inicial, entradas, saídas, estornos e recibos (sem dívidas futuras).',
  },
  {
    name: 'memorial & memorial_homenagens',
    purpose: 'Memorial Vinícius "Bolt" Moreira e mural de homenagens moderado pela Direção.',
  },
  {
    name: 'eleitores_votacao, votos_selecao & anulações',
    purpose: 'Tokens privados por eleitor, votos definitivos separados por tipo e trilha de anulação da Direção.',
  },
];

export function SqlSchemaModal({ open, onClose }: SqlSchemaModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SQL_SCHEMA_TEXT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([SQL_SCHEMA_TEXT], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'baba_da_chacara_schema.sql';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sql-modal-title"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#A3E635]/20 text-[#65A30D] dark:text-[#A3E635] flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="sql-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
              >
                Esquema Relacional PostgreSQL / Supabase
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                DDL completo com súmulas, eventos, disciplina, presença, Recopa e 28 associados oficiais
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#112E2B] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#A3E635]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiado' : 'Copiar SQL'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-[#071716] bg-[#A3E635] hover:bg-[#84CC16] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Baixar .sql</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela do esquema SQL"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {TABLES_OVERVIEW.map((tbl) => (
              <div
                key={tbl.name}
                className="p-3 bg-slate-50 dark:bg-[#071716]/70 border border-slate-200 dark:border-emerald-900/50 rounded-xl"
              >
                <p className="font-mono text-xs font-bold text-[#65A30D] dark:text-[#A3E635]">
                  {tbl.name}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tbl.purpose}
                </p>
              </div>
            ))}
          </div>

          <div className="border border-slate-200 dark:border-emerald-900/60 rounded-xl overflow-hidden bg-slate-950">
            <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <span className="font-mono text-xs text-slate-300">database/schema.sql</span>
              <span className="font-mono text-xs text-slate-400">PostgreSQL 15+ / Supabase</span>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed max-h-[380px]">
              <code>{SQL_SCHEMA_TEXT}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
