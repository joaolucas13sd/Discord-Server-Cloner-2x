import { randomBytes } from 'node:crypto';
import type { Guild, GuildMember } from 'discord.js';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarCanal, mandar } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { apagarTeste, arrumar, guardar, porque } from './canais';
import { contarACentral, provaConfirmada } from './central';
import { podeCuidar } from './equipe';
import type { Fila } from './fila';
import { notificacao, semSegredos } from './mensagem';
import { SITUACOES, anotar, esperaDe, mudarSituacao, osDeTeste, pedirCanal, receber, receberPresente, transferir, verPedido, type Pedido, type Situacao } from './pedidos';
import { mostrarNoQuadro } from './quadro';
import { registrar } from './registros';
import { mandarAvisos } from './site';

/** O que a equipe faz com um pedido, pelos botões do canal, pela fila ou escrevendo no canal. Quem chama já conferiu a permissão. */

const COR: Partial<Record<Situacao, number>> = { problema: COR_DO_LOG.atencao, entregue: COR_DO_LOG.bom, cancelado: COR_DO_LOG.ruim };

/** Leva a mudança para o canal, para a Central de entregas e para o site. Já está no banco: o que falhar agora, o relógio repete. */
async function levarAdiante(f: Fila, guild: Guild, id: string): Promise<void> {
	await Promise.all([arrumar(f, guild, id).then(() => guardar(f, guild, id)), mostrarNoQuadro(f, guild, id), contarACentral(f, guild, id), mandarAvisos(f, guild)]);
}
const emSegundoPlano = (f: Fila, guild: Guild, id: string) => void levarAdiante(f, guild, id).catch((e: unknown) => console.warn(`${f.emoji} ${f.nome}: não consegui levar uma mudança adiante:`, explicarErro(e)));

/** Um presente só é entregue depois de dizerem de quem ele é. Quem cuida da fila decide sem isso (null = tudo certo). */
export const faltaIdentificar = (p: Pedido, quem: GuildMember): string | null =>
	p.presente && !p.transferido && !podeCuidar(p.fila, quem) ? 'falta identificar quem recebeu o presente: o presenteador escolhe a pessoa no botão do canal, ou alguém que cuida da fila faz isso por ele' : null;
/** O que falta para este pedido poder ser entregue por esta pessoa (null = nada). */
function faltaParaEntregar(p: Pedido, quem: GuildMember): string | null {
	const falta = faltaIdentificar(p, quem);
	if (falta) return falta;
	return p.fila.exigeProva && !provaConfirmada(p) ? 'falta a captura de tela que comprova a entrega' : null;
}

/** Muda a situação do pedido. Devolve por que não deu (null = mudou). */
export function mudar(f: Fila, guild: Guild, id: string, para: Situacao, quem: GuildMember, motivo: string | null = null): string | null {
	const p = para === 'entregue' ? verPedido(f, guild.id, id) : null;
	const falta = p && p.situacao !== 'entregue' && faltaParaEntregar(p, quem);
	if (falta) return falta;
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

/** O presente passa para quem recebeu: no banco, no canal e nos registros. Devolve o que o canal ainda não conseguiu (null = tudo certo). */
export async function transferirPresente(f: Fila, guild: Guild, id: string, para: GuildMember, quem: GuildMember, cuida: boolean): Promise<{ erro: string } | { pendente: string | null }> {
	const r = transferir(f, guild.id, id, { id: para.id, nome: para.user.username }, { id: quem.id, cuida });
	if ('erro' in r) return r;
	await arrumar(f, guild, id);
	const p = verPedido(f, guild.id, id) ?? r.pedido;
	const pendente = p.erro ?? (p.acesso === 'fora' ? 'o presenteado saiu do servidor' : null);
	void registrar(guild, 'presente', p, {
		titulo: r.antes.transferido ? 'Presenteado corrigido' : 'Transferência de presente realizada',
		por: quem.id,
		cor: pendente ? COR_DO_LOG.atencao : COR_DO_LOG.bom,
		linhas: [
			['Discord ID', `\`${para.id}\``],
			...(r.antes.transferido ? ([['Antes', `<@${r.antes.presenteado}>`]] as [string, string][]) : []),
			['Data', `<t:${Math.floor((p.transferido ?? Date.now()) / 1000)}:f>`],
			['Status', pendente ? `transferência registrada, e o canal ainda não mudou: ${pendente}. Tento de novo sozinho` : 'Transferência concluída'],
		],
	});
	return { pendente };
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
export async function criarTeste(f: Fila, guild: Guild, quem: GuildMember, presente = false): Promise<{ id: string; erro: string | null }> {
	for (const p of osDeTeste(f, guild.id)) await apagarTeste(f, guild, p.id);
	const id = `teste-${randomBytes(4).toString('hex')}`;
	if (presente) receberPresente(f, guild.id, { id, pedido: null, item: f.teste.item, produto: '/', em: Date.now(), valor: { centavos: f.teste.total, moeda: 'BRL' }, comprador: { nome: quem.user.username, discord: quem.id } }, true);
	else receber(f, guild.id, { id, sequencia: 1, pago: true, motivo: null, aprovado: Date.now(), pessoa: quem.id, cliente: quem.displayName, itens: [f.teste.item], total: f.teste.total, moeda: 'BRL', servidor: f.teste.servidor?.convite, impulsos: f.teste.servidor?.impulsos }, true);
	await arrumar(f, guild, id);
	await mostrarNoQuadro(f, guild, id);
	return { id, erro: verPedido(f, guild.id, id)?.erro ?? null };
}
