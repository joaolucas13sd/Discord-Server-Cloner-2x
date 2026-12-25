import type { ButtonBuilder, Client, Guild, GuildMember } from 'discord.js';
import type { NomeIcone } from '../emojis';
import type { Funcao } from '../permissoes';

/**
 * O que as peças do Kiro trocam entre si. A IA só escolhe a ferramenta e preenche os parâmetros: quem confere a pessoa,
 * executa, pede confirmação e registra é o bot (executar.ts).
 */

/** Quanto menor, mais pode. 1 dono, 2 administrador, 3 equipe de atendimento, 4 cliente, 5 membro comum. */
export type Nivel = 1 | 2 | 3 | 4 | 5;

export const NOME_DO_NIVEL: Record<Nivel, string> = { 1: 'Proprietário', 2: 'Administrador', 3: 'Equipe de atendimento', 4: 'Cliente', 5: 'Membro' };

/**
 * - consulta: só lê. Roda sozinha para quem pode;
 * - alteracao: muda algo. Só depois de a pessoa ver o que muda e confirmar;
 * - critica: difícil de desfazer ou mexe no servidor inteiro. Além do botão, a pessoa digita uma palavra.
 */
export type Categoria = 'consulta' | 'alteracao' | 'critica';

export interface Parametro {
	/** Como a IA escreve: "numero". */
	nome: string;
	/** O que é, em poucas palavras: vai para a IA. */
	oQue: string;
	obrigatorio?: true;
	/** A pergunta que faço quando falta. */
	pergunta?: string;
	/** Os valores aceitos (os outros são recusados). */
	opcoes?: readonly string[];
	max?: number;
	/** Um texto comprido: as quebras de linha ficam. */
	linhas?: true;
	/** `pessoa` vira o ID de um membro e `numero` só aceita algarismos. */
	tipo?: 'texto' | 'numero' | 'pessoa';
}

/** O nível de quem pode menos entre todos que veem um lugar (0 = só a própria pessoa). */
export type Audiencia = Nivel | 0;

/** Onde a conversa acontece. */
export interface Lugar {
	/** comando: /kiro, só a pessoa vê. */
	tipo: 'comando' | 'canal' | 'ticket';
	canalId: string;
	audiencia: Audiencia;
	/** No ticket: de quem ele é (sem isto, há mais alguém nele, além do dono e da equipe). */
	donoDoTicket?: string;
}

export interface QuemPede {
	guild: Guild;
	/** Buscado de novo no Discord a cada execução: os cargos são os de agora. */
	member: GuildMember;
	nivel: Nivel;
	lugar: Lugar;
}

export interface Execucao extends QuemPede {
	client: Client<true>;
	/** Conta em que pé está (para o que demora). */
	andamento(texto: string): void;
}

export type Valores = Readonly<Record<string, string>>;

export interface Resultado {
	/** A resposta pronta, em uma ou duas frases: vale quando a IA não comenta. */
	resposta: string;
	/** Os dados em texto simples, para a IA. Sem e-mail, telefone, chave Pix, nome completo nem segredo. */
	dados?: string;
	/** Como aparece para a pessoa, embaixo da resposta: um bloco de texto por assunto. */
	blocos?: string[];
	botoes?: ButtonBuilder[];
	arquivo?: { nome: string; conteudo: Buffer };
	/** Para o registro, numa linha e sem dados de cliente (sem isto, vai a resposta). */
	registro?: string;
	/** A resposta basta: a IA não precisa comentar. */
	pronta?: boolean;
}

/** O que muda se a pessoa confirmar. */
export interface Mudanca {
	titulo: string;
	/** Cada coisa que muda, com o antes e o depois. */
	linhas: string[];
	/** O que está no botão: "Fechar o ticket". */
	botao: string;
	/** Só nas críticas: o que a pessoa digita para confirmar. */
	palavra?: string;
}

export interface Ferramenta {
	/** O nome que a IA usa: letras minúsculas e "_". */
	id: string;
	/** Como aparece para as pessoas: "Meus pedidos". */
	nome: string;
	/** O que faz e quando usar, para a IA. Curto: vai em todo pedido. */
	paraQue: string;
	emoji: NomeIcone;
	categoria: Categoria;
	/** O último nível que pode usar: 3 = equipe, administradores e dono. */
	nivel: Nivel;
	/** A pessoa também precisa poder usar esta função do bot. */
	funcao?: Funcao;
	/** Mostra só o que é da própria pessoa: aparece para ela, ou no ticket dela. */
	pessoal?: true;
	/** Mostra dados de um cliente: aparece só para quem pediu, em qualquer canal. */
	reservada?: true;
	/** Dentro do ticket, a IA de atendimento também oferece esta ao cliente: sempre, ou só quando a conversa fala disso. */
	noTicket?: 'sempre' | 'assunto';
	parametros?: readonly Parametro[];
	/** Como as pessoas costumam pedir. Só para quando a IA está sem resposta: aí uma consulta clara roda direto. */
	pistas?: RegExp;
	/** Por que não dá para usar agora ("a loja não está conectada"); null = dá. */
	parada?(guild: Guild): string | null;
	/** Outra regra do módulo dela, conferida a cada execução. Devolve o motivo da recusa. */
	recusa?(quem: QuemPede, valores: Valores): Promise<string | null> | string | null;
	/** O que mostro enquanto ela roda, quando demora: "Lendo os pedidos no site". */
	andamento?: string;
	/** O tempo máximo dela, em segundos (sem isto, 25). */
	prazo?: number;
	/** Alteração e crítica: o que vai mudar. Lança ErroDaFerramenta se não há o que mudar. */
	mudanca?(e: Execucao, valores: Valores): Promise<Mudanca> | Mudanca;
	executar(e: Execucao, valores: Valores): Promise<Resultado> | Resultado;
}

/** Algo que a pessoa pode entender e resolver ("não achei esse pedido"): o texto vai para ela como está. */
export class ErroDaFerramenta extends Error {}

/** Só no meio do caminho dá para ver que não é da conta da pessoa (o ticket de outro, um cargo acima do dela): conta como negado. */
export class SemPermissao extends ErroDaFerramenta {}

/** O que a pessoa disse não basta ("achei três com esse nome"): vira uma pergunta, e a resposta dela continua a tarefa. */
export class FaltaSaber extends ErroDaFerramenta {
	constructor(
		readonly parametro: string,
		pergunta: string,
	) {
		super(pergunta);
	}
}
