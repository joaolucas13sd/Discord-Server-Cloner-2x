/* As três filas de entrega juntas: uma busca só, o mesmo número em todas, um site que ainda não conhece os impulsos e a publicação da entrega deles. */
import { PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { ChannelType, HORA, MINUTO, andar, cl, site } from './apoio/site';
import { canal, client, comoJson, conferir, dms, igual, novoId, ok, textos } from './apoio/discord';
import * as D from './apoio/decoracoes';
import { apagarDeVerdade, tela } from './apoio/entregas';
import { calma, lojaCom, mod } from './apoio/filas';
import * as I from './apoio/impulsos';
import * as N from './apoio/nitro';

const FILAS = [N.NITRO, D.DECORACOES, I.IMPULSOS];
const { situacaoDoSite } = mod('filas/site');
const { quantosNaSaida } = mod('filas/pedidos');
const voltas = () => Promise.all([N.volta(), D.volta(), I.volta()]);

conferir('as três filas juntas', async () => {
	const { g, pessoas } = await lojaCom(FILAS, '840000000000000002');
	const { admin, entregador, cliente } = pessoas;
	apagarDeVerdade();

	// ---------- A mesma compra nas três ----------
	const id = 'ord_ffff000100004000800000000000000a';
	N.comprar(cliente.id, { pedido: { id } });
	D.comprar(cliente.id, { pedido: { id } });
	I.comprar(cliente.id, { pedido: { id } });
	await voltas();
	igual(site.pedidas.filter((p) => p.rota === 'nitro/eventos/pegar').at(-1)!.dados.filas, ['discord_nitro', 'profile_decoration', 'discord_boost'], 'uma busca só, com as três');
	igual([N, D, I].map((f) => f.canalDe(g, id)?.parent.name), ['📂 FILA DE ESPERA', '🎨 DECORAÇÕES DE PERFIL', '🚀 IMPULSOS DISCORD'], 'cada pedido na categoria da fila dele');
	igual(new Set([N, D, I].map((f) => f.canalDe(g, id).id)).size, 3, 'em três canais');
	await cl(g, 'botao', `ipl:iniciar:${id}`, entregador, { efemera: true });
	await calma();
	igual([N, D, I].map((f) => f.ver(g, id).situacao), ['aguardando', 'aguardando', 'em_entrega'], 'iniciar os impulsos não mexe nas outras');
	igual([site.mudancasDe.nitro, site.mudancasDe.decoracoes, site.mudancasDe.impulsos].map((l) => l.at(-1)!.situacao), ['aguardando', 'aguardando', 'em_entrega'], 'nem no site');

	// Iniciar também não existe por fora nas outras filas para quem não entrega
	ok(/só os entregadores autorizados/i.test((await cl(g, 'botao', `ntr:iniciar:${id}`, cliente, { efemera: true })).texto) && N.ver(g, id).situacao === 'aguardando', 'um botão inventado não abre nada');

	// ---------- As filas de entrega, numa tela só ----------
	const juntas = await cl(g, 'botao', 'painel:ir:filas', admin);
	tela('Três filas', juntas.ultimo);
	ok(['Discord Nitro', 'Decorações de Perfil', 'Impulsos Discord'].every((t) => textos(juntas.ultimo).includes(`${t} · `)), 'a tela das filas mostra as três', textos(juntas.ultimo));

	// ---------- O site que ainda não conhece os impulsos ----------
	site.semImpulsos = true;
	const [preso, nitro, decoracao] = [I.comprar(cliente.id), N.comprar(cliente.id), D.comprar(cliente.id)];
	await voltas();
	igual([I.ver(g, preso), !!N.canalDe(g, nitro), !!D.canalDe(g, decoracao)], [null, true, true], 'as outras duas seguem iguais');
	ok(/o site ainda não manda os pedidos de/.test(situacaoDoSite(I.IMPULSOS, g.id).texto) && [N.NITRO, D.DECORACOES].every((f) => /^lido /.test(situacaoDoSite(f, g.id).texto)), 'e só a dos impulsos diz o que falta', situacaoDoSite(I.IMPULSOS, g.id).texto);
	await cl(g, 'modal', `ipl:motivo:problema:${id}`, entregador, { efemera: true, campos: { onde: ['outro'], motivo: 'sem resposta' } });
	await calma();
	igual([I.ver(g, id).motivo, quantosNaSaida(I.IMPULSOS, g.id)], ['sem resposta', 1], 'uma mudança dos impulsos espera aqui, e "Outro" não vai no motivo');
	site.semImpulsos = false;
	andar(11 * MINUTO);
	await voltas();
	andar(MINUTO);
	await voltas();
	igual([!!I.canalDe(g, preso), quantosNaSaida(I.IMPULSOS, g.id), site.mudancasDe.impulsos.some((m) => m.pedido_id === id && m.situacao === 'problema')], [true, 0, true], 'quando o site passa a conhecer, chega tudo');

	// Uma fila com erro não para as outras
	site.quebraCom = 'impulsos';
	const passa = N.comprar(cliente.id);
	await voltas();
	ok(!!N.canalDe(g, passa), 'um erro só nos impulsos não para o Nitro');
	site.quebraCom = '';
	andar(HORA);
	await voltas();

	// ---------- A entrega publicada ----------
	const forum = canal(g, novoId(), '✅・pedidos-entregues', ChannelType.GuildForum);
	g.members.me.roles.botRole.permissions = new PermissionsBitField(g.members.me.roles.botRole.permissions.bitfield | P.SendMessagesInThreads | P.CreatePublicThreads);
	await cl(g, 'botao', 'ent:sozinho', admin, { efemera: true });
	const topico = forum.posts.find((x: any) => x.name === '🚀・impulsos-entregues');
	const antes = topico.mensagens.length;
	for (let k = 0; k < 2; k++) await cl(g, 'botao', `ipl:entregue-sim:${preso}`, entregador, { efemera: true });
	await calma();
	await mod('entregues/motor').rodadaDasEntregas(client);
	await calma();
	const publicadas = topico.mensagens.slice(antes).map((m: any) => m.p ?? m);
	igual(publicadas.length, 1, 'a entrega é publicada uma vez, no tópico dela');
	const t = textos(publicadas[0]);
	tela('Impulsos publicados', publicadas[0]);
	ok(/IMPULSOS DISCORD ENTREGUES/.test(t) && /14 impulsos/.test(t) && t.includes(`<@${cliente.id}>`), 'com o cliente e a quantidade', t);
	ok(!/discord\.gg|exemplo\.com/.test(comoJson(publicadas[0])), 'sem o convite nem o e-mail', t);
	const dm = dms.map((d: any) => comoJson(d.p ?? d.mensagem ?? d)).filter((x: string) => /impulsos/i.test(x));
	igual([dm.length, dm.some((x: string) => x.includes('discord.gg/exemplo'))], [1, false], 'e o cliente recebe uma DM');
	igual(mod('entregues/registro').entregaSalva(g.id, 'impulsos', preso).quantidade, 14, 'o registro guarda a quantidade');
});
