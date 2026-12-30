/* Nitro e Decorações na Central de entregas: a captura de tela obrigatória, o banner, a publicação, a DM do pedido manual e quem pode o quê. */
import { ChannelType, HORA, andar, est, site } from './apoio/site';
import { botaoDe, botoesDe, canal, checarModal, client, comoJson, conferir, dms, foraDoAr, idsDe, igual, novoId, ok, textos } from './apoio/discord';
import { calma, lojaCom, mod, pode } from './apoio/filas';
import * as dec from './apoio/decoracoes';
import * as nit from './apoio/nitro';
import { png } from './apoio/imagem';
import { apagarDeVerdade, cl, tela } from './apoio/entregas';

const PRINT = dec.capturas['certa.png'], OUTRO_PRINT = dec.capturas['outra.png'];
Object.assign(dec.capturas, { 'mentira.png': Buffer.from('isto não é uma imagem '.repeat(20)), 'pagina.png': Buffer.from(`<html>${'x'.repeat(300)}</html>`) });
const buscar = globalThis.fetch;
/** O avatar de quem compra. */
globalThis.fetch = (async (u: any, init: any) => {
	const { hostname, pathname } = new URL(String(u));
	return hostname === 'cdn.discordapp.com' && !(pathname.split('/').at(-1)! in dec.capturas) ? new Response(new Uint8Array(png(pathname)), { headers: { 'content-type': 'image/png' } }) : buscar(u, init);
}) as any;

conferir('entregas das filas', async () => {
	const s = await lojaCom([nit.NITRO, dec.DECORACOES], '770000000000000082');
	const { g, pessoas, registros } = s;
	const { admin, gerente, entregador, outroEntregador, cliente, outroCliente } = pessoas;
	apagarDeVerdade();
	const volta = async () => (await calma(), await mod('entregues/motor').rodadaDasEntregas(client), await calma());
	const E = (f: string, id: string) => mod('entregues/registro').entregaSalva(g.id, f, id);
	const toque = (id: string, quem: any, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const enviar = (id: string, quem: any, nome: string, size?: number) => dec.mandarCaptura(g, id, quem, nome, size);
	const confirmarProva = (x: any) => idsDe(x.ultimo).find((b) => b.startsWith('dcr:prova-sim:'))!;

	// ---------- Decoração: não termina sem a captura, com a Central desligada também ----------
	const d1 = dec.comprar(cliente.id);
	await dec.volta();
	{
		let x = await toque(`dcr:entregue:${d1}`, entregador);
		checarModal('Comprovar a entrega', x.modal);
		ok(JSON.stringify(x.modal).includes('"custom_id":"arquivo"') && !x.ultimo, 'Já foi Entregue abre o envio da captura');
		x = await cl(g, 'lista', `dcr:mudar:${d1}`, entregador, { efemera: true, values: ['entregue'] });
		ok(!!x.modal, 'pelo menu também');
		x = await toque(`dcr:entregue-sim:${d1}`, entregador);
		ok(!!x.modal && dec.ver(g, d1).situacao !== 'entregue', 'e o botão antigo de confirmar não pula a etapa');
		for (const [nome, motivo, size] of [['mentira.png', /não é uma imagem/], ['pagina.png', /não é uma imagem/], ['certa.png', /passa de 8 MB/, 9 * 1024 * 1024]] as const) {
			x = await enviar(d1, entregador, nome, size);
			ok(motivo.test(textos(x.ultimo)) && !confirmarProva(x), `${nome}: ${motivo}`, textos(x.ultimo));
		}
		tela('Captura recusada', x.ultimo);
		ok(/nenhuma imagem/i.test(textos((await cl(g, 'modal', `dcr:prova:${d1}`, entregador, { efemera: true, campos: {} })).ultimo)), 'sem arquivo não segue');
		const direto = mod('filas/acoes').mudar(dec.DECORACOES, g, d1, 'entregue', admin);
		ok(/captura de tela/.test(direto) && dec.ver(g, d1).situacao !== 'entregue', 'nem um administrador, por outro caminho');
		x = await toque(`dcr:prova:${d1}`, outroCliente);
		ok(!x.modal && /só os entregadores/i.test(x.texto), 'quem não entrega não envia captura');
		ok(!(await enviar(d1, outroCliente, 'certa.png')).ultimo?.files, 'nem pelo formulário');

		// A prévia, trocar e confirmar
		x = await enviar(d1, entregador, 'certa.png');
		tela('Prévia da captura', x.ultimo);
		const velha = confirmarProva(x);
		ok(/captura de tela/.test(mod('filas/acoes').mudar(dec.DECORACOES, g, d1, 'entregue', admin)), 'enviada e ainda não confirmada: não vale');
		ok(!!velha && Buffer.compare(x.ultimo.files[0].attachment, PRINT) === 0 && dec.ver(g, d1).situacao !== 'entregue', 'mostra a imagem enviada, e ainda não entrega');
		ok(!!(await toque(`dcr:prova:${d1}`, entregador)).modal, 'Trocar imagem abre o envio de novo');
		x = await enviar(d1, entregador, 'outra.png');
		const nova = confirmarProva(x);
		ok(velha !== nova && /foi trocada/.test(textos((await toque(velha, entregador)).ultimo)) && dec.ver(g, d1).situacao !== 'entregue', 'a captura antiga não vale mais');
		x = await toque(`dcr:ver:${d1}`, entregador);
		igual(x.ultimo.attachments, [], 'Ainda não tira a imagem da tela');
		x = await toque(`dcr:entregue:${d1}`, entregador);
		ok(!x.modal && confirmarProva(x) === nova, 'a captura já enviada volta como prévia');
		x = await toque(nova, entregador);
		await volta();
		igual([dec.ver(g, d1).situacao, dec.ver(g, d1).entregador], ['entregue', entregador.id], 'confirmada: o pedido fica entregue no nome de quem confirmou');
		const e = E('decoracoes', d1);
		igual([e.publicacao, e.origem, e.quem, e.pessoa, e.usuario, e.dm], ['nao', 'manual', entregador.id, cliente.id, 'lorena', 'nao'], 'com a Central desligada, só o registro, com a origem manual');
		ok(Buffer.compare(mod('entregues/provas').lerProva(e.prova), OUTRO_PRINT) === 0, 'e a captura fica guardada com ele');
		igual(dms.length, 0, 'sem DM');
	}

	// ---------- Ligar a Central ----------
	const forum = canal(g, novoId(), '✅・pedidos-entregues', ChannelType.GuildForum);
	{
		let x = await toque('ent:sozinho', gerente);
		ok(!mod('entregues/dados').lerConfig(g.id).ativo, 'quem cuida de uma fila não liga a Central');
		x = await toque('ent:sozinho', admin);
		ok(/me dar permissão/.test(textos(x.ultimo)), 'sem a permissão de escrever nos tópicos, diz qual falta', textos(x.ultimo));
		const { PermissionFlagsBits: P } = require('discord.js');
		g.members.me.roles.botRole.permissions = new (require('discord.js').PermissionsBitField)(g.members.me.roles.botRole.permissions.bitfield | P.SendMessagesInThreads | P.CreatePublicThreads);
		x = await toque('ent:sozinho', admin);
		tela('Central ligada, com as filas', x.ultimo);
		igual([forum.posts.length, mod('entregues/dados').lerConfig(g.id).ativo], [7, true], 'agora sim');
	}
	const saiu = (c: string): any[] => g.channels.cache.get(mod('entregues/dados').lerConfig(g.id).destinos[c]).mensagens.slice(1);
	igual([saiu('decoracoes').length, E('decoracoes', d1).publicacao], [0, 'nao'], 'o que foi entregue antes não é publicado sozinho');
	{
		const x = await toque(`ent:publicar:${E('decoracoes', d1).chave}`, admin);
		ok(/Publicada/.test(textos(x.ultimo)) && saiu('decoracoes').length === 1, 'mas dá para publicar depois, pelo registro', textos(x.ultimo));
	}

	// ---------- Decoração publicada ----------
	const d2 = dec.comprar(outroCliente.id);
	await dec.volta();
	{
		let x = await enviar(d2, entregador, 'certa.png');
		x = await toque(confirmarProva(x), entregador);
		await volta();
		const m = saiu('decoracoes').at(-1);
		tela('Publicação da Decoração', m.p);
		const t = textos(m.p);
		for (const parte of ['DECORAÇÃO DE PERFIL ENTREGUE!', `A decoração de perfil de <@${outroCliente.id}> foi entregue com sucesso!`, 'Cliente:', 'Produto:', `#${d2}`, 'Entregador:', `<@${entregador.id}>`, 'Data:', 'Entregue']) ok(t.includes(parte), `a publicação tem: ${parte}`, t);
		ok(Buffer.compare(m.p.files[0].attachment, PRINT) === 0, 'com a captura anexada');
		igual(botoesDe(m.p).map((b) => [b.label, b.url]), [['Comprar também', 'https://www.reidosnitros.com.br/product/1786937484424577648129901144/114412']], 'e o botão da decoração');
		igual(m.p.allowedMentions, { parse: [], users: [outroCliente.id] }, 'marca só o cliente');
		igual(dms.length, 1, 'uma DM');
		tela('DM da entrega', dms[0].p);
		ok(dms[0].para === outroCliente.id && /Seu pedido foi entregue!/.test(textos(dms[0].p)) && textos(dms[0].p).includes(`Olá, <@${outroCliente.id}>!`) && /Obrigado por escolher a \*\*Rei dos Nitros\*\*/.test(textos(dms[0].p)), 'para quem comprou, com o texto combinado', textos(dms[0].p));
		igual((await registros()).filter((r) => r.includes(d2) && /Entrega confirmada/i.test(r)).length, 1, 'um registro só de quem entregou: o da fila');
		// A captura sumiu do disco antes de publicar: não sai uma entrega sem a imagem
		const R = mod('entregues/registro');
		const sem = R.registrarEntrega({ guild: g.id, categoria: 'decoracoes', pedido: 'sem-captura', origem: 'manual', produto: 'Decoração', prova: 'sumiu.png' }).entrega;
		const quantas = saiu('decoracoes').length;
		ok(!(await mod('entregues/motor').publicar(g, sem.chave)).ok && E('decoracoes', 'sem-captura').publicacao === 'falhou' && saiu('decoracoes').length === quantas, 'sem a captura, a decoração não é publicada');
		// De novo
		await toque(`dcr:entregue:${d2}`, outroEntregador);
		await toque(confirmarProva(x) ?? `dcr:prova-sim:${d2}:x`, outroEntregador);
		andar(HORA);
		await dec.volta();
		await volta();
		igual([saiu('decoracoes').length, dms.length, E('decoracoes', d2).quem], [2, 1, entregador.id], 'nada se repete');
		x = await toque(`ent:prova:${E('decoracoes', d2).chave}`, entregador);
		ok(Buffer.compare(x.respostas.at(-1).files[0].attachment, PRINT) === 0, 'a captura pode ser consultada depois');
		ok(!(await toque(`ent:prova:${E('decoracoes', d2).chave}`, outroEntregador)).respostas.length, 'por quem entregou ou administra');
	}

	// ---------- Nitro ----------
	const n1 = nit.comprar(cliente.id);
	await nit.volta();
	{
		let x = await toque(`ntr:entregue:${n1}`, entregador);
		tela('Confirmar o Nitro', x.ultimo);
		ok(!x.modal && !saiu('nitro').length, 'o Nitro pede só a confirmação');
		await toque(`ntr:entregue-sim:${n1}`, entregador);
		await volta();
		const m = saiu('nitro')[0];
		tela('Publicação do Nitro', m.p);
		ok(textos(m.p).includes(`<@${cliente.id}>`) && textos(m.p).includes(n1) && m.p.files[0].attachment.length > 20_000, 'com o banner e o cliente marcado', textos(m.p));
		igual(botoesDe(m.p).map((b) => b.url), ['https://www.reidosnitros.com.br/product/17869366917313457345291232032892/114392'], 'e o botão do Nitro');
		igual([dms.length, dms.at(-1)!.para], [2, cliente.id], 'e a DM');
		x = await toque(`ent:entrega:${E('nitro', n1).chave}`, admin);
		tela('Registro do Nitro', x.ultimo);
	}
	{
		// Sem Discord conectado: sai o banner sem avatar, e a entrega não para
		const id = nit.comprar(null);
		await nit.volta();
		await toque(`ntr:entregue-sim:${id}`, entregador);
		await volta();
		const m = saiu('nitro').at(-1);
		tela('Nitro sem Discord', m.p);
		ok(textos(m.p).includes(id) && !/Lorena/.test(comoJson(m.p)) && m.p.files.length === 1, 'sem Discord: sem o nome civil, com o banner', textos(m.p));
		igual([m.p.allowedMentions.users, dms.length], [[], 2], 'ninguém é marcado, e não há DM');
	}
	{
		// DM fechada
		const id = nit.comprar(outroCliente.id);
		await nit.volta();
		est.fechada.add(outroCliente.id);
		await toque(`ntr:entregue-sim:${id}`, outroEntregador);
		await volta();
		const e = E('nitro', id);
		igual([nit.ver(g, id).situacao, e.situacao, e.publicacao, e.dm], ['entregue', 'entregue', 'publicada', 'falhou'], 'a DM fechada não desfaz a entrega');
		ok((await registros()).some((r) => r.includes(id) && /DM/.test(r)), 'e fica nos registros');
		est.fechada.clear();
		await toque(`ent:avisar:${e.chave}`, admin);
		await volta();
		igual(E('nitro', id).dm, 'enviada', 'a equipe manda de novo pelo registro');
	}
	{
		// O pedido volta para a fila: a publicação sai, e a entrega nova publica outra vez
		const antes = saiu('nitro').length;
		await cl(g, 'lista', `ntr:mudar:${n1}`, entregador, { efemera: true, values: ['aguardando'] });
		await volta();
		igual([nit.ver(g, n1).situacao, saiu('nitro').length], ['entregue', antes], 'um entregador não reabre');
		await cl(g, 'lista', `ntr:mudar:${n1}`, gerente, { efemera: true, values: ['aguardando'] });
		await volta();
		igual([E('nitro', n1).situacao, saiu('nitro').length], ['desfeita', antes - 1], 'quem cuida da fila reabre: a publicação sai');
		await toque(`ntr:entregue-sim:${n1}`, entregador);
		await volta();
		igual([E('nitro', n1).situacao, saiu('nitro').length], ['entregue', antes], 'e volta quando for entregue');
	}

	// ---------- O bot cai antes de publicar ----------
	{
		const topico = g.channels.cache.get(mod('entregues/dados').lerConfig(g.id).destinos.nitro);
		const antes = saiu('nitro').length;
		const id = nit.comprar(cliente.id);
		await nit.volta();
		topico.falharEnvio = foraDoAr();
		await toque(`ntr:entregue-sim:${id}`, entregador);
		await volta();
		igual([E('nitro', id).publicacao, saiu('nitro').length, nit.ver(g, id).situacao], ['falta', antes, 'entregue'], 'o Discord não respondeu: não conta como publicada');
		mod('entregues/motor').pararEntregues();
		topico.falharEnvio = null;
		andar(HORA);
		mod('entregues/motor').iniciarEntregues(client);
		await volta();
		igual([E('nitro', id).publicacao, saiu('nitro').length], ['publicada', antes + 1], 'depois de reiniciar, publica uma vez');
	}

	// ---------- O entregador da Central atende as filas ----------
	{
		mod('filas/dados').mudarConfig(nit.NITRO, g.id, (c: any) => void (c.entregadores = []));
		mod('entregues/dados').mudarConfig(g.id, (c: any) => void (c.entregadores = [s.cargos.entregador.id]));
		const id = nit.comprar(cliente.id);
		await nit.volta();
		ok(pode(nit.canalDe(g, id), entregador, 'ViewChannel', 'SendMessages').every(Boolean), 'o cargo escolhido na Central vê o canal do pedido');
		ok(!/só os entregadores/i.test((await toque(`ntr:ver:${id}`, entregador)).texto), 'e usa os botões');
		const x = await toque('ent:inicio', entregador);
		tela('Início do entregador', x.ultimo);
		ok(!!botaoDe(x.ultimo, 'ent:minhas:0') && !botaoDe(x.ultimo, 'ent:ligar'), 'a tela dele não tem os ajustes');
	}

	// ---------- Ajustes de um produto ----------
	{
		let x = await cl(g, 'lista', 'ent:categoria', admin, { efemera: true, values: ['nitro'] });
		tela('Ajustes do Nitro', x.ultimo);
		const antes = saiu('nitro').length;
		x = await toque('ent:testar:nitro', admin);
		ok(/Mandei um exemplo/.test(textos(x.ultimo)) && saiu('nitro').length === antes + 1 && /só um teste/i.test(textos(saiu('nitro').at(-1).p)), 'o teste publica um exemplo que diz que é teste', textos(x.ultimo));
		tela('Exemplo do Nitro', saiu('nitro').at(-1).p);
		for (const c of ['robux', 'gamepass', 'roleta', 'raspadinha', 'decoracoes']) {
			await toque(`ent:testar:${c}`, admin);
			tela(`Exemplo ${c}`, saiu(c).at(-1).p);
		}
		x = await cl(g, 'modal', 'ent:link:nitro', admin, { efemera: true, campos: { link: 'http://sem-s.exemplo' } });
		ok(/https:\/\//.test(textos(x.ultimo)) && !mod('entregues/dados').lerConfig(g.id).links.nitro, 'só aceita link https');
		await cl(g, 'modal', 'ent:link:nitro', admin, { efemera: true, campos: { link: 'https://www.reidosnitros.com.br/nitro' } });
		await toque('ent:testar:nitro', admin);
		igual(botoesDe(saiu('nitro').at(-1).p)[0].url, 'https://www.reidosnitros.com.br/nitro', 'o link trocado vale na próxima');
		const id = nit.comprar(cliente.id);
		await nit.volta();
		await toque('ent:dm:nitro', admin);
		const quantas = dms.length;
		await toque(`ntr:entregue-sim:${id}`, entregador);
		await volta();
		igual([dms.length, E('nitro', id).publicacao], [quantas, 'publicada'], 'com a DM desligada, só publica');
	}
	ok(site.mudancasDe.nitro.length > 0 && site.assinaturaRuim === 0, 'o site continua sendo avisado');
	mod('entregues/motor').pararEntregues();
	for (const f of [nit.NITRO, dec.DECORACOES]) mod('filas/rodada').pararFila(f);
}, { errosEsperados: /não publiquei/ });
