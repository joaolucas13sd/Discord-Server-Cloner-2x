import type { GuildMember } from 'discord.js';
import { lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { lojaConfigurada, type CompraDetalhada } from '../loja/ereemby';
import { podeUsar } from '../permissoes';
import { ehDaEquipe } from '../tickets/atendimento';
import { verTickets, type OpcaoDeTicket } from '../tickets/dados';

/**
 * O que o Sistema de Compras guarda: a configuração e, por ticket aberto, a lista de compras já confirmada
 * (nome, valor, data e ID). O e-mail e os códigos nunca vêm para cá: ficam só na memória (verificacao.ts).
 */

export const MODULO_IDENTIFICACAO = 'identificacao';
/** O andamento dos tickets: tem compras de clientes, então não vai para outro servidor no backup. */
export const MODULO_ANDAMENTO = 'identificacao_tickets';

export type StatusDaEntrega = 'entregue' | 'aguardando' | 'pendencia' | 'cancelado';
export const STATUS: readonly StatusDaEntrega[] = ['entregue', 'aguardando', 'pendencia', 'cancelado'];

export const TEXTOS_PADRAO = {
	pergunta: '📧 Qual é o e-mail utilizado na sua compra?',
	encontradasTitulo: 'Compras encontradas',
	encontradasTexto: 'Encontramos **{quantidade}** compras realizadas por você.\nSelecione abaixo uma das suas últimas compras para continuar o atendimento.',
	selecionadoTitulo: 'PEDIDO SELECIONADO',
	selecionadoTexto: '{cliente}, você selecionou este pedido. Explique abaixo qual é o problema e aguarde a equipe.',
};
export type TextoDoSistema = keyof typeof TEXTOS_PADRAO;
export const STATUS_PADRAO: Record<StatusDaEntrega, string> = { entregue: 'Produto entregue', aguardando: 'Aguardando entrega', pendencia: 'Entrega com pendência', cancelado: 'Pedido cancelado' };
export const NOME_PADRAO = '🔥・{produto}';

export interface ConfigDaIdentificacao {
	ativo: boolean;
	/** Compras em cada página do menu (o Discord aceita até 25). */
	porPagina: number;
	/** O Discord que o cliente ligou à conta na loja também confirma o e-mail, sem o código. */
	discordVale: boolean;
	/** {produto}, {numero} e {cliente}. */
	nomeDoCanal: string;
	textos: Record<TextoDoSistema, string>;
	status: Record<StatusDaEntrega, string>;
	/** Quem consulta e troca a compra (vazio = quem atende o ticket). */
	cargos: string[];
}
const padrao = (): ConfigDaIdentificacao => ({ ativo: false, porPagina: 10, discordVale: false, nomeDoCanal: NOME_PADRAO, textos: { ...TEXTOS_PADRAO }, status: { ...STATUS_PADRAO }, cargos: [] });
export const lerConfig = (guildId: string): Readonly<ConfigDaIdentificacao> => lerModulo(guildId, MODULO_IDENTIFICACAO, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigDaIdentificacao) => void) => mudarModulo(guildId, MODULO_IDENTIFICACAO, padrao, mudar);

/** Esta opção de ticket pede a compra agora? Sem a loja conectada, o ticket abre como sempre. */
export const identifica = (guildId: string, o: Pick<OpcaoDeTicket, 'compras'>) => !!o.compras && lojaConfigurada() && lerConfig(guildId).ativo;

export function podeConsultar(member: GuildMember, o: Pick<OpcaoDeTicket, 'cargos'> | undefined): boolean {
	const { cargos } = lerConfig(member.guild.id);
	return podeUsar(member, 'identificacao') || (cargos.length ? cargos.some((id) => member.roles.cache.has(id)) : ehDaEquipe(member, o));
}

// ---------- O andamento de cada ticket ----------

/** Um item comprado, na lista do ticket. */
export interface CompraNaLista {
	pedido: string;
	item: string;
	nome: string;
	/** Centavos. */
	valor: number;
	em: number;
}
export interface Andamento {
	etapa: 'email' | 'codigo' | 'escolher' | 'pedido' | 'fora';
	mensagemId: string | null;
	/** As compras do e-mail confirmado (vazio = ainda não confirmou). */
	compras: CompraNaLista[];
	pagina: number;
	escolhida: CompraNaLista | null;
	/** O nome do canal antes da troca, para voltar se não for sobre um produto. */
	nomeDoCanal: string | null;
}
type Andamentos = Record<string, Andamento>;

export const MAX_COMPRAS = 100;
export const naLista = (compras: CompraDetalhada[]): CompraNaLista[] =>
	compras.flatMap((c) => c.itens.map((i) => ({ pedido: c.id, item: i.id, nome: i.nome.replace(/\s+/g, ' ').slice(0, 150), valor: c.itens.length === 1 ? c.total : i.valor, em: c.criadaEm }))).slice(0, MAX_COMPRAS);

export const verAndamento = (guildId: string, canalId: string): Readonly<Andamento> | undefined => verModulo<Andamentos>(guildId, MODULO_ANDAMENTO)?.[canalId];
export function mudarAndamento(guildId: string, canalId: string, mudar: (a: Andamento) => void): Andamento {
	const abertos = verTickets(guildId)?.abertos ?? {};
	return mudarModulo<Andamentos>(guildId, MODULO_ANDAMENTO, () => ({}), (d) => {
		// Os tickets que já fecharam levam embora o que havia deles
		for (const id of Object.keys(d)) if (!abertos[id]) delete d[id];
		mudar((d[canalId] ??= { etapa: 'email', mensagemId: null, compras: [], pagina: 0, escolhida: null, nomeDoCanal: null }));
	})[canalId];
}
