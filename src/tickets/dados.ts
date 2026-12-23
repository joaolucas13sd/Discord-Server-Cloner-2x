import { randomBytes } from 'node:crypto';
import { lerModulo, salvarModulo, servidoresComModulo, verModulo } from '../armazenamento';

/**
 * Os tickets de cada servidor: os painéis (cada um com as suas opções), a configuração do
 * atendimento e os tickets abertos agora. O que foi conversado fica no canal do ticket (e no
 * transcript), não aqui.
 */

export const MODULO_TICKETS = 'tickets';

/** Painéis de ticket por servidor. */
export const MAX_PAINEIS = 10;
/** Opções por painel (cabem num menu). */
export const MAX_OPCOES = 25;
/** Até 5 opções o painel pode mostrar botões; mais que isso, só menu. */
export const MAX_BOTOES = 5;
/** Perguntas do formulário de cada opção (o limite do Discord). */
export const MAX_PERGUNTAS = 5;
/** Tickets abertos ao mesmo tempo no servidor (proteção contra abuso). */
export const MAX_ABERTOS = 300;
/** Tickets fechados lembrados para a avaliação e o histórico (os mais antigos saem). */
export const GUARDAR_FECHADOS = 300;
/** Uma categoria do Discord comporta até 50 canais. */
export const LIMITE_DA_CATEGORIA = 50;

export interface PerguntaDoFormulario {
	id: string;
	titulo: string;
	dica: string;
	longo: boolean;
	obrigatorio: boolean;
}

export interface OpcaoDeTicket {
	id: string;
	nome: string;
	descricao: string;
	emoji: string | null;
	/** Categoria do Discord onde os canais dos tickets são criados (null = sem categoria). */
	categoriaId: string | null;
	/** Quem atende (vazio = o Cargo de Suporte das Configurações). */
	cargos: string[];
	perguntas: PerguntaDoFormulario[];
	/** A IA atende primeiro (se a chave da IA estiver configurada). */
	ia: boolean;
	/** O texto do começo do ticket. */
	boasVindas: string;
	/** A imagem do começo do ticket (sem valor = a mesma do painel; null = nenhuma). */
	imagem?: ImagemDoPainel;
	/** Marcar os cargos que atendem quando o ticket abre (com a IA ligada, só quando ela chamar). */
	marcarEquipe: boolean;
	/** O cliente escolhe o pedido de Gamepass do site antes de abrir (src/pedidos/ticket.ts). */
	gamepass?: boolean;
	/** O cliente informa o e-mail da compra e escolhe o pedido no ticket (src/identificacao). */
	compras?: boolean;
}

export type ImagemDoPainel = { url: string } | { arquivo: string; nome: string } | null;

export interface PainelDeTicket {
	id: string;
	/** Nome interno, para achar no painel. */
	nome: string;
	canalId: string | null;
	mensagemId: string | null;
	titulo: string;
	descricao: string;
	imagem: ImagemDoPainel;
	/** null = a cor do Tema da loja. */
	cor: number | null;
	estilo: 'botoes' | 'menu';
	/** O texto do menu fechado. */
	textoDoMenu: string;
	opcoes: OpcaoDeTicket[];
}

export interface HorarioDeAtendimento {
	ligado: boolean;
	/** Minutos desde a meia-noite (horário de Brasília). */
	inicio: number;
	fim: number;
	/** 0 = domingo … 6 = sábado. */
	dias: number[];
}

export interface Desempenho {
	atendidos: number;
	notas: number;
	somaNotas: number;
}

export interface ConfigTickets {
	/** Canal da equipe com o registro de cada ticket fechado e o transcript. */
	logsId: string | null;
	/** Canal onde aparecem as avaliações dos clientes. */
	avaliacoesId: string | null;
	/** Tickets abertos ao mesmo tempo por pessoa. */
	limitePorPessoa: number;
	/** Minutos entre um ticket e outro da mesma pessoa (0 = sem espera). */
	espera: number;
	transcriptNaDm: boolean;
	/** Pedir a avaliação (1 a 5) na DM quando o ticket fecha. */
	avaliar: boolean;
	/** Quem da equipe responder primeiro assume o ticket. */
	assumirAoResponder: boolean;
	/** Horas sem resposta do cliente para fechar sozinho (0 = nunca). */
	fecharInativo: number;
	/** Horas com o cliente esperando a equipe para lembrar a equipe no ticket (0 = nunca). */
	lembrarEquipe: number;
	horario: HorarioDeAtendimento;
	/** Quem não pode abrir tickets. */
	bloqueados: string[];
	/** O número do último ticket aberto. */
	contador: number;
	estatisticas: { abertos: number; fechados: number; notas: number; somaNotas: number };
	equipe: Record<string, Desempenho>;
}

export interface MotivoDaIaParar {
	tipo: 'equipe' | 'pediu-humano' | 'nao-sabe' | 'precisa-equipe' | 'limite' | 'desligada' | 'erro';
	em: number;
}

export interface Ticket {
	canalId: string;
	numero: number;
	painelId: string;
	opcaoId: string;
	donoId: string;
	abertoEm: number;
	/** As respostas do formulário de abertura. */
	respostas: { pergunta: string; resposta: string }[];
	/** A mensagem do começo do ticket (com os botões). */
	mensagemId: string | null;
	/** Ela é um embed (as antigas são do outro formato, e o Discord não deixa trocar). */
	embed?: boolean;
	assumidoPor: string | null;
	/** Pessoas adicionadas pela equipe. */
	adicionados: string[];
	/** A IA está atendendo? (para de vez quando a equipe entra, o cliente pede uma pessoa ou ela não sabe) */
	/** ligadaEm: quando a equipe ligou a IA de novo (ela só responde o que o cliente escrever depois). */
	ia: { ligada: boolean; respostas: number; parou: MotivoDaIaParar | null; ligadaEm?: number };
	ultimaDoCliente: number;
	ultimaDaEquipe: number;
	/** Já avisou que vai fechar por falta de resposta. */
	avisadoInativo: boolean;
	/** A call do ticket (canal de voz criado pela equipe). */
	callId: string | null;
	/** Quando o cliente chamou a equipe pela última vez (para não marcar toda hora). */
	chamouEm: number;
	/** Quando a equipe avisou o cliente na DM pela última vez. */
	notificouEm: number;
	/** Quando o bot lembrou a equipe de responder (0 = ainda não). */
	lembrouEm: number;
}

export interface TicketFechado {
	numero: number;
	donoId: string;
	opcao: string;
	assumidoPor: string | null;
	abertoEm: number;
	fechadoEm: number;
	fechadoPor: string;
	motivo: string;
	nota: number | null;
	comentario: string | null;
	/** A avaliação postada no canal de avaliações (para pôr o comentário depois). */
	avaliacao: { canalId: string; mensagemId: string } | null;
}

export interface DadosTickets {
	config: ConfigTickets;
	paineis: PainelDeTicket[];
	abertos: Record<string, Ticket>;
	fechados: TicketFechado[];
	/** Canais de tickets fechados que ainda vou apagar. Fica salvo: um reinício ou uma falha não deixa o canal para trás. */
	apagar: CanalParaApagar[];
}

export interface CanalParaApagar {
	numero: number;
	/** O canal do ticket e a call dele (cada um sai da lista quando some de verdade). */
	canais: string[];
	em: number;
}

export const novoIdCurto = () => randomBytes(3).toString('hex');

/** O texto que vinha pronto antes de o ticket reconhecer a compra: quem não mudou passa a ver o novo. */
const BOAS_VINDAS_ANTIGAS = 'Conte com detalhes o que aconteceu. Se for sobre um pedido, mande o número do pedido ou o e-mail da compra.';
const BOAS_VINDAS =
	'Obrigado por abrir um atendimento. Conte com detalhes o que você precisa e aguarde: alguém da equipe responde por aqui.\n\nO atendimento é privado: só você e a nossa equipe veem este canal. A equipe não fica online 24 horas por dia, mas responde assim que estiver disponível.';
export const textoDoTicket = (o: Pick<OpcaoDeTicket, 'boasVindas'>) => (o.boasVindas === BOAS_VINDAS_ANTIGAS ? BOAS_VINDAS : o.boasVindas);

export const opcaoPadrao = (nome = 'Suporte'): OpcaoDeTicket => ({
	id: novoIdCurto(),
	nome,
	descricao: 'Dúvidas, problemas com pedidos e ajuda em geral.',
	emoji: null,
	categoriaId: null,
	cargos: [],
	perguntas: [],
	ia: true,
	boasVindas: BOAS_VINDAS,
	marcarEquipe: true,
});

export const painelPadrao = (id: string, nome = 'Atendimento'): PainelDeTicket => ({
	id,
	nome,
	canalId: null,
	mensagemId: null,
	titulo: 'Central de Atendimento',
	descricao:
		'Precisa de ajuda? Escolha abaixo o assunto e um canal privado vai abrir só para você e a nossa equipe.\n\n-# Abra um ticket só quando precisar. Tickets sem resposta fecham sozinhos.',
	imagem: null,
	cor: null,
	estilo: 'botoes',
	textoDoMenu: 'Escolha o assunto do atendimento',
	opcoes: [opcaoPadrao()],
});

export const padraoTickets = (): DadosTickets => ({
	config: {
		logsId: null,
		avaliacoesId: null,
		limitePorPessoa: 1,
		espera: 2,
		transcriptNaDm: true,
		avaliar: true,
		assumirAoResponder: true,
		fecharInativo: 24,
		lembrarEquipe: 2,
		horario: { ligado: false, inicio: 9 * 60, fim: 18 * 60, dias: [1, 2, 3, 4, 5] },
		bloqueados: [],
		contador: 0,
		estatisticas: { abertos: 0, fechados: 0, notas: 0, somaNotas: 0 },
		equipe: {},
	},
	paineis: [],
	abertos: {},
	fechados: [],
	apagar: [],
});

/** Uma cópia dos tickets do servidor. Para mudar, use salvarTickets. */
export const lerTickets = (guildId: string) => lerModulo(guildId, MODULO_TICKETS, padraoTickets);
/** Sem copiar (para olhar rápido). Não mude o objeto. */
export const verTickets = (guildId: string) => verModulo<DadosTickets>(guildId, MODULO_TICKETS);
export const servidoresComTickets = () => servidoresComModulo(MODULO_TICKETS);

/** Lê, muda e salva de uma vez. Depois de um `await`, use isto: outro ticket pode ter mudado enquanto isso. */
export function mudarTickets(guildId: string, mudar: (d: DadosTickets) => void): DadosTickets {
	const d = lerTickets(guildId);
	mudar(d);
	salvarTickets(guildId, d);
	return d;
}

export function salvarTickets(guildId: string, d: DadosTickets) {
	if (d.fechados.length > GUARDAR_FECHADOS) d.fechados = d.fechados.slice(-GUARDAR_FECHADOS);
	salvarModulo(guildId, MODULO_TICKETS, d);
}

export const acharPainel = (d: DadosTickets, id: string | undefined) => d.paineis.find((p) => p.id === id);
export const acharOpcao = (p: PainelDeTicket | undefined, id: string | undefined) => p?.opcoes.find((o) => o.id === id);

export function novoIdDePainel(d: DadosTickets): string {
	let id: string;
	do id = novoIdCurto();
	while (acharPainel(d, id));
	return id;
}

/** O ticket aberto nesse canal (sem copiar). */
export const ticketDoCanal = (guildId: string, canalId: string): Readonly<Ticket> | undefined => verTickets(guildId)?.abertos[canalId];

/** "0042" */
export const numeroDoTicket = (n: number) => String(n).padStart(4, '0');

/** "Suporte Técnico!" → "suporte-tecnico" (para o nome do canal). */
export function slug(texto: string, max = 40): string {
	const s = texto
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, max)
		.replace(/-+$/g, '');
	return s || 'ticket';
}

/** A nota média com uma casa ("4,8"), ou null sem avaliações. */
export const notaMedia = (soma: number, n: number) => (n ? (soma / n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : null);

// ---------- Horário de atendimento (horário de Brasília) ----------

const FUSO = 'America/Sao_Paulo';

/** O dia da semana (0 = domingo) e os minutos desde a meia-noite em Brasília. */
export function agoraEmBrasilia(agora = Date.now()): { dia: number; minutos: number } {
	const partes = new Intl.DateTimeFormat('en-US', { timeZone: FUSO, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(
		new Date(agora),
	);
	const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
	const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(valor('weekday'));
	return { dia, minutos: Number(valor('hour')) * 60 + Number(valor('minute')) };
}

/** A equipe está atendendo agora? (sem horário configurado, sempre) */
export function dentroDoHorario(h: HorarioDeAtendimento, agora = Date.now()): boolean {
	if (!h.ligado) return true;
	const { dia, minutos } = agoraEmBrasilia(agora);
	// Horário que passa da meia-noite (ex.: 18:00 às 02:00): a madrugada conta para o dia anterior
	if (h.fim <= h.inicio) {
		if (minutos >= h.inicio) return h.dias.includes(dia);
		if (minutos < h.fim) return h.dias.includes((dia + 6) % 7);
		return false;
	}
	return h.dias.includes(dia) && minutos >= h.inicio && minutos < h.fim;
}

/** 570 → "09:30" */
export const hora = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

/** "9", "09:30", "9h30", "18h" → minutos desde a meia-noite (ou null). */
export function lerHora(texto: string): number | null {
	const m = /^\s*(\d{1,2})(?:\s*(?:[:h])\s*(\d{2})?)?\s*(?:h)?\s*$/i.exec(texto);
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2] ?? 0);
	if (h > 23 || min > 59) return null;
	return h * 60 + min;
}

const NOMES_DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** [1,2,3,4,5] → "seg a sex"; [0,6] → "dom e sáb" */
export function descreverDias(dias: number[]): string {
	const d = [...new Set(dias)].filter((x) => x >= 0 && x <= 6).sort((a, b) => a - b);
	if (d.length === 7) return 'todos os dias';
	if (!d.length) return 'nenhum dia';
	const seguidos = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
	if (seguidos && d.length >= 3) return `${NOMES_DIAS[d[0]]} a ${NOMES_DIAS[d.at(-1)!]}`;
	const nomes = d.map((x) => NOMES_DIAS[x]);
	return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0];
}

/** "seg a sex, das 09:00 às 18:00" */
export const descreverHorario = (h: HorarioDeAtendimento) => `${descreverDias(h.dias)}, das ${hora(h.inicio)} às ${hora(h.fim)}`;
