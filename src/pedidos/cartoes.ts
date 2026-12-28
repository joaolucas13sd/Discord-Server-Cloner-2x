import type { Guild } from 'discord.js';
import { cartaoDepois, cartaoPronto, cartoesParaRefazer, esquecerCartao, type CartaoSalvo } from '../entregues/registro';
import { buscarCanal, esperaDaTentativa, recusado, sumiu } from '../util/discord';
import { explicarErro } from '../util/validacao';
import type { ConexaoDaLoja } from './api';
import { mensagemDoEvento, skinDoEvento } from './canal';
import { conexaoDosPedidos } from './dados';
import type { Evento, Pedido } from './evento';
import { daLoja } from './status';

/** Os cartões da compra e do resultado acompanham o pedido: quando o status muda, a mesma mensagem mostra o de agora. */

interface DoCartao {
	em: number;
	substitui: string | null;
	vez: number;
	variar: boolean;
}

/** A chave Pix não fica no banco: a que está na própria mensagem continua nela. */
function chaveDaMensagem(componentes: unknown): string | null {
	const achado = /Chave Pix:\*\* `([^`]+)`/.exec(textosDe(componentes).join('\n'));
	return achado?.[1] ?? null;
}
function textosDe(v: unknown): string[] {
	if (Array.isArray(v)) return v.flatMap(textosDe);
	if (!v || typeof v !== 'object') return [];
	return Object.entries(v).flatMap(([k, x]) => (k === 'content' && typeof x === 'string' ? [x] : textosDe(x)));
}

async function refazer(guild: Guild, c: CartaoSalvo, pedido: Pedido): Promise<void> {
	const canal = await buscarCanal(guild, c.canal);
	if (!canal?.isTextBased() || canal.isThread() || canal.isVoiceBased()) return void esquecerCartao(c);
	const d = JSON.parse(c.dados) as DoCartao;
	try {
		const antiga = pedido.categoria === 'raspadinha' ? await canal.messages.fetch(c.mensagem) : null;
		const e: Evento = { id: '', tipo: c.tipo, em: d.em, teste: false, substitui: d.substitui, chavePix: antiga && chaveDaMensagem(antiga.components.map((x) => x.toJSON())), pedido };
		const { skin, files } = await skinDoEvento(guild, canal, e);
		await canal.messages.edit(c.mensagem, { ...mensagemDoEvento(e, { vez: d.vez, variar: d.variar, skin }), files, attachments: [] });
		cartaoPronto(c);
	} catch (x) {
		if (!sumiu(x) && !recusado(x)) throw x;
		esquecerCartao(c);
	}
}

export async function refazerCartoes(guild: Guild): Promise<void> {
	const conexao: ConexaoDaLoja | null = conexaoDosPedidos();
	const lista = cartoesParaRefazer(guild.id);
	if (!conexao || !lista.length) return;
	const lidos = new Map<string, Pedido | null>();
	for (const c of lista) {
		try {
			// O pedido como está agora: o aviso que chegou pode ser velho
			if (!lidos.has(c.pedido)) lidos.set(c.pedido, await daLoja(conexao, c.pedido));
			const p = lidos.get(c.pedido);
			if (p) await refazer(guild, c, p);
			else esquecerCartao(c);
		} catch (e) {
			cartaoDepois(c, Date.now() + esperaDaTentativa(c.vezes + 1));
			console.warn(`Pedidos da loja: um cartão do pedido ${c.pedido} fica para a próxima volta: ${explicarErro(e)}`);
		}
	}
}
