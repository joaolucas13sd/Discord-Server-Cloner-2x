import type { ChannelType, Guild, GuildMember, PermissionsBitField } from 'discord.js';
import type { NomeIcone } from '../emojis';
import type { Funcao } from '../permissoes';
import type { PermissaoNoCanal } from '../util/canais';
import { lerDeCadaPasta } from '../util/pastas';

/**
 * O registro central: cada módulo conta aqui de que cargos e canais ele depende e o que ele
 * registra nos logs. As Configurações, os Logs e o Diagnóstico são montados só a partir disto.
 *
 * Para um módulo novo aparecer neles, basta criar src/<pasta>/dependencias.ts chamando
 * `declararModulo({ ... })`: o arquivo é achado sozinho, sem mexer em mais nada (veja docs/modulos.md).
 */

export type { NomeIcone };

/** Quem está mudando a configuração. */
export interface QuemMuda {
	member: GuildMember;
	permissoes: Readonly<PermissionsBitField>;
}

/** Como um cargo ou canal aparece nas listas das Configurações. */
export interface NaLista {
	/** O nome curto (sem isto, o nome sem o "Canal de"). */
	curto?: string;
	/** A posição na primeira página, a dos mais usados (sem isto, fica em "Mais canais"). */
	principal?: number;
}

interface Dependencia extends NaLista {
	/** Único dentro do módulo e curto (vai no customId do menu). Itens criados pela pessoa usam o id deles: "canal.<id>". */
	id: string;
	/** O nome no painel: "Canal de avaliações". */
	nome: string;
	/** Para que serve, numa linha. */
	descricao: string;
	emoji: NomeIcone;
	/** Quantos dá para escolher (sem isto, um). */
	max?: number;
	/** O que vale enquanto nada foi escolhido: "o Cargo de Suporte atende". */
	vazio?: string;
	/** Não pode ficar vazio (o menu não deixa tirar). */
	sempre?: boolean;
	/** O módulo está ligado e não funciona sem ele: vazio vira um problema no Diagnóstico. */
	obrigatorio?: boolean;
	/** Os IDs escolhidos agora (veja `soIds`). */
	ids: string[];
	/** Guarda a escolha (vazio = nenhum) e devolve o aviso para o painel. */
	salvar(ids: string[], quem: QuemMuda): string | Promise<string>;
	/** Por que essa pessoa não pode mudar (null = pode). Usar o módulo já é conferido antes. */
	trancado?(quem: QuemMuda): string | null;
	/** Outro motivo para não funcionar agora, além do que o registro confere sozinho. */
	problema?: string | null;
}

export interface CargoDeclarado extends Dependencia {
	/** Eu dou esse cargo a alguém ("a quem entra"): confiro se consigo dar e se ele não tem poderes demais. */
	dar?: string;
	/** O cargo é marcado nas mensagens deste canal: confiro se a menção chega. */
	mencionarEm?: { canalId: string | null };
}

/** Como a Criação automática acha ou cria o canal. */
export interface CanalAutomatico {
	/** O nome do canal novo, sem emoji: "logs-vendas". */
	nome: string;
	emoji: string;
	/** Outros nomes que servem, se o servidor já tiver um canal assim. */
	aceita?: readonly string[];
	/** Quem vê o canal criado (todos = só leitura para os clientes). */
	quemVe: 'administradores' | 'equipe' | 'todos';
	/** Quem também vê, só para ler: os cargos liberados para esta função. */
	funcao?: Funcao;
	/** O que muda só por ter um canal, para a pessoa saber antes de confirmar. */
	nota?: string;
}

export interface CanalDeclarado extends Dependencia {
	automatico?: CanalAutomatico;
	/** O canal que vale enquanto nenhum foi escolhido. */
	enquantoIsso?: string | null;
	/** Os tipos aceitos (sem isto, texto e anúncios). */
	tipos?: readonly ChannelType[];
	/** As permissões de que preciso nele (sem isto, ver e enviar mensagens). */
	precisa?: readonly PermissaoNoCanal[];
}

/** Algo que o módulo faz e pode aparecer nos logs. */
export interface EventoDeclarado {
	/** Único dentro do módulo. O nome completo é "<módulo>.<evento>". */
	id: string;
	nome: string;
	/** Quando acontece e o que o registro mostra. */
	descricao: string;
	emoji: NomeIcone;
	/** Vem desligado (o que acontece demais ou interessa a pouca gente). */
	desligado?: true;
	/** É uma auditoria: desligar tira do canal, mas o histórico continua guardando. */
	sempreGuarda?: true;
	/** O registro leva um arquivo junto (preciso também de Anexar arquivos no canal). */
	anexo?: true;
	/** O módulo já tinha um canal só para esse evento: o canal continua guardado lá, e escolher um liga o evento. */
	canal?: CanalGuardado & NaLista & { nome: string; automatico?: CanalAutomatico };
	/** O que preciso preparar quando o evento passa a ser registrado. */
	aoLigar?(guild: Guild): void;
}

/** Um canal de logs que já ficava na configuração do módulo. */
export interface CanalGuardado {
	ler(guildId: string): string | null;
	salvar(guild: Guild, id: string | null): void;
}

/** O que é registrado quando a equipe muda os dados de um módulo. */
export interface DadosAcompanhados {
	/** O nome dos dados em `salvarModulo` ("@servidor" e "@boas-vindas" são os que ficam fora dele). */
	dados: string;
	/** Caminho → nome: { ativo: 'Canal de compras', 'visual.cor': 'Cor' }. */
	campos: Readonly<Record<string, string>>;
	/** Listas de coisas criadas pela equipe (com `id`): conta quando uma é criada, editada ou excluída. */
	listas?: readonly {
		caminho: string;
		/** O que cada uma é: "Painel de ticket". */
		nome: string;
		/** O campo com o nome dela. */
		titulo?: string;
		/** Campos que o bot muda sozinho (a mensagem postada, o último erro). */
		ignorar?: readonly string[];
	}[];
}

export interface LugarDaMensagem {
	canalId: string;
	mensagemId: string;
}
/** Uma mensagem que o módulo mantém num canal: um painel com botões, a vitrine, um post. */
export interface MensagemPermanente {
	/** Única dentro do módulo, e a mesma enquanto a mensagem for a mesma coisa (o id do painel). */
	chave: string;
	/** Como aparece para a equipe: "Painel de ticket: Suporte". */
	nome: string;
	/** Os anúncios voltam antes dos painéis, e só voltam apagados à mão se a pessoa pedir. */
	tipo: 'painel' | 'anuncio';
	canalId: string | null;
	mensagemId: string;
	/** Continua guardada (e volta igual) depois que o módulo para de falar dela: um post que fica no canal. */
	livre?: boolean;
}

/**
 * As mensagens permanentes do módulo. Com isto, o backup guarda, publica de novo e confere cada uma sozinho
 * (src/permanentes): o módulo não precisa de uma restauração própria.
 */
export interface MensagensPermanentes {
	/** As que estão publicadas agora. Mensagens de pedidos, registros e conversas não entram aqui. */
	listar(guild: Guild): MensagemPermanente[];
	/**
	 * Publica de novo com os dados de agora, e o próprio módulo guarda o ID novo. `canalId` é onde ela estava (o módulo
	 * pode já ter esquecido, quando o canal sumiu). null = o módulo não tem mais isso: foi excluído, terminou.
	 */
	refazer?(guild: Guild, chave: string, canalId: string | null): Promise<LugarDaMensagem | { erro: string } | null>;
	/** A cópia guardada foi publicada: o módulo passa a cuidar dela no lugar da antiga. */
	trocar?(guild: Guild, antiga: { chave: string; nome: string; mensagemId: string }, nova: LugarDaMensagem): void;
}

export interface ModuloDeclarado {
	/** Único: letras minúsculas, números, "_" e "-". */
	id: string;
	nome: string;
	emoji: NomeIcone;
	/** A posição nas telas (menor primeiro; iguais ficam em ordem alfabética). */
	ordem: number;
	/** Quem pode usar esta função muda os cargos, os canais e os logs do módulo. */
	funcao: Funcao;
	/** O customId do botão que abre o painel do módulo. */
	abrir?: string;
	/** Os cargos e os canais, com o que está escolhido agora: chamados de novo cada vez que uma tela abre. */
	cargos?(guild: Guild): CargoDeclarado[];
	canais?(guild: Guild): CanalDeclarado[];
	logs?: readonly EventoDeclarado[];
	/** O módulo já tinha um canal de logs próprio: ele continua sendo o lugar onde o canal fica guardado. */
	canalDosLogs?: CanalGuardado;
	/** Como o canal de logs do módulo aparece em Configurações → Canais. */
	logsNaLista?: NaLista & { automatico?: CanalAutomatico };
	/**
	 * O que a equipe muda nos dados do módulo, com o nome que aparece no registro de alterações:
	 * { dados: 'compras', campos: { ativo: 'Canal de compras', 'visual.cor': 'Cor' } }. Só o que está
	 * aqui é registrado: nunca ponha chaves, tokens nem dados de clientes.
	 */
	alteracoes?: readonly DadosAcompanhados[];
	/** O que o módulo publica e mantém nos canais: entra no backup das mensagens. */
	permanentes?: MensagensPermanentes;
	/** O que mais está errado agora (o último erro, algo que falta), para o Diagnóstico. */
	problemas?(guild: Guild): string[];
}

/** Os IDs que existem: `soIds(cfg.canalId)`, `soIds(...cfg.cargos)`. */
export const soIds = (...ids: (string | null | undefined)[]): string[] => ids.filter((id): id is string => !!id);

/** O último erro que o módulo guardou, para `problemas` (vazio = nenhum). */
export const erroGuardado = (e: { em: number; motivo: string } | null | undefined, onde = ''): string[] =>
	e ? [`${onde ? `${onde}: ` : ''}${e.motivo.replace(/[.\s]+$/, '')} (<t:${Math.floor(e.em / 1000)}:R>)`] : [];

const ID_DE_MODULO = /^[a-z0-9_-]{1,24}$/;
const ID_DE_EVENTO = /^[a-z0-9_-]{1,32}$/;

const declarados = new Map<string, ModuloDeclarado>();
const naoCarregaram: { pasta: string; motivo: string }[] = [];
let carregado = false;

/** Põe um módulo no registro. Um erro aqui é de quem escreveu o módulo: aparece ao ligar o bot. */
export function declararModulo(m: ModuloDeclarado) {
	if (!ID_DE_MODULO.test(m.id)) throw new Error(`Registro: o id "${m.id}" precisa ter até 24 letras minúsculas, números, "_" ou "-".`);
	if (declarados.has(m.id)) throw new Error(`Registro: já existe um módulo "${m.id}".`);
	const eventos = new Set<string>();
	for (const e of m.logs ?? []) {
		if (!ID_DE_EVENTO.test(e.id) || eventos.has(e.id)) throw new Error(`Registro: o evento "${e.id}" de "${m.id}" é inválido ou está repetido.`);
		eventos.add(e.id);
	}
	declarados.set(m.id, m);
}

/**
 * Procura o dependencias.(js|ts) de cada pasta. Um arquivo com erro não derruba o bot: o módulo
 * dele fica fora das Configurações, e o Diagnóstico conta por quê.
 */
export function carregarRegistro() {
	if (carregado) return;
	carregado = true;
	lerDeCadaPasta('dependencias', (pasta, e) => {
		naoCarregaram.push({ pasta, motivo: e instanceof Error ? e.message : String(e) });
		console.error(`❌ Registro: não consegui ler as dependências de "${pasta}":`, e);
	});
}

/** Todos os módulos declarados, na ordem das telas. */
export function modulosDeclarados(): ModuloDeclarado[] {
	carregarRegistro();
	return [...declarados.values()].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function moduloDeclarado(id: string): ModuloDeclarado | undefined {
	carregarRegistro();
	return declarados.get(id);
}

/** Pastas cujas dependências não carregaram (vazio = tudo certo). */
export const falhasDoRegistro = (): readonly { pasta: string; motivo: string }[] => naoCarregaram;
