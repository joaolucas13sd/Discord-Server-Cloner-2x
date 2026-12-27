/* As filas de entrega nos testes: um servidor com as permissões de verdade, os cargos, os clientes e os pedidos que o site manda. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import type { Fila } from '../../src/filas/fila';
import { DONO, SRC, canal, cargo, client, comoJson, criarServidor, escrever, esperar, igual, membro, novoId, ok, permissoesNoCanal } from './discord';
import { cliente, iso, site } from './site';

export const mod = (caminho: string) => require(`${SRC}/${caminho}`);
type Reg = Record<string, any>;

const P = PermissionFlagsBits;
/** O bot com o que as filas pedem, sem ser Administrador: assim uma permissão que falta aparece. */
const DO_BOT = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.ManageChannels | P.ManageRoles | P.ManageMessages | P.AttachFiles | P.EmbedLinks | P.AddReactions | P.UseExternalEmojis;

/** O que o bot deixou para fazer depois de responder já terminou. */
export const calma = () => esperar(30);
/** O que a pessoa pode num canal, pelas regras do Discord. */
export const pode = (c: any, quem: any, ...nomes: (keyof typeof PermissionFlagsBits)[]) => nomes.map((n) => permissoesNoCanal(c, quem).has(PermissionFlagsBits[n]));

/** Uma pessoa manda uma mensagem num canal, e o bot trata como no index.ts. */
export async function escreve(c: any, quem: any, texto: string) {
	const m = await escrever(c, quem, texto);
	mod('filas/cliques').aoEscreverNaFila(m);
	await calma();
	return m;
}
/** Alguém apaga o canal, e o Discord avisa o bot. */
export async function apagar(c: any) {
	await c.delete();
	await mod('filas/canais').aoApagarCanal(c.guild, c.id);
	await calma();
}
/** Alguém apaga estas mensagens, e o Discord avisa o bot. */
export async function apagarMensagens(c: any, ...ms: any[]) {
	for (const m of ms) c.mensagens.splice(c.mensagens.indexOf(m), 1);
	await mod('filas/canais').aoApagarMensagens(c.guild, c.id, ms.map((m) => m.id));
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

/** Um servidor pronto, que recebe os pedidos do site: `admin` tem Administrador, `gerente` a função das filas, e `entregador` o cargo dos entregadores delas. */
export async function lojaCom(filas: readonly Fila[], id: string, { ligar = true } = {}) {
	const g = criarServidor(id, 'Rei dos Nitros', DONO, { botAdmin: false, permissoesReais: true });
	g.members.me.roles.botRole.permissions = new PermissionsBitField(DO_BOT);
	const cargos = {
		admin: cargo(g, novoId(), 'Administrador', 40, P.Administrator),
		gerente: cargo(g, novoId(), 'Gerente da fila', 30, 0n),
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
	for (const f of filas) mod('permissoes').salvarCargosDaFuncao(id, f.id, [cargos.gerente.id]);
	mod('pedidos/dados').receberNesteServidor(id);
	const logs = canal(g, novoId(), 'registros', ChannelType.GuildText);
	logs.permissionOverwrites.cache.set(g.id, { id: g.id, type: 0, allow: new PermissionsBitField(0n), deny: new PermissionsBitField(P.ViewChannel) });
	logs.permissionOverwrites.cache.set(g.members.me.id, { id: g.members.me.id, type: 1, allow: new PermissionsBitField(P.ViewChannel | P.SendMessages | P.AttachFiles), deny: new PermissionsBitField(0n) });
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	for (const f of filas) {
		mod('filas/dados').mudarConfig(f, id, (c: any) => Object.assign(c, { entregadores: [cargos.entregador.id], ativo: ligar, desde: ligar ? Date.now() : null }));
		const { problema, abrir } = mod('filas/banco').bancoDa(f);
		if (problema()) abrir();
	}
	/** Os registros que já chegaram no canal, do mais velho para o mais novo. */
	const registros = async () => {
		await esperar(20);
		await mod('logs/registrar')._filasVazias();
		return logs.mensagens.map((m: any) => comoJson(m.p ?? m)) as string[];
	};
	return { g, cargos, pessoas, logs, registros };
}

let n = 0;
/** Tudo o que os testes fazem com uma fila: o que o site manda, o relógio dela e os canais. */
export function daFila(f: Fila, item: Reg) {
	/** Um pedido como o site manda (docs/fila-de-nitro-site.md e docs/fila-de-decoracoes-site.md). */
	function aviso(pessoa: string | null, mais: Reg = {}): Reg {
		const { pedido, cliente: quem, itens, ...resto } = mais;
		n++;
		return {
			id: `${f.site.mudanca.slice(0, 2)}e_${String(n).padStart(8, '0')}`,
			versao: 1,
			tipo: `${f.site.evento}_PAID`,
			criado_em: iso(),
			sequencia: 1,
			pedido: { id: `AM_${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000001`, pagamento: 'pago', aprovado_em: iso(), total_centavos: 899, moeda: 'BRL', ...pedido },
			cliente: { nome: 'Lorena', discord_id: pessoa, vinculado: pessoa !== null, ...quem },
			itens: itens ?? [{ id: `item_${n}`, quantidade: 1, tipo: f.site.tipo, ...item }],
			...resto,
		};
	}
	const ver = (g: any, id: string) => mod('filas/pedidos').verPedido(f, g.id, id);
	/** O relógio dá uma volta. */
	const relogio = (): Promise<void> => mod('filas/rodada').rodadaDaFila(f, client);
	return {
		aviso,
		ver,
		relogio,
		loja: (id: string, ajustes: { ligar?: boolean } = {}) => lojaCom([f], id, ajustes),
		/** O site põe o aviso na fila. Devolve o ID do pedido. */
		comprar(pessoa: string | null, mais: Reg = {}): string {
			const a = aviso(pessoa, mais);
			site.avisosDe[f.id].push(a);
			return a.pedido.id;
		},
		/** Outro aviso do mesmo pedido, mais novo. */
		mudarNoSite: (id: string, pessoa: string | null, sequencia: number, mais: Reg = {}) => void site.avisosDe[f.id].push(aviso(pessoa, { tipo: `${f.site.evento}_UPDATED`, sequencia, ...mais, pedido: { id, ...mais.pedido } })),
		/** Os canais dos pedidos (com o ID no assunto) que existem agora. */
		canaisDosPedidos: (g: any, id = '') => [...g.channels.cache.values()].filter((c: any) => c.topic?.startsWith(`${f.assunto} #${id}`)),
		/** As mensagens com o cartão do pedido. */
		cartoes: (c: any) => c.mensagens.filter((m: any) => m.p && comoJson(m.p).includes(`"${f.equipe.status}:`)),
		canalDe: (g: any, id: string) => g.channels.cache.get(ver(g, id)?.canal),
		/** O bot desliga e liga de novo. */
		async reiniciar() {
			mod('filas/rodada').pararFila(f);
			mod('filas/rodada').iniciarFila(f, client);
			await esperar(60);
		},
		/** O relógio dá uma volta, falando com o site já. */
		async volta() {
			mod('filas/site').buscarJa(f);
			await relogio();
		},
		/** O documento que o site segue diz o mesmo que o bot faz. `motivos` = os de recusa; antes, o bot precisa ter contado a mudança de um entregador. */
		async conferirDocumento(arquivo: string, motivos: Iterable<string>) {
			const { lerAviso } = mod('filas/site');
			const doc = fs.readFileSync(path.join(SRC, '..', 'docs', arquivo), 'utf8');
			const [exemplo, mudanca] = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
			const lido = lerAviso(f, { ...exemplo, pedido: { ...exemplo.pedido, aprovado_em: iso() } });
			igual([lido.id, lido.pessoa, lido.total, lido.pago, lido.itens], [exemplo.pedido.id, exemplo.cliente.discord_id, exemplo.pedido.total_centavos, true, [{ produto: item.produto, opcao: item.opcao, quantidade: 1 }]], `${arquivo}: o aviso de exemplo é aceito`);
			// Sem a primeira linha de cada tabela, que é o nome das colunas
			const secao = (titulo: string) => doc.replace(/^\|.*\n(?=\|---)/gm, '').split(/^#{2,3} /m).find((x) => x.startsWith(titulo))!;
			const primeiraColuna = (titulo: string) => [...secao(titulo).matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]).sort();
			igual(primeiraColuna('Motivos de recusa'), [...motivos].sort(), 'os motivos de recusa são os do bot');
			igual(primeiraColuna('As mudanças que o bot conta'), Object.keys(mod('filas/pedidos').SITUACOES).sort(), 'as situações também');
			igual(Object.keys(mudanca), Object.keys(site.mudancasDe[f.id].find((x) => x.atendente && x.canal)!), 'a mudança de exemplo tem os mesmos campos da que o bot manda');
			igual([mudanca.id.split('_')[0], mudanca.pedido_id], [f.site.mudanca, exemplo.pedido.id], 'com o começo do ID desta fila, e do mesmo pedido');
			const doDocumento = Object.fromEntries([...secao('Quando mandar').matchAll(/^\| `(\w+)` \| [^|]+ \| ([^|]+) \|$/gm)].map(([, tipo, lista]) => [tipo, [...lista.matchAll(/`(\w+)`/g)].map((m) => m[1])]));
			igual(Object.keys(doDocumento).sort(), ['CANCELLED', 'PAID', 'UPDATED'].map((x) => `${f.site.evento}_${x}`), 'os três eventos estão lá');
			for (const [tipo, aceitos] of Object.entries(doDocumento))
				for (const pagamento of ['pago', 'reembolso_parcial', 'reembolsado', 'cancelado', 'pago_apos_cancelar', 'pendente', 'constructor'])
					igual(typeof lerAviso(f, aviso(exemplo.cliente.discord_id, { tipo, pedido: { pagamento } })) === 'object', aceitos.includes(pagamento), `${tipo} com o pagamento "${pagamento}" é ${aceitos.includes(pagamento) ? 'aceito' : 'recusado'}, como no documento`);
			for (const rota of ['eventos/pegar', 'eventos/confirmar', 'saude', 'status']) ok(doc.includes(`/v1/bot/${f.id}/${rota}\``), `a rota ${rota} está lá`);
			// O código de exemplo assina como o módulo da loja, e a conta do documento fecha
			const { assinar, responderAssinado } = new Function(`${/```js\n([\s\S]*?)```/.exec(doc)![1]}; return { assinar, responderAssinado };`)();
			const conta = Object.fromEntries([...secao('As respostas também são assinadas').matchAll(/^\| (.+?) \| `(.+?)` \|$/gm)].map((m) => [m[1].replace(/`/g, ''), m[2]]));
			igual(await assinar(conta.segredo, conta['webhook-id'], conta['webhook-timestamp'], conta['corpo da resposta']), conta['webhook-signature'], 'a conta de exemplo da assinatura fecha');
			const { verificar } = await new Function('u', 'return import(u)')(pathToFileURL(path.join(SRC, 'pedidos', 'rdn-loja.mjs')).href);
			const resposta: Response = await responderAssinado(new Request('https://exemplo.dev', { headers: { 'webhook-id': 'x1' } }), conta.segredo, { id: 'x1', eventos: [] });
			igual(verificar(await resposta.text(), resposta.headers, conta.segredo).id, 'x1', 'a resposta feita com o código do documento passa na conferência');
		},
	};
}
