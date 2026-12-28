import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { servidorDosPedidos } from '../pedidos/dados';
import { numeroValido, txt } from '../pedidos/evento';
import { dataDe, idDoSite, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';
import { problema, transacao } from './banco';
import { MAX_ROBUX, centavosDe, imagemDe, userIdDe, viaDe } from './campos';
import { anotarEvento, guardarDoSite, type CompraLida, type ContaLida } from './compras';
import { DIA, avisoInicial, lerConfig } from './dados';

/**
 * O aviso robux.purchase.approved do site, com todas as contas do Roblox da compra, pela conexão assinada dos Pedidos do site.
 * As respostas também vêm assinadas. O contrato está em docs/robux-site.md.
 */

const TIPO = 'robux.purchase.approved';
const MAX_CONTAS = 25;
type Recusa = 'tipo_invalido' | 'formato' | 'pedido_invalido' | 'pagamento_invalido' | 'data_invalida' | 'valor_invalido' | 'discord_invalido' | 'contas_invalidas';
type Recebida = CompraLida & { evento: string };

const vazio = (v: unknown) => v === null || v === undefined || v === '';
/** O que veio precisa servir; o que não veio fica sem. */
const estraga = (v: unknown, lido: unknown) => !vazio(v) && lido === null;

function lerConta(o: Objeto): ContaLida | Recusa {
	const userId = userIdDe(o.user_id);
	const usuario = txt(o.usuario, 40);
	const numero = numeroValido(o.numero) ? o.numero : null;
	if (estraga(o.user_id, userId) || estraga(o.numero, numero) || !(userId || usuario)) return 'contas_invalidas';
	const robux = Number.isInteger(o.robux) && (o.robux as number) > 0 && (o.robux as number) <= MAX_ROBUX ? (o.robux as number) : null;
	const valor = centavosDe(o.valor_centavos);
	if (!robux || estraga(o.valor_centavos, valor)) return 'valor_invalido';
	// Uma imagem que não serve não segura o aviso: procuro a skin na API do Roblox. E o perfil_url nem é lido
	return { numero, usuario, userId, exibicao: txt(o.nome_de_exibicao, 40), avatar: imagemDe(o.avatar_url), rosto: imagemDe(o.headshot_url), robux, valor, produto: null };
}

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAviso(e: Objeto): Recebida | Recusa {
	if (e.tipo !== TIPO) return 'tipo_invalido';
	const [pedido, cliente] = [e.pedido, e.cliente].map(objeto);
	const lista = objetos(e.contas);
	if (!Object.keys(pedido).length || !Array.isArray(e.contas) || lista.length !== e.contas.length || (!vazio(e.cliente) && cliente !== e.cliente)) return 'formato';
	const id = idDoSite(pedido.id);
	const numero = numeroValido(pedido.numero) ? pedido.numero : null;
	if (!id || estraga(pedido.numero, numero)) return 'pedido_invalido';
	if (pedido.pagamento !== 'pago') return 'pagamento_invalido';
	const aprovado = dataDe(pedido.aprovado_em);
	if (!aprovado || aprovado > Date.now() + DIA) return 'data_invalida';
	const total = centavosDe(pedido.total_centavos);
	const moeda = vazio(pedido.moeda) ? 'BRL' : pedido.moeda;
	if (estraga(pedido.total_centavos, total) || typeof moeda !== 'string' || !/^[A-Z]{3}$/.test(moeda)) return 'valor_invalido';
	const pessoa = pessoaDe(cliente.discord_id);
	if (estraga(cliente.discord_id, pessoa)) return 'discord_invalido';
	if (!lista.length || lista.length > MAX_CONTAS) return 'contas_invalidas';
	const contas = lista.map(lerConta);
	const ruim = contas.find((c) => typeof c === 'string');
	if (ruim) return ruim as Recusa;
	return { evento: String(e.id), id, numero, cliente: txt(cliente.nome, 80), pessoa, total, moeda, metodo: txt(pedido.metodo, 40), via: viaDe(txt(pedido.metodo_entrega, 40)), aprovado, teste: e.teste === true, contas: contas as ContaLida[] };
}

const leitor = criarLeitorDeAvisos<Recebida>({
	rota: 'robux',
	evento: 'robux.integracao',
	nome: '💎 Compras de Robux',
	respostaAssinada: true,
	ritmo: { avisos: 10_000 },
	// Antes de ligar, ou sem o banco, os avisos esperam no site
	pronta: (guildId) => lerConfig(guildId).desde !== null && !problema(),
	ler(e) {
		const lido = lerAviso(e);
		// A recusa também fica anotada, para a equipe achar o pedido
		if (typeof lido === 'string') anotarEvento(servidorDosPedidos()!, String(e.id), txt(e.tipo, 60) ?? 'sem tipo', idDoSite(objeto(e.pedido).id), 'recusada', lido);
		return lido;
	},
	guardar: ({ id: guild }, lista) =>
		transacao(() => {
			for (const c of lista) anotarEvento(guild, c.evento, TIPO, c.id, guardarDoSite(guild, c, avisoInicial(guild, c.aprovado)));
		}),
});
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda o aviso completo. Uso os Pedidos do site, e confiro de novo a cada 10 minutos');
