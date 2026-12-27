import { randomBytes } from 'node:crypto';
import type { Guild, GuildMember } from 'discord.js';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarCanal, mandar } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { apagarTeste, arrumar, guardar, porque } from './canais';
import type { Fila } from './fila';
import { notificacao, semSegredos } from './mensagem';
import { SITUACOES, anotar, esperaDe, mudarSituacao, osDeTeste, pedirCanal, receber, verPedido, type Situacao } from './pedidos';
import { registrar } from './registros';
import { mandarAvisos } from './site';

/** O que a equipe faz com um pedido, pelos botões do canal, pela fila ou escrevendo no canal. Quem chama já conferiu a permissão. */

const COR: Partial<Record<Situacao, number>> = { problema: COR_DO_LOG.atencao, entregue: COR_DO_LOG.bom, cancelado: COR_DO_LOG.ruim };

/** Leva a mudança para o canal e para o site. Já está no banco: o que falhar agora, o relógio repete. */
async function levarAdiante(f: Fila, guild: Guild, id: string): Promise<void> {
	await Promise.all([arrumar(f, guild, id).then(() => guardar(f, guild, id)), mandarAvisos(f, guild)]);
}
const emSegundoPlano = (f: Fila, guild: Guild, id: string) => void levarAdiante(f, guild, id).catch((e: unknown) => console.warn(`${f.emoji} ${f.nome}: não consegui levar uma mudança adiante:`, explicarErro(e)));

/** Muda a situação do pedido. Devolve por que não deu (null = mudou). */
export function mudar(f: Fila, guild: Guild, id: string, para: Situacao, quem: GuildMember, motivo: string | null = null): string | null {
	const r = mudarSituacao(f, guild.id, id, para, { id: quem.id, nome: quem.displayName }, motivo);
	if ('erro' in r) return r.erro;
	const { pedido, antes } = r;
	void registrar(guild, para === 'entregue' ? 'entregue' : 'status', pedido, {
		por: quem.id,
		cor: COR[para] ?? COR_DO_LOG.neutro,
		linhas: [['Situação', `${SITUACOES[antes.situacao].nome} → **${SITUACOES[para].nome}**`], ['Motivo', motivo && escrito(motivo, 500)], ['Tempo desde o pagamento', esperaDe(pedido)]],
	});
	emSegundoPlano(f, guild, id);
	return null;
}

/** Manda no canal a mensagem que a equipe escreveu, marcando só o cliente do pedido. */
export async function notificar(f: Fila, guild: Guild, id: string, mensagem: string, quem: GuildMember): Promise<string | null> {
	const p = verPedido(f, guild.id, id);
	if (!p) return 'esse pedido não está mais guardado';
	if (!p.pessoa) return 'o cliente ainda não conectou o Discord no site';
	if (p.acesso !== 'tem') return p.acesso === 'fora' ? 'o cliente não está no servidor' : 'o cliente não vê este canal agora';
	try {
		const canal = p.canal && (await buscarCanal(guild, p.canal)) ? canalDeTexto(guild, p.canal) : undefined;
		if (!canal) return 'o canal desse pedido não existe agora: ele é criado de novo em instantes';
		await mandar(canal, notificacao(p, mensagem), { vezes: 0 });
	} catch (e) {
		return `não consegui mandar: ${porque(e)}`;
	}
	const guardada = semSegredos(mensagem);
	anotar(p, 'notificacao', guardada, quem.id);
	void registrar(guild, 'notificacao', p, { por: quem.id, linhas: [['Mensagem', escrito(guardada, 900)]] });
	return null;
}

/** Cria o canal de novo, mesmo depois de ele ter sido apagado várias vezes. Devolve o que impediu (null = criei). */
export async function recriarCanal(f: Fila, guild: Guild, id: string): Promise<string | null> {
	pedirCanal(f, guild.id, id);
	await arrumar(f, guild, id);
	return verPedido(f, guild.id, id)?.erro ?? null;
}

/** Um pedido de mentira, com quem testa no lugar do cliente. Passa pelo mesmo caminho dos de verdade, menos o site. O teste de antes sai. */
export async function criarTeste(f: Fila, guild: Guild, quem: GuildMember): Promise<{ id: string; erro: string | null }> {
	for (const p of osDeTeste(f, guild.id)) await apagarTeste(f, guild, p.id);
	const id = `teste-${randomBytes(4).toString('hex')}`;
	receber(f, guild.id, { id, sequencia: 1, pago: true, motivo: null, aprovado: Date.now(), pessoa: quem.id, cliente: quem.displayName, itens: [f.teste.item], total: f.teste.total, moeda: 'BRL' }, true);
	await arrumar(f, guild, id);
	return { id, erro: verPedido(f, guild.id, id)?.erro ?? null };
}
