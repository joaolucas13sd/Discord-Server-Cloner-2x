/* A fila de Nitro nos testes: um servidor com as permissões de verdade, os cargos, os clientes e os pedidos que o site manda. */
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { DONO, SRC, canal, cargo, client, comoJson, criarServidor, escrever, esperar, membro, novoId, permissoesNoCanal } from './discord';
import { cliente, iso, site } from './site';

export const mod = (caminho: string) => require(`${SRC}/${caminho}`);
type Reg = Record<string, any>;

const P = PermissionFlagsBits;
/** O bot com o que a fila pede, sem ser Administrador: assim uma permissão que falta aparece. */
const DO_BOT = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.ManageChannels | P.ManageRoles | P.ManageMessages | P.AttachFiles | P.EmbedLinks | P.AddReactions | P.UseExternalEmojis;

/** Um servidor pronto, que recebe os pedidos do site: `admin` tem Administrador, `gerente` a função "nitro", e `entregador` o cargo dos entregadores. */
export async function loja(id: string, { ligar = true } = {}) {
	const g = criarServidor(id, 'Rei dos Nitros', DONO, { botAdmin: false, permissoesReais: true });
	g.members.me.roles.botRole.permissions = new PermissionsBitField(DO_BOT);
	const cargos = {
		admin: cargo(g, novoId(), 'Administrador', 40, P.Administrator),
		gerente: cargo(g, novoId(), 'Gerente do Nitro', 30, 0n),
		entregador: cargo(g, novoId(), 'Entregador', 20, 0n),
		membro: cargo(g, novoId(), 'Membro', 10, 0n),
	};
	const nova = (nome: string, ...roles: any[]) => membro(g, cliente(nome).id, [...roles, cargos.membro]);
	const pessoas = {
		admin: nova('ana', cargos.admin),
		gerente: nova('gil', cargos.gerente),
		entregador: nova('edu', cargos.entregador),
		outroEntregador: nova('eva', cargos.entregador),
		cliente: nova('lorena'),
		outroCliente: nova('caio'),
	};
	mod('registro/registro').carregarRegistro();
	mod('permissoes').salvarCargosDaFuncao(id, 'nitro', [cargos.gerente.id]);
	mod('pedidos/dados').receberNesteServidor(id);
	const logs = canal(g, novoId(), 'registros', ChannelType.GuildText);
	logs.permissionOverwrites.cache.set(g.id, { id: g.id, type: 0, allow: new PermissionsBitField(0n), deny: new PermissionsBitField(P.ViewChannel) });
	logs.permissionOverwrites.cache.set(g.members.me.id, { id: g.members.me.id, type: 1, allow: new PermissionsBitField(P.ViewChannel | P.SendMessages | P.AttachFiles), deny: new PermissionsBitField(0n) });
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	mod('nitro/dados').mudarConfig(id, (c: any) => Object.assign(c, { entregadores: [cargos.entregador.id], ativo: ligar, desde: ligar ? Date.now() : null }));
	if (mod('nitro/banco').problemaDoBanco()) mod('nitro/banco').abrirBanco();
	/** Os registros que já chegaram no canal, do mais velho para o mais novo. */
	const registros = async () => {
		await esperar(20);
		await mod('logs/registrar')._filasVazias();
		return logs.mensagens.map((m: any) => comoJson(m.p ?? m)) as string[];
	};
	return { g, cargos, pessoas, logs, registros };
}

let n = 0;
/** Um pedido como o site manda (docs/fila-de-nitro-site.md). */
export function aviso(pessoa: string | null, mais: Reg = {}): Reg {
	const { pedido, cliente: quem, itens, ...resto } = mais;
	n++;
	return {
		id: `nte_${String(n).padStart(8, '0')}`,
		versao: 1,
		tipo: 'NITRO_ORDER_PAID',
		criado_em: iso(),
		sequencia: 1,
		pedido: { id: `AM_${n.toString(16).padStart(8, '0')}-2dc4-4064-80cd-f1ee03a5f3b3`, pagamento: 'pago', aprovado_em: iso(), total_centavos: 899, moeda: 'BRL', ...pedido },
		cliente: { nome: 'Lorena', discord_id: pessoa, vinculado: pessoa !== null, ...quem },
		itens: itens ?? [{ id: `item_${n}`, produto_id: 'prod_nitro', produto: 'DISCORD NITRO', opcao: '1 MÊS', quantidade: 1, tipo: 'discord_nitro' }],
		...resto,
	};
}
/** O site põe o aviso na fila. Devolve o ID do pedido. */
export function comprar(pessoa: string | null, mais: Reg = {}): string {
	const a = aviso(pessoa, mais);
	site.avisosDe.nitro.push(a);
	return a.pedido.id;
}
/** Outro aviso do mesmo pedido, mais novo. */
export const mudarNoSite = (id: string, pessoa: string | null, sequencia: number, mais: Reg = {}) => void site.avisosDe.nitro.push(aviso(pessoa, { tipo: 'NITRO_ORDER_UPDATED', sequencia, ...mais, pedido: { id, ...mais.pedido } }));

/** Uma pessoa manda uma mensagem num canal, e o bot trata como no index.ts. */
export async function escreve(c: any, quem: any, texto: string) {
	const m = await escrever(c, quem, texto);
	mod('nitro/cliques').aoEscreverNaFila(m);
	await calma();
	return m;
}
/** O que o bot deixou para fazer depois de responder já terminou. */
export const calma = () => esperar(30);
/** O que a pessoa pode num canal, pelas regras do Discord. */
export const pode = (c: any, quem: any, ...nomes: (keyof typeof PermissionFlagsBits)[]) => nomes.map((n) => permissoesNoCanal(c, quem).has(PermissionFlagsBits[n]));
/** Os canais dos pedidos (com o ID no assunto) que existem agora. */
export const canaisDosPedidos = (g: any, id = '') => [...g.channels.cache.values()].filter((c: any) => c.topic?.startsWith(`Pedido #${id}`));
/** As mensagens com o cartão do pedido. */
export const cartoes = (c: any) => c.mensagens.filter((m: any) => m.p && comoJson(m.p).includes('"ntr:status:'));

/** Alguém apaga o canal, e o Discord avisa o bot. */
export async function apagar(c: any) {
	await c.delete();
	await mod('nitro/canais').aoApagarCanal(c.guild, c.id);
	await calma();
}
/** Alguém apaga estas mensagens, e o Discord avisa o bot. */
export async function apagarMensagens(c: any, ...ms: any[]) {
	for (const m of ms) c.mensagens.splice(c.mensagens.indexOf(m), 1);
	await mod('nitro/canais').aoApagarMensagens(c.guild, c.id, ms.map((m) => m.id));
	await calma();
}
/** A pessoa entra no servidor, e o Discord avisa o bot. */
export async function entra(g: any, u: any, ...roles: any[]) {
	const m = membro(g, u.id, roles);
	await mod('membros/eventos').aoEntrar(m);
	await calma();
	return m;
}
export async function sai(m: any) {
	m.guild.members.cache.delete(m.id);
	await mod('membros/eventos').aoSair(m);
	await calma();
}
/** O bot desliga e liga de novo. */
export async function reiniciar() {
	mod('nitro/rodada').pararFilaDeNitro();
	mod('nitro/rodada').iniciarFilaDeNitro(client);
	await esperar(60);
}

/** O relógio dá uma volta. */
export const relogio = (): Promise<void> => mod('nitro/rodada').rodadaDaFila(client);
/** O mesmo, falando com o site já. */
export async function volta() {
	mod('nitro/site').buscarJa();
	await relogio();
}
export const ver = (g: any, id: string) => mod('nitro/pedidos').verPedido(g.id, id);
export const canalDe = (g: any, id: string) => g.channels.cache.get(ver(g, id)?.canal);
