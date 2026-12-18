// REGRA PERMANENTE: Sempre que novas funcionalidades, ajustes ou correções entrarem no app, adicione uma entrada clara para os associados no topo de ATUALIZACOES_LIST.
import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Compass,
  Gavel,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Vote,
  Wrench,
  Zap,
} from 'lucide-react';
import { CampeonatoSubTab, ClubeSubTab, TabId } from '../types/club';

export interface AtualizacaoDestino {
  tab: TabId;
  campSubTab?: CampeonatoSubTab;
  clubeSubTab?: ClubeSubTab;
  openSimulador?: boolean;
  openBabaRapido?: boolean;
}

interface AtualizacaoItem {
  id: string;
  tipo: 'atualizacao' | 'correcao';
  data: string;
  titulo: string;
  descricao: string;
  rotuloBotao: string;
  destino: AtualizacaoDestino;
  icon: 'trophy' | 'vote' | 'shield' | 'gavel' | 'compass' | 'zap' | 'award' | 'refresh' | 'clipboard';
}

const ATUALIZACOES_LIST: AtualizacaoItem[] = [
  {
    id: 'upd-recopa-identidade-lesao-direcao-2026',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Ambiente próprio da RECOPA, novo escudo oficial, substituições por lesão e convites',
    descricao:
      'A RECOPA ganhou um ambiente dedicado (mantendo o peso de título oficial nos rankings), os jogos da 2ª e 3ª rodadas foram atualizados sem perda de dados, a súmula passa a registrar substituições por lesão, goleiros marcados com (G)/(Goleiro) vão direto para a coluna certa, e a Direção pode cadastrar novos perfis com permissões e link de convite automático.',
    rotuloBotao: 'Abrir Ambiente RECOPA',
    destino: { tab: 'recopa' },
    icon: 'trophy',
  },
  {
    id: 'upd-atletas-linha-e-gol',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Atletas que jogam na Linha e no Gol (quadros separados e soma opcional)',
    descricao:
      'Agora a Direção pode marcar um atleta como "Linha + Gol" no perfil. Os números de cada função ficam separados nos quadros de Linha e Goleiros (sem contar duas vezes) e quem quiser pode ativar o botão "Somar linha + gol" em Capas do Ano ou Artilharia para ver o total combinado.',
    rotuloBotao: 'Abrir Capas do ano',
    destino: { tab: 'clube', clubeSubTab: 'capas' },
    icon: 'award',
  },
  {
    id: 'upd-calendario-escudos-leitura-capas',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Datas do Campeonato corrigidas, escudos mais rápidos e leitura de Capas otimizada',
    descricao:
      'Os jogos agora respeitam exatamente a data real de cada partida (com Auditoria de Calendário na Diretoria), os escudos dos times passam a ser salvos em espaço próprio fora do arquivo principal com proteção de limite em 900 KB, e a leitura de fotos das Capas ganhou recorte, compressão automática e proteção de 60s.',
    rotuloBotao: 'Ver Jogos do Campeonato',
    destino: { tab: 'campeonato', campSubTab: 'tabela' },
    icon: 'refresh',
  },
  {
    id: 'upd-simulador-pendentes-probabilidades',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Simulador corrigido (sem jogos já disputados) e probabilidades por confronto',
    descricao:
      'O Simulador agora filtra corretamente os confrontos já realizados no último sábado (incluindo River x Cruzeiro e Boca Juniors x Cruzeiro) e jogos com placar, eventos ou súmula iniciada, sem alertas falsos nem pontos extras. A tabela ganhou GP, GC, %, Máx., Proj. e % Chance, e cada jogo pendente mostra força dos times e chances de vitória/empate com explicação em "Como os números foram feitos".',
    rotuloBotao: 'Abrir Simulador',
    destino: { tab: 'campeonato', campSubTab: 'classificacao', openSimulador: true },
    icon: 'compass',
  },
  {
    id: 'upd-imagem-capas-goleiros-separados',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Leitura por imagem (Ctrl+V) em Capas/Artilharia e Quadro Separado de Goleiros',
    descricao:
      'Agora a Direção pode enviar ou colar (Ctrl+V) uma imagem da Capa do Ano ou dos Artilheiros do Ano em Clube > Capas do ano, revisar os números, conferir nomes pela Auditoria de Títulos e atribuir novos apelidos aos perfis já cadastrados sem duplicar atletas. Os Goleiros também ganharam quadro e pontuação independentes em Capas do Ano e Rankings, e os menus superiores não exigem mais rolagem lateral.',
    rotuloBotao: 'Abrir Capas do ano',
    destino: { tab: 'clube', clubeSubTab: 'capas' },
    icon: 'zap',
  },
  {
    id: 'upd-apelidos-recopa-perfil',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Vários apelidos por atleta e Recopa direto no perfil',
    descricao:
      'Agora é possível cadastrar vários apelidos e variações de nome (em tags) no perfil do atleta para unificar automaticamente todos os títulos de Campeonatos, Copas e Recopas sem duplicar edições. A Diretoria também pode atribuir uma Recopa ou título direto pelo perfil do jogador.',
    rotuloBotao: 'Ver Associados',
    destino: { tab: 'clube', clubeSubTab: 'associados' },
    icon: 'trophy',
  },
  {
    id: 'upd-na-comissao-clicavel',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Botão "Na comissão" clicável com janela de decisão',
    descricao:
      'O status amarelo "Na comissão" agora abre uma janela própria ao clicar (na Disciplina Anual, no Perfil do Jogador, na aba Disciplina do Campeonato e em cartões vermelhos da Súmula). Associados conferem se há decisão registrada e a Diretoria decide na hora.',
    rotuloBotao: 'Ir para Disciplina Anual',
    destino: { tab: 'clube', clubeSubTab: 'disciplina' },
    icon: 'gavel',
  },
  {
    id: 'upd-salvamento-rapido-secoes-escudos',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Salvamento mais rápido de escudos e dados na nuvem',
    descricao:
      'A gravação passou a enviar apenas a seção alterada e mostrar o tempo e tamanho da publicação no topo e no Diagnóstico do Firebase. Ao trocar um escudo, a imagem aparece na hora e salva em segundo plano com botão de tentar novamente caso falhe.',
    rotuloBotao: 'Ver Campeonato',
    destino: { tab: 'campeonato', campSubTab: 'classificacao' },
    icon: 'zap',
  },
  {
    id: 'upd-recopa-titulos-e-auditoria',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Recopa conta títulos dos atletas e Auditoria de Títulos',
    descricao:
      'As Recopas com vencedor definido agora somam títulos automaticamente no perfil dos atletas (com selo próprio RECOPA) e nos rankings. A Direção também ganhou a Auditoria de Títulos em Clube > Campeões para vincular nomes antigos e preencher elencos campeões.',
    rotuloBotao: 'Ir para Campeões',
    destino: { tab: 'clube', clubeSubTab: 'campeoes' },
    icon: 'trophy',
  },
  {
    id: 'upd-comunicado-oficial-comissao-disciplinar',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Comunicado Oficial da Comissão Disciplinar',
    descricao:
      'Na aba Disciplina Anual, a Comissão agora decide separadamente o resultado disciplinar, a suspensão e a multa financeira (inclusive dispensa sem gerar cobrança), com histórico de decisões e geração automática de comunicado oficial com consulta ao regulamento para copiar e enviar no WhatsApp.',
    rotuloBotao: 'Ir para Disciplina Anual',
    destino: { tab: 'clube', clubeSubTab: 'disciplina' },
    icon: 'gavel',
  },
  {
    id: 'upd-associado-ve-propria-nota-e-visitantes',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Associado vê a própria nota e a dos visitantes',
    descricao:
      'Associados identificados agora conferem a própria média no Baba (0 a 10) e no Campeonato (0 a 5) na aba Início e no perfil, além das médias dos visitantes no quadro de atletas. As notas individuais e dos demais associados seguem protegidas.',
    rotuloBotao: 'Ir para o Início',
    destino: { tab: 'inicio' },
    icon: 'award',
  },
  {
    id: 'fix-clube-volta-associado',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Clube de volta para o Associado',
    descricao:
      'Corrigimos a validação da sessão para que todo associado ativo veja normalmente as abas Início, Clube e Financeiro. Sessões antigas sem nome vinculado agora pedem a seleção do seu nome na entrada.',
    rotuloBotao: 'Ir para o Clube',
    destino: { tab: 'clube', clubeSubTab: 'associados' },
    icon: 'refresh',
  },
  {
    id: 'upd-notas-capitaes-campeonato',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Notas dos capitães no campeonato',
    descricao:
      'Na votação por dia, os capitães agora contam com uma etapa opcional para dar notas de 0 a 5 aos jogadores de linha da rodada. As médias gerais e por rodada ficam disponíveis em área exclusiva da Direção no Campeonato.',
    rotuloBotao: 'Ir para Notas dos Capitães',
    destino: { tab: 'campeonato', campSubTab: 'notasCapitaes' },
    icon: 'award',
  },
  {
    id: 'upd-notas-jogadores-baba-direcao',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Notas dos jogadores no Baba (Direção)',
    descricao:
      'Nova tela exclusiva para a Diretoria dentro de Clube no Baba da Chácara, com notas de 0 a 10 por ano, cálculo de média por votos recebidos, filtro por posição e ranking geral.',
    rotuloBotao: 'Abrir Notas dos Jogadores',
    destino: { tab: 'clube', clubeSubTab: 'notasBaba' },
    icon: 'shield',
  },
  {
    id: 'fix-entrada-diretoria-mais-rapida',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Entrada da Diretoria mais rápida',
    descricao:
      'O login da Diretoria / Súmula no servidor agora valida com mais agilidade, evita travamentos por espera de rede e informa claramente caso o servidor demore a responder.',
    rotuloBotao: 'Ir para Tabela & Súmulas',
    destino: { tab: 'campeonato', campSubTab: 'tabela' },
    icon: 'shield',
  },
  {
    id: 'fix-convidados-nao-entram-associados',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Convidados não entram mais como associados',
    descricao:
      'Participantes convidados do campeonato passam a constar como Visitantes, sendo exibidos somente na lista de elencos, estatísticas e rankings, sem aparecer na seleção de login de Associado.',
    rotuloBotao: 'Ver Elencos',
    destino: { tab: 'campeonato', campSubTab: 'elencos' },
    icon: 'shield',
  },
  {
    id: 'upd-desempate-yuri-sem-votos-share',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Desempate do Melhor do Dia e compartilhamento sem votos',
    descricao:
      'Em empate na votação de Melhor do Dia, o voto do Presidente Yuri passa a ser o primeiro critério de desempate. Os cards e textos compartilhados da Seleção e MVP agora são divulgados sem expor contagem de votos.',
    rotuloBotao: 'Ver Votação por Dia',
    destino: { tab: 'campeonato', campSubTab: 'votacao' },
    icon: 'vote',
  },
  {
    id: 'upd-maiores-campeoes-historico',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Maiores Campeões',
    descricao:
      'Novo ranking histórico na galeria de campeões com abas Por jogador e Por time, pódio, desdobramento por campeonatos, Copas e Recopas, e compartilhamento em card PNG ou WhatsApp.',
    rotuloBotao: 'Ver Maiores Campeões',
    destino: { tab: 'campeonato', campSubTab: 'historico' },
    icon: 'trophy',
  },
  {
    id: 'upd-virgens-de-titulos',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Virgens de Títulos',
    descricao:
      'Nova seção recolhível na galeria de campeões listando os associados oficiais ativos que ainda buscam a primeira taça, com opção de compartilhar o card ou resumo.',
    rotuloBotao: 'Ver Virgens de Títulos',
    destino: { tab: 'campeonato', campSubTab: 'historico' },
    icon: 'award',
  },
  {
    id: 'upd-campeoes-edicoes-1-a-5',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Campeões das edições 1 a 5',
    descricao:
      'A galeria histórica foi atualizada com os elencos e campeões levantados pela Diretoria das 1ª à 5ª edição do Baba da Chácara, com sinalização dos itens pendentes de confirmação.',
    rotuloBotao: 'Ver Galeria Histórica',
    destino: { tab: 'campeonato', campSubTab: 'historico' },
    icon: 'trophy',
  },
  {
    id: 'upd-escudos-equipas-firestore',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Escudos oficiais das equipas em todo o app com gestão pela Diretoria',
    descricao:
      'Todas as telas (Tabela, Jogos, Súmula, Simulador, Seleção da Rodada, Calendário, Votação, Telão e Histórico) agora exibem o escudo de cada equipe com fallback automático em SVG de alta nitidez. A Diretoria pode enviar imagens ou colar URLs e publicar no Firestore pelo botão Escudos.',
    rotuloBotao: 'Ver Tabela & Escudos',
    destino: { tab: 'campeonato', campSubTab: 'tabela' },
    icon: 'shield',
  },
  {
    id: 'fix-votacao-selecao-campeonato-isolada',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Seleção do Campeonato fechada por padrão e isolada do Melhor da Rodada do dia',
    descricao:
      'A votação da Seleção do Campeonato agora permanece fechada até ser aberta pelo Presidente, separada visualmente da votação diária (que inicia no dia mais recente). Os prêmios de Melhor da Rodada não somam votos da Seleção do Campeonato, e a Diretoria pode mover votos de capitães lançados por engano para a rodada correta.',
    rotuloBotao: 'Abrir Votação por Dia',
    destino: { tab: 'campeonato', campSubTab: 'votacao' },
    icon: 'vote',
  },
  {
    id: 'upd-compartilhar-png-whatsapp',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Compartilhar cards PNG (1080×1350) e resumos para WhatsApp',
    descricao:
      'Agora é possível gerar imagens prontas para Instagram/Stories e textos formatados para WhatsApp direto nas telas de Time da Rodada, MVP, Top 5 Artilheiros, Tabela da Rodada e Boletim Disciplinar.',
    rotuloBotao: 'Ver Rankings & Cards',
    destino: { tab: 'campeonato', campSubTab: 'rankings' },
    icon: 'award',
  },
  {
    id: 'upd-rodada3-final-dinamica',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: '3ª Rodada (19/12) conferida e Grande Final preenchida automaticamente',
    descricao:
      'Todos os jogos do 3º Sábado (19/12/2026) foram organizados em sequência com horários atualizados, mantendo as súmulas anteriores intactas. A Grande Final passa a exibir 1º x 2º colocados automaticamente após o encerramento dos 20 jogos da 1ª fase.',
    rotuloBotao: 'Ver Tabela & Jogos',
    destino: { tab: 'campeonato', campSubTab: 'tabela' },
    icon: 'trophy',
  },
  {
    id: 'upd-perfis-visitante-associado',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Novos perfis de acesso: Visitante (somente leitura) e Associado identificado',
    descricao:
      'Visitantes entram direto para acompanhar Campeonato, Calendário e Atualizações em modo leitura sem expor dados pessoais ou financeiros. Associados oficiais entram identificando o próprio nome no elenco para votar com segurança.',
    rotuloBotao: 'Ver Classificação',
    destino: { tab: 'campeonato', campSubTab: 'classificacao' },
    icon: 'shield',
  },
  {
    id: 'upd-dois-ambientes-regras',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Separação em 2 Ambientes: Baba da Chácara e Campeonatos',
    descricao:
      'O Baba da Chácara (Babas de sábado, Capas, Calendário, Financeiro e Disciplina Anual) agora funciona de forma independente de Campeonatos (12º Campeonato e Copa Vinícius Moreira), cada um com seu próprio regulamento.',
    rotuloBotao: 'Explorar Campeonatos',
    destino: { tab: 'campeonato', campSubTab: 'classificacao' },
    icon: 'trophy',
  },
  {
    id: 'fix-votacao-por-dia-caso-alex',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Votação agrupada por Dia do Jogo & separação disciplinar do Alex',
    descricao:
      'A votação da Seleção agora exibe o dia real em que os jogos ocorreram (ex.: Primeira rodada de escolha — Dia 05/12/2026), e cartões vermelhos de campeonato (como o do Alex) valem exclusivamente nas regras de Campeonatos.',
    rotuloBotao: 'Abrir Votação por Dia',
    destino: { tab: 'campeonato', campSubTab: 'votacao' },
    icon: 'vote',
  },
  {
    id: 'upd-eleicao-capitaes-associados',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Votação de Capitães restrita a Associados Oficiais',
    descricao:
      'Nova área dentro de Campeonatos para eleger os capitães dos próximos campeonatos / Copa Vinícius Moreira, com participação liberada somente para Associados Oficiais ativos.',
    rotuloBotao: 'Votar para Capitães',
    destino: { tab: 'campeonato', campSubTab: 'capitaes' },
    icon: 'award',
  },
  {
    id: 'upd-inscricao-2027',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Inscrição Próximos Campeonatos (Junho ou Julho de 2027)',
    descricao:
      'Pré-inscrição aberta para os campeonatos previstos para junho ou julho de 2027, isolada para não interferir no 12º Campeonato em andamento.',
    rotuloBotao: 'Fazer Inscrição 2027',
    destino: { tab: 'campeonato', campSubTab: 'inscricao2027' },
    icon: 'clipboard',
  },
  {
    id: 'upd-acesso-diretoria-sem-google',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Visualização pública livre e Diretoria sem login Google',
    descricao:
      'Qualquer visitante acompanha a Tabela Oficial, Súmulas, Simulador e Regras direto ao abrir o app. Quem opera o sistema entra apenas pelo Acesso Diretoria com PIN/senha.',
    rotuloBotao: 'Ir para Tabela Oficial',
    destino: { tab: 'campeonato', campSubTab: 'classificacao' },
    icon: 'shield',
  },
  {
    id: 'upd-edicao-tabela-oficial',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Edição direta da Tabela Oficial pela Diretoria',
    descricao:
      'No Modo Diretoria agora é possível ajustar PTS, J, V, E, D, GP e GC diretamente na Tabela Oficial e salvar no Firestore para todos os aparelhos — ou recalcular pelas súmulas com um clique.',
    rotuloBotao: 'Abrir Tabela Oficial',
    destino: { tab: 'campeonato', campSubTab: 'classificacao' },
    icon: 'trophy',
  },
  {
    id: 'upd-convite-whatsapp-convidado',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Convite rápido de votação para Convidados via WhatsApp',
    descricao:
      'O presidente Yuri pode gerar um link personalizado com o nome do convidado e enviar no WhatsApp. Ao abrir, o convidado vota diretamente na rodada sem cadastro, com 1 voto por convite.',
    rotuloBotao: 'Ir para Votação da Rodada',
    destino: { tab: 'campeonato', campSubTab: 'votacao' },
    icon: 'vote',
  },
  {
    id: 'fix-sync-tabela-tempo-real',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Sincronização em tempo real da Classificação para todos os celulares',
    descricao:
      'Corrigido o problema em que alterações salvas pela Diretoria ficavam apenas no aparelho local. Agora súmulas e tabela oficial atualizam em tempo real para jogadores, capitães e visitantes.',
    rotuloBotao: 'Ver Jogos & Súmulas',
    destino: { tab: 'campeonato', campSubTab: 'tabela' },
    icon: 'refresh',
  },
  {
    id: 'fix-votacao-unificada-capitaes',
    tipo: 'correcao',
    data: 'Dez/2026',
    titulo: 'Votação unificada no Firestore (Capitães, Tauan, Denilson e Yuri)',
    descricao:
      'Todos os votos da rodada agora gravam no mesmo caminho do Firestore com atualização instantânea no painel do presidente e filtro automático por posição (GOL, ZAG, MEI, ATA).',
    rotuloBotao: 'Abrir Votação',
    destino: { tab: 'campeonato', campSubTab: 'votacao' },
    icon: 'vote',
  },
  {
    id: 'upd-baba-rapido-pdf',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Baba Rápido (4 Times): importar por texto ou PDF e pontuar Capas',
    descricao:
      'Importe rapidamente os 4 times sorteados colando o texto do WhatsApp ou lendo PDF, marque o time campeão do dia e registre os gols para atualizar Capas e Artilharia do ano.',
    rotuloBotao: 'Ver Capas & Artilharia',
    destino: { tab: 'clube', clubeSubTab: 'capas' },
    icon: 'zap',
  },
  {
    id: 'upd-disciplina-anual-multas',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Comissão Disciplinar Anual integrada ao Financeiro',
    descricao:
      'Registro anual de cartões vermelhos e ocorrências disciplinares vinculado aos sábados de Baba, controle de suspensões para o próximo Baba e cobrança automática de multa no caixa quando aplicada.',
    rotuloBotao: 'Ir para Disciplina Anual',
    destino: { tab: 'clube', clubeSubTab: 'disciplina' },
    icon: 'gavel',
  },
  {
    id: 'upd-simulador-criterios',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Simulador de Classificação & Regras Explícitas do Baba',
    descricao:
      'Simule placares das rodadas restantes com os critérios oficiais do regulamento (Pontos, Vitórias, Saldo de Gols e Confronto Direto) e consulte todas as regras oficiais do campeonato.',
    rotuloBotao: 'Abrir Simulador',
    destino: { tab: 'campeonato', campSubTab: 'classificacao', openSimulador: true },
    icon: 'compass',
  },
  {
    id: 'upd-regras-oficiais',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Painel de Regras, Artilharia e Cartões',
    descricao:
      'Consulte os critérios de desempate, regras de suspensão automática por cartões, formato de 20 jogos em 3 sábados e Grande Final em local único e claro.',
    rotuloBotao: 'Ler Regras do Campeonato',
    destino: { tab: 'campeonato', campSubTab: 'disciplina' },
    icon: 'clipboard',
  },
  {
    id: 'upd-calendario-capas',
    tipo: 'atualizacao',
    data: 'Dez/2026',
    titulo: 'Calendário de Sábados & Ranking Anual de Capas',
    descricao:
      'Acompanhe todos os sábados de Baba e Quadrangulares no calendário oficial, além do ranking acumulado de Capas e Artilharia da temporada.',
    rotuloBotao: 'Ir para Calendário',
    destino: { tab: 'calendario' },
    icon: 'award',
  },
];

interface AtualizacoesTabProps {
  onNavigateDestino: (destino: AtualizacaoDestino) => void;
}

export function AtualizacoesTab({ onNavigateDestino }: AtualizacoesTabProps) {
  const [filtro, setFiltro] = useState<'todos' | 'atualizacao' | 'correcao'>('todos');

  const itensFiltrados = useMemo(() => {
    if (filtro === 'todos') return ATUALIZACOES_LIST;
    return ATUALIZACOES_LIST.filter((item) => item.tipo === filtro);
  }, [filtro]);

  const totalAtualizacoes = ATUALIZACOES_LIST.filter((i) => i.tipo === 'atualizacao').length;
  const totalCorrecoes = ATUALIZACOES_LIST.filter((i) => i.tipo === 'correcao').length;

  const renderIcon = (icon: AtualizacaoItem['icon']) => {
    switch (icon) {
      case 'trophy':
        return <Trophy className="w-4 h-4" />;
      case 'vote':
        return <Vote className="w-4 h-4" />;
      case 'shield':
        return <Shield className="w-4 h-4" />;
      case 'gavel':
        return <Gavel className="w-4 h-4" />;
      case 'compass':
        return <Compass className="w-4 h-4" />;
      case 'zap':
        return <Zap className="w-4 h-4" />;
      case 'award':
        return <Award className="w-4 h-4" />;
      case 'refresh':
        return <RefreshCw className="w-4 h-4" />;
      default:
        return <ClipboardList className="w-4 h-4" />;
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#65A30D] dark:text-[#A3E635]">
              <Sparkles className="w-4 h-4" />
              <span>Novidades do Aplicativo</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Atualizações e Correções
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
              Acompanhe tudo que foi melhorado e corrigido no Baba da Chácara e acesse cada funcionalidade com um clique.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3 py-2 rounded-2xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-center">
              <div className="font-display text-lg font-extrabold text-[#65A30D] dark:text-[#A3E635] tabular-nums">
                {totalAtualizacoes}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Novidades
              </div>
            </div>
            <div className="px-3 py-2 rounded-2xl bg-slate-50 dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-center">
              <div className="font-display text-lg font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                {totalCorrecoes}
              </div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Correções
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-emerald-900/50 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltro('todos')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              filtro === 'todos'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#112E2B]'
            }`}
          >
            Todas ({ATUALIZACOES_LIST.length})
          </button>
          <button
            type="button"
            onClick={() => setFiltro('atualizacao')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              filtro === 'atualizacao'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#112E2B]'
            }`}
          >
            Atualizações ({totalAtualizacoes})
          </button>
          <button
            type="button"
            onClick={() => setFiltro('correcao')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              filtro === 'correcao'
                ? 'bg-[#A3E635] text-[#071716]'
                : 'bg-slate-100 dark:bg-[#071716] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#112E2B]'
            }`}
          >
            Correções ({totalCorrecoes})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {itensFiltrados.map((item) => {
          const isFix = item.tipo === 'correcao';
          return (
            <article
              key={item.id}
              className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[#A3E635]/60 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider ${
                      isFix
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                        : 'bg-[#A3E635]/20 text-[#3F6212] dark:text-[#A3E635] border border-[#A3E635]/40'
                    }`}
                  >
                    {isFix ? (
                      <Wrench className="w-3 h-3" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>{isFix ? 'Correção' : 'Atualização'}</span>
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                    {item.data}
                  </span>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-[#65A30D] dark:text-[#A3E635] flex items-center justify-center shrink-0 mt-0.5">
                    {renderIcon(item.icon)}
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {item.titulo}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.descricao}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-emerald-900/40 flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigateDestino(item.destino)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#A3E635]/15 hover:bg-[#A3E635] text-[#3F6212] dark:text-[#A3E635] hover:text-[#071716] border border-[#A3E635]/40 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <span>{item.rotuloBotao}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
