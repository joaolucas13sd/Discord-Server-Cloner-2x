import type { Client } from 'discord.js';
import { conexaoDoSite } from '../../site/fila';
import { explicarErro } from '../../util/validacao';
import { contaDe } from '../contas';
import { credenciais } from '../dados';
import { ErroDoLogin } from '../oauth';
import { conferirIdentidade, explicarLogin, type Desfecho } from '../sessoes';
import { atualizarPagina, problemaFixoDoWorker, type PaginaDoSite, type Retorno } from '../site';
import { explicarPedido, responderAutorizacao } from './autorizacao';
import { nomeDoPrincipal } from './comum';
import { estaBanida, lerReserva, principais, semReserva } from './dados';
import { linkDoConvite } from './mensagens';
import { continuaChegando, conviteParaQuemPediu } from './motor';

/**
 * A página de contingência do site: para quem perdeu a DM, ou não tem mais nenhum servidor em comum comigo. Só fica
 * aberta durante uma migração (e depois dela, se o principal não voltou). Entrar por ela é autorizar na hora: a página
 * diz isso antes do botão. Só serve para quem já tinha a conta verificada.
 */

/** Os servidores que a página atende agora. */
const atendidos = (client: Client): string[] => principais().filter((id) => lerReserva(id).pagina && continuaChegando(client, id));

export function conteudoDaPagina(client: Client<true>): PaginaDoSite['contingencia'] {
	const [primeiro] = atendidos(client);
	const cred = credenciais(client.user.id);
	if (!primeiro || !cred) return null;
	const nome = nomeDoPrincipal(client, primeiro);
	return {
		client_id: cred.clientId,
		titulo: `${nome.slice(0, 60)}: estamos em outro endereço`,
		texto: 'A loja continua funcionando no servidor reserva do Discord.\n\nEntre com a sua conta do Discord para receber o seu convite. Ele é para quem já tinha a conta verificada no servidor principal, e só você decide entrar.',
	};
}

/** O que a página mostra agora, como foi mandado da última vez (null = ainda não mandei nada). */
let mandada: string | null = null;
let aberta = false;
let depoisDe = 0;
export const paginaAberta = () => aberta;
export const _esquecerPagina = () => ((mandada = null), (aberta = false), (depoisDe = 0));

/** O nome da loja e a página de contingência, como estão agora. */
export async function publicarPagina(client: Client<true>, nome: string): Promise<void> {
	const contingencia = conteudoDaPagina(client);
	await atualizarPagina({ nome, contingencia });
	mandada = JSON.stringify(contingencia);
	aberta = !!contingencia;
}
/** Abre e fecha a página conforme a migração. Só fala com o site quando algo muda. */
export async function sincronizarPagina(client: Client<true>, agora = Date.now()): Promise<void> {
	const configurados = principais();
	// Quem nunca escolheu um servidor reserva nunca abriu a página: não há o que fechar
	if (!conexaoDoSite() || problemaFixoDoWorker() || (mandada === null && !configurados.length && !semReserva().length) || agora < depoisDe) return;
	const conteudo = conteudoDaPagina(client);
	if (JSON.stringify(conteudo) === mandada) return;
	try {
		await publicarPagina(client, nomeDoPrincipal(client, atendidos(client)[0] ?? configurados[0] ?? ''));
	} catch (e) {
		// Um Worker antigo não tem esta página: não insisto a cada volta
		depoisDe = agora + (conteudo ? 1 : 10) * 60_000;
		if (conteudo) console.warn('Auth: não consegui abrir a página de contingência:', explicarErro(e));
	}
}

/** Alguém entrou com o Discord pela página. */
export async function entrarPelaPagina(client: Client<true>, r: Retorno): Promise<Desfecho> {
	const nao = (titulo: string, texto: string): Desfecho => ({ certo: false, titulo, texto });
	if ('erro' in r.dados) return nao(r.dados.erro === 'negado' ? 'Você cancelou' : 'O Discord não confirmou o login', 'Nada mudou na sua conta, e nenhum convite foi criado.');
	const cred = credenciais(client.user.id);
	const abertos = atendidos(client);
	if (!cred || !abertos.length) return nao('Nenhuma mudança de servidor agora', 'O servidor principal está funcionando, ou a equipe ainda não começou a mudança (ou fez uma pausa). Se o servidor sumiu, tente de novo mais tarde.');
	let quem;
	try {
		quem = await conferirIdentidade(cred, r.dados.codigo, r.dados.verificador ?? null);
	} catch (e) {
		if (!(e instanceof ErroDoLogin)) throw e;
		const { titulo, paraAPessoa } = explicarLogin(e);
		return nao(titulo, `Não consegui confirmar a sua conta: ${paraAPessoa}. Volte à página e tente de novo.`);
	}
	const dela = abertos.filter((id) => {
		const conta = contaDe(id, quem.id);
		return !!conta && conta.situacao !== 'desvinculada';
	});
	const principal = dela.find((id) => !estaBanida(id, quem.id));
	if (!principal && dela.length) return nao('Esta conta não recebe o convite', explicarPedido(client, dela[0], { recusa: 'banida' }));
	if (!principal) return nao('Esta conta não estava verificada', `A conta ${quem.nome} não tinha a verificação do servidor principal, e por isso não posso criar um convite para ela aqui. Se você usa outra conta, entre com ela. Se não, fale com a loja pelo site.`);
	responderAutorizacao(client, principal, quem.id, true, { origem: 'pagina' });
	const pedido = await conviteParaQuemPediu(client, principal, quem.id);
	const texto = explicarPedido(client, principal, pedido);
	if (!('convite' in pedido)) return { certo: pedido.recusa === 'ja_esta', titulo: pedido.recusa === 'ja_esta' ? 'Você já está lá' : 'Ainda não deu', texto };
	return { certo: true, titulo: 'O seu convite está pronto', texto: `Ele é só para você, serve para uma entrada e vale por 7 dias. Toque no botão e confirme no Discord.`, link: linkDoConvite(pedido.convite.codigo), rotulo: 'Entrar no servidor' };
}
