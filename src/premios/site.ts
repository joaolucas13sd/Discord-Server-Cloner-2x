import type { Client, Guild } from 'discord.js';
import { receberDaFila, type ItemDaFila } from '../site/fila';
import { eventoDaFalha, guardarFalha, reconhecerCompra, resgatarNaPagina, tirarFalha, type Acontecimento } from './regras';
import { premios } from './banco';
import { postarPremios, registrar, registrarFalha, servidorDosPremios } from './canal';
import { NOME_DO_PRODUTO, ehTipo, finalDoCodigo, lerCodigo, type TipoDePremio } from './formatos';

/**
 * O que o site manda pela fila do Worker (tools/worker-pedidos):
 *   resgate   o cliente raspou ou girou e disse para onde vai o prêmio (vem do navegador: nunca confirma
 *             uma compra, só junta o contato a ela)
 *   premio    uma compra confirmada, assinada pelo servidor do site com SEGREDO_SITE
 * O que não dá para tratar fica guardado em Falhas, para reprocessar.
 */

type Evento = Pick<ItemDaFila, 'id' | 'tipo' | 'em' | 'dados'>;

const textoDe = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const inteiroDe = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);

/** Trata um evento. Devolve o motivo se não deu (null = tratado, ou já era). */
export function tratarEvento(guild: Guild | null, ev: Evento): string | null {
	const { dados } = ev;
	const tipo = ehTipo(dados.produto as string) ? (dados.produto as TipoDePremio) : null;
	if (!tipo) return 'o evento não diz se é Raspadinha Pix ou Roleta Robux';
	if (!premios().config.ativo) return 'o reconhecimento de prêmios estava desligado';
	const codigo = lerCodigo(textoDe(dados.codigo, 60) ?? '');
	const nome = textoDe(dados.nome, 80);
	const contato = textoDe(dados.contato, 80);
	const valorDoSite = inteiroDe(dados.valor_premio);
	let acontecimentos: Acontecimento[] = [];

	if (ev.tipo === 'resgate') {
		if (!codigo || !contato) return 'o resgate veio sem o código ou sem o contato';
		const r = resgatarNaPagina({ id: ev.id, tipo, codigo, nome, contato, valorDoSite, em: ev.em });
		if (r && 'falha' in r) return r.falha;
		acontecimentos = r?.acontecimentos ?? [];
	} else {
		const pedidoId = textoDe(dados.pedido, 80);
		if (!pedidoId || !/^[\w-]+$/.test(pedidoId)) return 'a compra veio sem um ID de pedido válido';
		const data = Date.parse(textoDe(dados.data, 40) ?? '');
		const r = reconhecerCompra({ id: `site:${ev.id}`, origem: 'site', tipo, pedidoId, nome, contato, pago: inteiroDe(dados.valor_pago), compradoEm: Number.isFinite(data) ? Math.min(data, ev.em) : ev.em, codigo, valorDoSite });
		acontecimentos = r?.acontecimentos ?? [];
	}
	registrar(guild, acontecimentos);
	return null;
}

let ultimaDaPagina = 0;
function receber(client: Client<true>, item: ItemDaFila) {
	const guild = servidorDosPremios(client);
	const motivo = tratarEvento(guild, item);
	if (!motivo) return;
	const tipo = ehTipo(item.dados.produto as string) ? (item.dados.produto as TipoDePremio) : 'pix';
	guardarFalha(item.id, tipo, item.tipo === 'resgate', motivo, { id: item.id, tipo: item.tipo, em: item.em, dados: item.dados });
	// Qualquer um pode digitar códigos errados na página: um registro a cada 10 minutos basta (todos ficam em Falhas)
	if (item.tipo === 'resgate') {
		if (Date.now() - ultimaDaPagina < 10 * 60_000) return;
		ultimaDaPagina = Date.now();
	}
	const codigo = lerCodigo(textoDe(item.dados.codigo, 60) ?? '');
	registrarFalha(guild, motivo, tipo, [
		['Evento', `${item.tipo === 'resgate' ? 'resgate na página' : 'compra enviada pelo site'} · ${NOME_DO_PRODUTO[tipo]}`],
		['Código', codigo && `final ${finalDoCodigo(codigo)}`],
		['O que fazer', 'Prêmios → Falhas: reprocessar ou dispensar'],
	]);
}

/** Tenta de novo um evento que falhou. null = deu certo (e ele sai da lista). */
export function reprocessarFalha(guild: Guild, id: string): string | null {
	const f = premios().falhas.find((x) => x.id === id);
	if (!f) return null;
	const ev = eventoDaFalha(f) as Evento | null;
	if (!ev) return 'não consigo mais abrir os dados desse evento (a chave do cofre mudou)';
	const motivo = tratarEvento(guild, ev);
	if (motivo) guardarFalha(id, f.tipo, f.daPagina, motivo, ev);
	else tirarFalha(id);
	return motivo;
}

for (const tipo of ['resgate', 'premio']) {
	receberDaFila(tipo, {
		ligado: () => premios().config.ativo,
		guardar: (guild, item) => receber(guild.client, item),
		async depois(guild) {
			const daqui = servidorDosPremios(guild.client);
			if (daqui && premios().premios.some((p) => p.aviso === 'novo' && p.avisarEm <= Date.now())) await postarPremios(daqui);
		},
	});
}
