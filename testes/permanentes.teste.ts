/* As mensagens permanentes: o bot guarda uma cópia de cada painel e anúncio, e a restauração traz de volta o que falta, funcionando. */
import fs from 'node:fs';
import path from 'node:path';
import { ButtonStyle, ChannelType, MessageFlags } from 'discord.js';
import { tela } from './apoio/entregas';
import { DONO, SRC, ate, banco, botaoDe, botoesDe, canal, cargo, checarModal, clicar, client, comoJson, conferir, criarServidor, erroDoDiscord, escrever, esperar, idsDe, igual, membro, menusDe, novoId, ok, usuario } from './apoio/discord';

const mod = (m: string) => require(`${SRC}/${m}`);
const reg = mod('permanentes/registro');
const db = mod('permanentes/banco');
const { restaurarMensagens, oQueFalta } = mod('permanentes/restaurar');
const tickets = mod('tickets/dados');
const { restaurarBackup, retomarRestauracoes } = mod('backup/restaurar');
const { fazerBackup } = mod('backup/fazer');
const backup = mod('backup/dados');

// Os arquivos do Discord
const IMAGEM = Buffer.from('uma imagem de mentira, com o mesmo conteúdo dos dois lados');
let respostaDoCdn: () => Response = () => new Response(IMAGEM, { headers: { 'content-type': 'image/png' } });
let baixados = 0;
globalThis.fetch = (async (u: any) => {
	if (new URL(String(u)).hostname !== 'cdn.discordapp.com') throw new Error(`o teste tentou acessar ${u}`);
	baixados++;
	return respostaDoCdn();
}) as typeof fetch;

/** O canal existe faz tempo: a mensagem é mais nova que ele. */
const antigo = (c: any) => ((c.createdTimestamp = 1), c);
const doBot = (c: any) => c.mensagens.filter((m: any) => !m.webhookId);
const linhas = (g: any) => db.linhasDe(g.id);
const linhaDe = (g: any, nome: RegExp) => linhas(g).find((l: any) => nome.test(l.nome));
const porNome = (g: any, nome: string) => [...g.channels.cache.values()].filter((c: any) => c.name === nome) as any[];
const cuidar = (g: any, tudo = false) => reg.cuidarDasMensagens(g, { tudo });
const restaurar = (g: any, op: any = {}) => restaurarMensagens(g, { por: DONO, ...op });
async function apagarMensagem(g: any, c: any, id: string) {
	await c.messages.delete(id);
	reg.aoSumirMensagens(g, [id]);
	await esperar(15);
}
async function apagarCanal(g: any, c: any) {
	await c.delete();
	reg.aoSumirCanal(g, c.id);
}

interface Mundo {
	g: any;
	dono: any;
	cliente: any;
	c: Record<string, any>;
	painel: any;
	ticket: () => any;
	anuncio: any;
	regras: any;
}
/** Uma loja com um painel de ticket, um de pedir estoque, um sorteio e dois anúncios. */
async function montar(): Promise<Mundo> {
	const g = criarServidor(novoId(), 'Loja', DONO);
	cargo(g, novoId(), 'VIP', 5, 0n);
	const cliente = membro(g, usuario(novoId(), 'Cliente').id, []);
	const cat = canal(g, novoId(), 'Loja', ChannelType.GuildCategory, { posicao: 0 });
	const c: Record<string, any> = { cat };
	for (const [k, nome] of Object.entries({ anuncios: '📢・anúncios', regras: 'regras', abrir: 'abrir-ticket', estoque: 'pedir-estoque', sorteios: 'sorteios', conversa: 'conversa' })) c[k] = antigo(canal(g, novoId(), nome, ChannelType.GuildText, { parentId: cat.id }));
	const p = tickets.painelPadrao('p1', 'Suporte');
	p.canalId = c.abrir.id;
	tickets.salvarTickets(g.id, { ...tickets.lerTickets(g.id), paineis: [p] });
	const enviado = await mod('tickets/paineis').enviarPainel(g, 'p1');
	ok(enviado.nova, 'o painel de ticket é publicado', enviado);
	const { mensagensPublicadas } = mod('estoque/comando');
	await mensagensPublicadas.refazer(g, mod('estoque/dados').PRIMEIRO_PAINEL ?? mod('estoque/comando').lerConfig?.(g.id).paineis[0].id ?? 'principal', c.estoque.id);
	const id = `s${novoId().slice(-8)}`;
	banco.criarSorteio({ id, guildId: g.id, titulo: 'Nitro de presente', descricao: 'Boa sorte', ganhadoresQtd: 1, duracao: 3_600_000, cor: null, imagem: null, canalId: c.sorteios.id, cargosPermitidos: [], cargosDuplos: [], premio: null, status: 'ativo', participantes: { [cliente.id]: 1 }, mensagemId: null, terminaEm: Date.now() + 3_600_000, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: Date.now(), enviadoEm: Date.now(), encerradoEm: null });
	ok(!('erro' in (await mod('sorteios/sorteador').sorteiosPublicados.refazer(g, id))), 'o sorteio é publicado');
	const regras = await c.regras.send({ content: 'Leia as regras em <#' + c.regras.id + '>' });
	const anuncio = await c.anuncios.send({
		content: '',
		embeds: [{ title: 'Promoção de fim de ano', description: `**50%** em tudo! Dúvidas em <#${c.abrir.id}>. Regras: https://discord.com/channels/${g.id}/${c.regras.id}/${regras.id}`, color: 0x8b5cf6, image: { url: 'https://cdn.discordapp.com/attachments/1/2/promo.png?ex=1&hm=2' }, footer: { text: 'Loja de exemplo' }, fields: [{ name: 'Até', value: 'domingo', inline: true }] }],
		components: [{ type: 1, components: [{ type: 2, style: ButtonStyle.Link, label: 'Abrir o site', url: 'https://loja.exemplo' }] }],
		files: [{ name: 'promo.png' }],
	});
	reg.registrarPermanente(g, { canalId: c.regras.id, mensagemId: regras.id, nome: 'Regras' });
	reg.registrarPermanente(g, { canalId: c.anuncios.id, mensagemId: anuncio.id, nome: 'Anúncio: Promoção' });
	await cuidar(g);
	return { g, dono: g.members.cache.get(DONO), cliente, c, painel: p, ticket: () => tickets.lerTickets(g.id).paineis[0], anuncio, regras };
}

conferir(
	'Mensagens permanentes',
	async () => {
		db.abrir();
		reg._mudarEsperas(3);
		delete process.env.ANTHROPIC_API_KEY;

		// ---------- 1. O que fica guardado ----------
		{
			const { g, c, anuncio, ticket } = await montar();
			igual(linhas(g).map((l: any) => [l.modulo, l.tipo]).sort(), [['anuncios', 'anuncio'], ['anuncios', 'anuncio'], ['estoque', 'painel'], ['sorteios', 'painel'], ['tickets', 'painel']], 'cada painel entra sozinho, e os anúncios quando são enviados');
			const l = linhaDe(g, /Promoção/);
			igual([l.mensagem, l.original, l.canal, l.canalNome, l.categoria, l.situacao], [anuncio.id, anuncio.id, c.anuncios.id, '📢・anúncios', c.cat.id, 'no_ar'], 'guarda a mensagem, o canal, o nome dele e a categoria');
			const copia = JSON.parse(l.conteudo);
			igual([copia.embeds[0].title, copia.embeds[0].color, copia.embeds[0].fields, copia.embeds[0].image, copia.components[0].components[0].url], ['Promoção de fim de ano', 0x8b5cf6, [{ name: 'Até', value: 'domingo', inline: true }], { url: 'attachment://promo.png' }, 'https://loja.exemplo'], 'a embed inteira, a imagem e o botão');
			const [arquivo] = JSON.parse(l.arquivos);
			ok(arquivo.nome === 'promo.png' && fs.readFileSync(path.join(process.env.DATA_DIR!, 'permanentes', arquivo.guardado)).equals(IMAGEM), 'a imagem fica no disco: o endereço do Discord vence', l.arquivos);
			igual([linhaDe(g, /ticket/i).componentes, linhaDe(g, /ticket/i).arquivos, ticket().mensagemId], [1, '[]', linhaDe(g, /ticket/i).mensagem], 'o painel conta os botões, e não gasta disco: ele volta com os dados do módulo');

			// Nada mudou: nem leio os arquivos de novo
			const antes = baixados;
			await cuidar(g, true);
			igual(baixados, antes, 'conferir não baixa de novo o que não mudou');
			await c.anuncios.messages.edit(anuncio.id, { content: 'Texto novo' });
			reg.aoMudarMensagem({ id: anuncio.id, guild: g });
			db.mudarLinha(l.id, { copiada: Date.now() - 60_000 });
			await ate(() => JSON.parse(linhaDe(g, /Promoção/).conteudo).content === 'Texto novo');
			igual(JSON.parse(linhaDe(g, /Promoção/).conteudo).content, 'Texto novo', 'uma mensagem editada tem a cópia atualizada');

			// O que não é permanente não entra
			reg.aoMandarMensagem(await c.conversa.send({ content: 'uma resposta comum' }));
			await esperar(30);
			igual(linhas(g).length, 5, 'uma resposta comum do bot não vira permanente');
			const logs = antigo(canal(g, novoId(), 'logs', ChannelType.GuildText));
			mod('logs/dados').definirCanalPadrao(g, logs.id);
			const deTicket = antigo(canal(g, novoId(), 'ticket-1', ChannelType.GuildText));
			const d = tickets.lerTickets(g.id);
			d.abertos[deTicket.id] = { canalId: deTicket.id };
			tickets.salvarTickets(g.id, d);
			for (const x of [logs, deTicket]) reg.registrarPermanente(g, { canalId: x.id, mensagemId: (await x.send({ content: 'Pedido de um cliente' })).id });
			igual(linhas(g).length, 5, 'o que está num canal de registros ou num atendimento nunca é guardado');
			ok(!fs.readdirSync(path.join(process.env.DATA_DIR!, 'permanentes')).some((f) => f.startsWith('baixando')), 'não sobra arquivo pela metade');
		}

		// ---------- 2. Nada faltando: nada é publicado ----------
		{
			const { g, c } = await montar();
			const quantas = () => Object.values(c).map((x: any) => x.mensagens?.length);
			const antes = quantas();
			const r = await restaurar(g, { apagados: true });
			igual([r.mensagens, r.paineis, r.falhas, quantas()], [0, 0, [], antes], 'o que ainda está no canal não é publicado de novo');
		}

		// ---------- 3. Apagadas à mão ----------
		{
			const { g, c, cliente, ticket, anuncio } = await montar();
			const velho = ticket().mensagemId;
			await apagarMensagem(g, c.abrir, velho);
			await apagarMensagem(g, c.anuncios, anuncio.id);
			igual([linhaDe(g, /ticket/i).situacao, linhaDe(g, /Promoção/).situacao], ['apagada', 'apagada'], 'percebo que foram apagadas');
			igual([oQueFalta(g).paineis.length, oQueFalta(g).apagados.length], [1, 1], 'e sei o que falta');
			let r = await restaurar(g, { soRecriados: true, por: null });
			igual([r.paineis, r.mensagens, c.abrir.mensagens.length], [0, 0, 0], 'sozinho, o bot não publica o que alguém apagou de um canal que continua lá');

			r = await restaurar(g);
			igual([r.paineis, r.mensagens, r.componentes, r.falhas], [1, 0, 1, []], 'pedindo, o painel volta; o anúncio apagado à mão fica de fora');
			const novo = c.abrir.mensagens[0];
			ok(novo.id !== velho && ticket().mensagemId === novo.id && ticket().canalId === c.abrir.id, 'os tickets passam a usar a mensagem nova');
			igual([linhaDe(g, /ticket/i).mensagem, linhaDe(g, /ticket/i).original, linhaDe(g, /ticket/i).situacao], [novo.id, velho, 'no_ar'], 'o registro também, e lembra qual foi a primeira');
			igual(linhaDe(g, /ticket/i).copiada, null, 'a cópia dele é lida de novo na próxima volta');
			// O botão funciona
			const abrir = idsDe(novo.p).find((x: string) => x.startsWith('tkt:abrir:'))!;
			const clique = await clicar(g, 'botao', abrir, cliente, { channelId: c.abrir.id, mensagem: novo });
			await ate(() => Object.keys(tickets.lerTickets(g.id).abertos).length === 1);
			ok(Object.values(tickets.lerTickets(g.id).abertos).some((t: any) => t.donoId === cliente.id), 'o botão do painel restaurado abre um ticket de verdade', clique.texto);
			// E o módulo continua cuidando dela: atualizar edita, não duplica
			const edicoes = novo.editada ?? 0;
			await mod('tickets/paineis').enviarPainel(g, 'p1');
			igual([c.abrir.mensagens.length, novo.editada], [1, edicoes + 1], 'atualizar o painel edita a mensagem restaurada');
			igual((await restaurar(g)).paineis, 0, 'restaurar de novo não duplica');

			r = await restaurar(g, { apagados: true });
			const [m] = c.anuncios.mensagens;
			igual([r.mensagens, r.paineis, c.anuncios.mensagens.length], [1, 0, 1], 'com os apagados, o anúncio volta uma vez');
			igual([m.p.embeds[0].title, m.p.embeds[0].image.url, m.p.files[0].name, m.p.components[0].components[0].label], ['Promoção de fim de ano', 'https://cdn.discordapp.com/attachments/1/2/promo.png', 'promo.png', 'Abrir o site'], 'com a embed, a imagem e o botão de antes');
			ok(m.p.files[0].conteudo.equals(IMAGEM), 'a imagem é a mesma');
			igual(m.p.allowed_mentions?.parse, [], 'e ninguém é marcado de novo');
			igual(db.voltasDe(g.id).map((v: any) => [v.modulo, !!v.nova, v.por]), [['anuncios', true, DONO], ['tickets', true, DONO]], 'cada restauração fica registrada');

			// O módulo tirou o painel de propósito: sai do registro, e não volta
			const d = tickets.lerTickets(g.id);
			const p = d.paineis.pop();
			tickets.salvarTickets(g.id, d);
			await c.abrir.messages.delete(p.mensagemId);
			reg.aoSumirMensagens(g, [p.mensagemId]);
			await esperar(15);
			ok(!linhaDe(g, /ticket/i), 'um painel excluído pela equipe sai do registro');
			igual([(await restaurar(g, { apagados: true })).paineis, c.abrir.mensagens.length], [0, 0], 'e não volta');

			// Apagado à mão, e depois a equipe excluiu o painel: não há o que trazer, e isso não é uma falha
			tickets.salvarTickets(g.id, { ...tickets.lerTickets(g.id), paineis: [{ ...tickets.painelPadrao('p2', 'Outro'), canalId: c.abrir.id }] });
			await mod('tickets/paineis').enviarPainel(g, 'p2');
			await cuidar(g);
			await apagarMensagem(g, c.abrir, ticket().mensagemId);
			tickets.salvarTickets(g.id, { ...tickets.lerTickets(g.id), paineis: [] });
			r = await restaurar(g);
			igual([r.paineis, r.falhas, linhaDe(g, /Outro/), c.abrir.mensagens.length], [0, [], undefined, 0], 'um painel que o módulo não tem mais sai do registro sem virar falha');

			// Um módulo que já tinha esquecido a mensagem apagada também consegue de volta
			const { lerConfig } = mod('estoque/dados');
			const deEstoque = lerConfig(g.id).paineis[0];
			await apagarMensagem(g, c.estoque, deEstoque.mensagem.mensagemId);
			await mod('estoque/comando').atualizarMensagensDePedidos(g);
			igual(lerConfig(g.id).paineis[0].mensagem, null, 'o Pedir estoque percebeu sozinho que a mensagem sumiu');
			r = await restaurar(g);
			igual([r.paineis, lerConfig(g.id).paineis[0].mensagem?.mensagemId], [1, c.estoque.mensagens[0].id], 'e mesmo assim ela volta, com o número novo');
		}

		// ---------- 4. O canal foi apagado: a restauração do backup traz tudo ----------
		{
			const { g, c, cliente, ticket, dono, regras } = await montar();
			await fazerBackup(g, DONO);
			// Um canal feito depois do backup, com um anúncio nele
			const extra = antigo(canal(g, novoId(), 'novidades', ChannelType.GuildText, { parentId: c.cat.id, opcoes: { topic: 'Só novidades' } }));
			reg.registrarPermanente(g, { canalId: extra.id, mensagemId: (await extra.send({ content: 'Chegou produto novo' })).id });
			await cuidar(g);
			for (const x of [c.regras, c.abrir, c.anuncios, c.sorteios, extra]) await apagarCanal(g, x);
			igual(oQueFalta(g).perdidos.length, 3, 'as mensagens foram embora com os canais');
			const confirmar = await clicar(g, 'botao', `bkp:restaurar`, dono);
			ok(confirmar.ultimo, 'a tela Restaurar abre');
			const chave = menusDe(confirmar.ultimo)[0].options[0].value;
			const tela1 = await clicar(g, 'lista', 'bkp:escolher', dono, { values: [chave] });
			tela('Backup confirmar com mensagens', tela1.ultimo);
			ok(/\*\*2 painéis\*\* e \*\*3 anúncios\*\* que não estão nos canais/.test(tela1.texto), 'antes de confirmar, diz quantas mensagens voltam', tela1.texto);
			const r = await clicar(g, 'botao', `bkp:confirmar:${chave}`, dono);
			tela('Backup relatório', r.ultimo);
			const [novoAbrir, novoRegras, novoAnuncios, novoSorteios, novidades] = ['abrir-ticket', 'regras', '📢・anúncios', 'sorteios', 'novidades'].map((n) => porNome(g, n));
			igual([novoAbrir.length, novoRegras.length, novoAnuncios.length, novoSorteios.length, novidades.length], [1, 1, 1, 1, 1], 'os canais voltam, inclusive o que foi feito depois do backup');
			igual([novidades[0].parentId, novidades[0].topic, novidades[0].mensagens.map((m: any) => m.content)], [c.cat.id, 'Só novidades', ['Chegou produto novo']], 'esse volta como era, com a mensagem dele');
			igual([doBot(novoAbrir[0]).length, doBot(novoRegras[0]).length, doBot(novoAnuncios[0]).length, doBot(novoSorteios[0]).length], [1, 1, 1, 1], 'cada mensagem volta para o canal dela, uma vez');
			const numeros = (n: any) => BigInt(n[0].mensagens[0].id);
			ok([novoRegras, novoAnuncios, novidades].every((n) => [novoAbrir, novoSorteios].every((p) => numeros(n) < numeros(p))), 'primeiro as mensagens, depois os painéis');
			// Os links e as menções apontam para o que existe agora
			const [aviso] = novoAnuncios[0].mensagens;
			const novaRegra = novoRegras[0].mensagens[0];
			const texto = aviso.p.embeds[0].description;
			ok(texto.includes(`<#${novoAbrir[0].id}>`) && texto.includes(`/${novoRegras[0].id}/${novaRegra.id}`), 'o canal citado e o link para outra mensagem são os novos', texto);
			ok(!texto.includes(c.abrir.id) && !texto.includes(regras.id), 'nenhum endereço antigo sobra', texto);
			igual(novaRegra.content, `Leia as regras em <#${novoRegras[0].id}>`, 'inclusive o do próprio canal');
			// Os números novos em todo lugar
			igual([ticket().canalId, ticket().mensagemId], [novoAbrir[0].id, novoAbrir[0].mensagens[0].id], 'os tickets usam o canal e a mensagem novos');
			const [s] = banco.listarSorteios(g.id);
			igual([s.canalId, s.mensagemId, Object.keys(s.participantes)], [novoSorteios[0].id, novoSorteios[0].mensagens[0].id, [cliente.id]], 'o sorteio continua, com quem já participava');
			await clicar(g, 'botao', idsDe(novoAbrir[0].mensagens[0].p)[0], cliente, { channelId: novoAbrir[0].id, mensagem: novoAbrir[0].mensagens[0] });
			await ate(() => Object.keys(tickets.lerTickets(g.id).abertos).length === 1);
			igual(Object.keys(tickets.lerTickets(g.id).abertos).length, 1, 'e o botão do painel abre ticket');
			const outro = membro(g, usuario(novoId(), 'Outra').id, []);
			await clicar(g, 'botao', idsDe(novoSorteios[0].mensagens[0].p)[0], outro, { channelId: novoSorteios[0].id, mensagem: novoSorteios[0].mensagens[0] });
			ok(banco.listarSorteios(g.id)[0].participantes[outro.id], 'no sorteio restaurado dá para participar');
			// O relatório
			for (const parte of [/BACKUP RESTAURADO COM SUCESSO/, /Categorias restauradas: \*\*0\*\*/, /Canais restaurados: \*\*5\*\*/, /Mensagens restauradas: \*\*3\*\*/, /Painéis reconstruídos: \*\*2\*\*/, /Componentes reativados: \*\*[2-9]\*\*/, /Falhas encontradas: \*\*0\*\*/, /Status:\*\* Restauração concluída\./]) ok(parte.test(r.texto), `o relatório diz ${parte}`, r.texto);
			// De novo: nada em dobro
			const antes = [...g.channels.cache.values()].map((x: any) => x.mensagens.length);
			await clicar(g, 'botao', `bkp:confirmar:${chave}`, dono);
			igual([...g.channels.cache.values()].map((x: any) => x.mensagens.length), antes, 'restaurar outra vez não repete nada');
			await cuidar(g, true);
			ok(linhas(g).every((l: any) => l.situacao === 'no_ar' && l.copiada && !l.erro), 'as cópias passam a ser das mensagens novas');
		}
		{
			// O canal some e o bot recria sozinho: o painel vem junto
			const { g, c, ticket, anuncio, dono } = await montar();
			mod('backup/config').mudarConfigDoBackup(g.id, (x: any) => (x.automatico = true));
			await fazerBackup(g, DONO);
			await apagarMensagem(g, c.anuncios, anuncio.id);
			await apagarMensagem(g, c.estoque, c.estoque.mensagens[0].id);
			await apagarCanal(g, c.abrir);
			await mod('backup/monitor').cuidarDoServidor(g, false);
			const [novo] = porNome(g, 'abrir-ticket');
			igual([doBot(novo ?? { mensagens: [] }).length, ticket().mensagemId, c.anuncios.mensagens.length, c.estoque.mensagens.length], [1, novo?.mensagens[0]?.id, 0, 0], 'quando o bot recria um canal sozinho, o painel dele volta junto, e o que foi apagado à mão em outro canal não');
			// Pelo botão, com o que foi apagado à mão
			const chave = `${g.id}:${backup.lerBackup(g.id).n}`;
			const antes = await clicar(g, 'lista', 'bkp:escolher', dono, { values: [chave] });
			tela('Backup confirmar com apagados', antes.ultimo);
			ok(/1 anúncio apagado à mão fica de fora/.test(antes.texto) && botaoDe(antes.ultimo, `bkp:confirmar-msg:${chave}`)?.label === 'Restaurar com os apagados (1)', 'a confirmação conta o anúncio apagado à mão e deixa escolher', antes.texto);
			const r = await clicar(g, 'botao', `bkp:confirmar-msg:${chave}`, dono);
			igual([c.anuncios.mensagens.length, c.estoque.mensagens.length], [1, 1], 'com os apagados: o anúncio e o painel voltam');
			ok(/Mensagens restauradas: \*\*1\*\*/.test(r.texto) && /Painéis reconstruídos: \*\*1\*\*/.test(r.texto), 'e o relatório conta os dois', r.texto);
		}

		// ---------- 5. Falhas, e o bot que cai no meio ----------
		{
			const { g, c, ticket } = await montar();
			for (const x of [c.abrir, c.regras, c.anuncios]) await apagarMensagem(g, x, x.mensagens[0].id);
			c.abrir.falharEnvio = erroDoDiscord(50013, 403);
			let r = await restaurar(g, { apagados: true });
			igual([r.mensagens, r.paineis, r.falhas.map((f: any) => [f.canal, f.mensagem])], [2, 0, [['abrir-ticket', 'Painel de ticket: Suporte']]], 'uma que falha não segura as outras, e o relatório diz qual foi');
			ok(/permiss/i.test(r.falhas[0].motivo), 'com o motivo', r.falhas[0].motivo);
			delete c.abrir.falharEnvio;
			r = await restaurar(g, { apagados: true });
			igual([r.mensagens, r.paineis, r.falhas, c.abrir.mensagens.length, c.regras.mensagens.length], [0, 1, [], 1, 1], 'na próxima vez só a que faltou é publicada');

			// Mandei, e o bot caiu antes de anotar
			const [x] = [linhaDe(g, /Regras/)];
			await c.regras.messages.delete(x.mensagem);
			const [solta] = [await c.regras.send({ content: `Leia as regras em <#${c.regras.id}>` })];
			db.mudarLinha(x.id, { mandando: Date.now() - 1000 });
			r = await restaurar(g, { apagados: true });
			igual([r.mensagens, c.regras.mensagens.map((m: any) => m.id), linhaDe(g, /Regras/).mensagem], [1, [solta.id], solta.id], 'a mensagem que já tinha saído é aproveitada, sem mandar outra');
			const t = linhaDe(g, /ticket/i);
			const orfa = await c.abrir.send({ components: JSON.parse(comoJson(c.abrir.mensagens[0].p)), flags: MessageFlags.IsComponentsV2 });
			await c.abrir.messages.delete(t.mensagem);
			db.mudarLinha(t.id, { mandando: Date.now() - 1000 });
			await restaurar(g);
			igual([c.abrir.mensagens.length, c.abrir.mensagens[0].id === orfa.id, ticket().mensagemId], [1, false, c.abrir.mensagens[0].id], 'e um painel que ficou sem dono sai, para não haver dois');

			// Uma imagem que se perdeu
			const l = linhaDe(g, /Promoção/);
			fs.rmSync(path.join(process.env.DATA_DIR!, 'permanentes', JSON.parse(l.arquivos)[0].guardado));
			await apagarMensagem(g, c.anuncios, l.mensagem);
			r = await restaurar(g, { apagados: true });
			igual([r.mensagens, r.falhas.length, c.anuncios.mensagens[0].p.embeds[0].title, c.anuncios.mensagens[0].p.embeds[0].image], [1, 1, 'Promoção de fim de ano', undefined], 'sem a imagem, o texto volta do mesmo jeito');
			ok(/sem promo\.png/.test(r.falhas[0].motivo), 'e o relatório diz o que faltou', r.falhas[0].motivo);

			// O Discord fora do ar na hora de copiar: a cópia de antes continua
			const guardada = linhaDe(g, /Regras/).conteudo;
			c.regras.falharLeitura = erroDoDiscord(0, 503);
			await cuidar(g, true);
			igual([linhaDe(g, /Regras/).conteudo, linhaDe(g, /Regras/).situacao], [guardada, 'no_ar'], 'o Discord fora do ar não apaga a cópia nem marca como apagada');
			delete c.regras.falharLeitura;

			// O bot caiu no meio da restauração do backup, antes das mensagens
			await fazerBackup(g, DONO);
			await apagarCanal(g, c.abrir);
			await restaurarBackup(g, backup.lerBackup(g.id), { feedbacks: false, config: true, servidor: false, limparPadrao: false });
			const [abrir] = porNome(g, 'abrir-ticket');
			await abrir.messages.delete(abrir.mensagens[0].id);
			const relatorio = mod('backup/diario').relatorioVazio();
			mod('backup/diario').salvarDiario(g.id, { em: Date.now() - 5000, por: DONO, origem: g.id, versao: backup.lerBackup(g.id).n, backupDe: Date.now(), nome: 'Loja', opcoes: { feedbacks: false, config: true, servidor: false, limparPadrao: false }, tentativas: 1, feitas: ['antes', 'lugares', 'permissoes', 'alterados', 'config', 'webhooks', 'historico'], mapa: [], trocados: [], feedbacks: [], relatorio });
			await retomarRestauracoes(client);
			await ate(() => abrir.mensagens.length === 1);
			igual([abrir.mensagens.length, ticket().mensagemId], [1, abrir.mensagens[0]?.id], 'uma restauração interrompida continua dali e publica o que faltava');
		}

		// ---------- 6. Um servidor novo ----------
		{
			const { g, c } = await montar();
			await apagarMensagem(g, c.regras, c.regras.mensagens[0].id);
			await fazerBackup(g, DONO);
			const novo = criarServidor(novoId(), 'Loja nova', DONO, { criadoHa: 1000 });
			const r = await restaurarBackup(novo, backup.lerBackup(g.id), { feedbacks: false, config: true, servidor: true, limparPadrao: true });
			const la = (nome: string) => porNome(novo, nome)[0];
			igual([r.categorias, r.mensagens, r.paineis, r.falhas], [1, 1, 2, []], 'num servidor novo, vão os anúncios que estavam no ar e os painéis');
			igual([la('regras').mensagens.length, la('📢・anúncios').mensagens.length, la('abrir-ticket').mensagens.length, la('sorteios').mensagens.length], [0, 1, 1, 0], 'cada um no canal de mesmo nome; o que foi apagado à mão lá não vem, e o sorteio continua sendo do servidor dele');
			igual(tickets.lerTickets(novo.id).paineis[0].mensagemId, la('abrir-ticket').mensagens[0].id, 'e o painel de lá usa a mensagem de lá');
			ok(la('📢・anúncios').mensagens[0].p.embeds[0].description.includes(`<#${la('abrir-ticket').id}>`), 'os links são do servidor novo');
			igual([c.abrir.mensagens.length, tickets.lerTickets(g.id).paineis[0].mensagemId], [1, c.abrir.mensagens[0].id], 'o servidor de origem não muda');
			await restaurarMensagens(novo, { por: null, origem: g.id });
			igual([la('📢・anúncios').mensagens.length, la('abrir-ticket').mensagens.length], [1, 1], 'e nada vai em dobro');
		}

		// ---------- 7. Um sistema novo entra só declarando a mensagem dele ----------
		{
			const { g, c } = await montar();
			let guardado = await c.conversa.send({ content: 'Painel do sistema novo', components: [{ type: 1, components: [{ type: 2, style: ButtonStyle.Primary, label: 'Abrir', custom_id: 'painel:inicio' }, { type: 2, style: ButtonStyle.Primary, label: 'Sem dono', custom_id: 'naoexiste:x' }] }] });
			const trocas: any[] = [];
			mod('registro/registro').declararModulo({
				id: 'sistema_de_teste',
				nome: 'Sistema de teste',
				emoji: 'chat',
				ordem: 999,
				abrir: 'painel:inicio',
				logs: [],
				permanentes: {
					listar: (x: any) => (x.id === g.id ? [{ chave: 'unico', nome: 'Painel do sistema novo', tipo: 'painel', canalId: c.conversa.id, mensagemId: guardado.id }] : []),
					trocar: (_g: any, antiga: any, nova: any) => (trocas.push([antiga.mensagemId, nova]), (guardado = { id: nova.mensagemId })),
				},
			});
			await cuidar(g);
			const velho = guardado.id;
			await apagarMensagem(g, c.conversa, velho);
			const r = await restaurar(g);
			igual([r.paineis, c.conversa.mensagens.length, trocas], [1, 1, [[velho, { canalId: c.conversa.id, mensagemId: c.conversa.mensagens[0].id }]]], 'o painel dele volta da cópia, e ele recebe o número novo');
			igual([r.componentes, r.falhas.map((f: any) => f.motivo)], [1, ['há botões que ninguém responde (naoexiste)']], 'a conferência conta os botões que respondem e avisa dos que não têm quem responda');
			mod('registro/registro').moduloDeclarado('sistema_de_teste').permanentes = undefined;
		}

		// ---------- 8. As telas ----------
		{
			const { g, c, dono, cliente, ticket } = await montar();
			await apagarMensagem(g, c.abrir, ticket().mensagemId);
			await apagarMensagem(g, c.anuncios, c.anuncios.mensagens[0].id);
			const inicio = await clicar(g, 'botao', 'bkp:inicio', dono);
			tela('Backup início', inicio.ultimo);
			ok(botaoDe(inicio.ultimo, 'bkp:mensagens') && /1 painel não está no canal/.test(inicio.texto), 'o Backup avisa do painel que falta e leva às mensagens', inicio.texto);
			let r = await clicar(g, 'botao', 'bkp:mensagens', dono);
			tela('Backup mensagens', r.ultimo);
			ok(/Faltando:\*\* 1 painel e 1 anúncio/.test(r.texto) && botaoDe(r.ultimo, 'bkp:msg-paineis').label === 'Reconstruir painéis (1)', 'a tela conta o que falta', r.texto);
			r = await clicar(g, 'botao', 'bkp:mensagens', cliente);
			ok(!/Mensagens permanentes/.test(r.texto) && /permiss/i.test(r.texto), 'quem não cuida do servidor não abre', r.texto);
			await clicar(g, 'botao', 'bkp:msg-tudo', cliente);
			igual(c.abrir.mensagens.length, 0, 'nem restaura');

			const id = String(linhaDe(g, /Promoção/).id);
			r = await clicar(g, 'lista', 'bkp:msg-ver', dono, { values: [id] });
			tela('Backup uma mensagem', r.ultimo);
			ok(/apagada/.test(r.texto) && /📢・anúncios|<#/.test(r.texto) && botaoDe(r.ultimo, `bkp:msg-publicar:${id}`), 'o detalhe de uma mensagem', r.texto);
			r = await clicar(g, 'botao', `bkp:msg-publicar:${id}`, dono);
			igual([c.anuncios.mensagens.length, c.abrir.mensagens.length], [1, 0], 'Publicar de novo traz só aquela');
			ok(/Publiquei 0 painéis e 1 anúncio/.test(r.texto), 'e conta', r.texto);
			await clicar(g, 'botao', `bkp:msg-publicar:${id}`, dono);
			igual(c.anuncios.mensagens.length, 1, 'tocar duas vezes não publica duas');
			r = await clicar(g, 'botao', 'bkp:msg-paineis', dono);
			igual(c.abrir.mensagens.length, 1, 'Reconstruir painéis traz o painel');
			tela('Backup mensagens tudo certo', r.ultimo);
			ok(/Faltando:\*\* nada/.test(r.texto) && botaoDe(r.ultimo, 'bkp:msg-paineis').disabled, 'e não falta mais nada', r.texto);
			r = await clicar(g, 'botao', 'bkp:msg-conferir', dono);
			ok(/Conferi todas/.test(r.texto), 'Conferir agora', r.texto);

			// Guardar uma mensagem que já existia
			r = await clicar(g, 'botao', 'bkp:msg-guardar', dono);
			checarModal('guardar uma mensagem', r.modal);
			const guardar = async (m: any, nome = '') => (await clicar(g, 'modal', 'bkp:msg-guardar-modal', dono, { campos: { link: m.url ?? m, nome } })).texto;
			const simples = await c.conversa.send({ content: 'Horário de atendimento: das 9h às 18h' });
			ok(/Guardada/.test(await guardar(simples, 'Horário')) && linhaDe(g, /^Horário$/), 'uma mensagem do bot entra no registro');
			ok(/já está guardada/.test(await guardar(simples)), 'uma vez só');
			const deCliente = await escrever(c.conversa, cliente, 'oi', { semEvento: true });
			ok(/só guardo as mensagens que eu enviei/i.test(await guardar(deCliente?.url ?? `https://discord.com/channels/${g.id}/${c.conversa.id}/${c.conversa.mensagens.at(-1).id}`)), 'a de outra pessoa, não');
			const comBotao = await c.conversa.send({ content: 'Pedido', components: [{ type: 1, components: [{ type: 2, style: ButtonStyle.Primary, label: 'Entregar', custom_id: 'tkt:x' }] }] });
			ok(/tem botões de um sistema/.test(await guardar(comBotao)), 'um cartão com botões do bot, não');
			ok(/não é o link/.test(await guardar('https://discord.com/channels/1/2/3')), 'nem a de outro servidor');
			const logs = antigo(canal(g, novoId(), 'logs', ChannelType.GuildText));
			mod('logs/dados').definirCanalPadrao(g, logs.id);
			ok(/registros \(logs\)/.test(await guardar(await logs.send({ content: 'Venda de R$ 10' }))), 'nem a de um canal de registros');
			const linha = linhaDe(g, /^Horário$/);
			r = await clicar(g, 'botao', `bkp:msg-tirar:${linha.id}`, dono);
			ok(!linhaDe(g, /^Horário$/) && c.conversa.mensagens.some((m: any) => m.id === simples.id), 'Tirar do registro não mexe na mensagem');

			// Muitas mensagens: páginas, e o limite por servidor
			for (let k = 0; k < 60; k++) db.criarLinha({ guild: g.id, modulo: 'anuncios', chave: `x${k}`, nome: `Aviso com um nome bem comprido para ocupar a tela inteira, número ${k}`, tipo: 'anuncio', livre: 1, mensagem: novoId(), canal: c.conversa.id, criada: k + 1 });
			r = await clicar(g, 'botao', 'bkp:mensagens', dono);
			tela('Backup mensagens cheia', r.ultimo);
			const proxima = botoesDe(r.ultimo).find((b: any) => b.label === 'Próxima página').custom_id;
			const segunda = await clicar(g, 'botao', proxima, dono);
			ok(/Página 2 de 3/.test(segunda.texto) && menusDe(segunda.ultimo)[0].options.length === 25, 'as próximas ficam em páginas', segunda.texto.slice(-200));
			for (let k = 60; k < reg.MAX_LIVRES + 20; k++) db.criarLinha({ guild: g.id, modulo: 'anuncios', chave: `x${k}`, nome: `Aviso ${k}`, tipo: 'anuncio', livre: 1, mensagem: novoId(), canal: c.conversa.id, criada: k + 1 });
			reg.sincronizar(g);
			igual([linhas(g).filter((l: any) => l.livre).length, !!linhas(g).find((l: any) => l.chave === 'x0')], [reg.MAX_LIVRES, false], 'passou do limite, a mais antiga dá lugar');
			
		}

		// ---------- 9. Os anúncios de antes deste registro ----------
		{
			const g = criarServidor(novoId(), 'Loja antiga', DONO);
			const avisos = antigo(canal(g, novoId(), 'avisos', ChannelType.GuildText));
			const logs = antigo(canal(g, novoId(), 'logs', ChannelType.GuildText));
			mod('logs/dados').definirCanalPadrao(g, logs.id);
			const velho = await avisos.send({ content: 'Um comunicado de antes' });
			const { registrarEvento, _filasVazias } = mod('logs/registrar');
			for (const url of [velho.url, (await logs.send({ content: 'um registro' })).url]) await registrarEvento(g, 'anuncios.enviado', { linhas: [['Mensagem', url]] });
			await _filasVazias();
			await cuidar(g);
			igual(linhas(g).map((l: any) => [l.mensagem, l.nome, JSON.parse(l.conteudo).content]), [[velho.id, 'Anúncio em #avisos', 'Um comunicado de antes']], 'o histórico conta quais anúncios já tinham sido enviados, e eles entram (o do canal de registros, não)');
			db.apagarLinha(linhas(g)[0].id);
			await cuidar(g);
			igual(linhas(g).length, 0, 'isso acontece uma vez só: o que a equipe tirou do registro não volta para ele');
			const errado = { ...g, channels: null };
			igual(reg.registrarPermanente(errado, { canalId: avisos.id, mensagemId: novoId() }), null, 'um problema ao guardar nunca vira um erro de quem enviou');
		}

		{
			// Apagada antes de eu ter uma cópia: não aparece como algo que dá para trazer, nem vira falha
			const { g, c, dono } = await montar();
			const some = await c.conversa.send({ content: 'já foi' });
			db.criarLinha({ guild: g.id, modulo: 'anuncios', chave: 'x', nome: 'Post de antes', tipo: 'anuncio', livre: 1, mensagem: some.id, canal: c.conversa.id, criada: 1 });
			await c.conversa.messages.delete(some.id);
			await cuidar(g, true);
			igual([linhaDe(g, /Post de antes/).situacao, oQueFalta(g).apagados.length], ['apagada', 0], 'uma apagada antes da primeira cópia não conta como algo a trazer');
			ok(!/Post de antes/.test((await clicar(g, 'botao', 'bkp:mensagens', dono)).texto), 'nem aparece na lista');
			const r = await restaurar(g, { apagados: true });
			igual([r.mensagens, r.paineis, r.falhas], [0, 0, []], 'nem vira uma falha na restauração');
			db.mudarLinha(linhaDe(g, /ticket/i).id, { conteudo: null, copiada: null });
			await apagarMensagem(g, c.abrir, c.abrir.mensagens[0].id);
			igual([oQueFalta(g).paineis.length, (await restaurar(g)).paineis, c.abrir.mensagens.length], [1, 1, 1], 'mas um painel sem cópia volta: o módulo dele sabe refazer');
		}

		// ---------- 10. A cópia, peça por peça ----------
		{
			const { comIdsNovos, semArquivos, semIcones, guardarArquivos, limparArquivos } = mod('permanentes/copia');
			const [a, b, x, y] = ['811111111111111111', '822222222222222222', '911111111111111111', '922222222222222222'];
			const trocas = new Map([[a, x], [b, y]]);
			const c = comIdsNovos({ content: `<#${a}> <@&${b}> https://discord.com/channels/1${a.slice(1)}/${a}/${b}`, embeds: [], components: [{ type: 2, custom_id: a, label: 'x' }], flags: 0 }, trocas);
			ok(c.content.startsWith(`<#${x}> <@&${y}> `) && c.content.endsWith(`/${x}/${y}`), 'canais, cargos e links de mensagens recebem os números novos', c.content);
			igual(c.components[0].custom_id, a, 'o código de um botão nunca muda: é ele que faz o botão funcionar');

			const foto = (nome: string) => ({ media: { url: `attachment://${nome}` } });
			const v2 = { content: '', embeds: [{ title: 'T', thumbnail: { url: 'attachment://perdida.png' }, image: { url: 'attachment://boa.png' } }], components: [{ type: 17, components: [{ type: 12, items: [foto('perdida.png'), foto('boa.png')] }, { type: 12, items: [foto('perdida.png')] }, { type: 9, components: [{ type: 10, content: 'texto do lado' }], accessory: { type: 11, ...foto('perdida.png') } }, { type: 13, file: { url: 'attachment://perdida.png' } }] }], flags: 0 };
			const sem = semArquivos(v2, new Set(['perdida.png']));
			igual(sem.components, [{ type: 17, components: [{ type: 12, items: [foto('boa.png')] }, { type: 10, content: 'texto do lado' }] }], 'só o que se perdeu sai: a outra foto e o texto do lado ficam');
			igual(sem.embeds, [{ title: 'T', image: { url: 'attachment://boa.png' } }], 'e na embed também');
			const botao = { type: 2, style: 1, custom_id: 'a:b', label: 'Abrir', emoji: { id: '1', name: 'x' } };
			igual(semIcones({ content: '', embeds: [], components: [{ type: 1, components: [botao] }], flags: 0 }).components[0].components[0].emoji, undefined, 'um ícone que o Discord não aceita mais não impede a mensagem de voltar');

			const pasta = path.join(process.env.DATA_DIR!, 'permanentes');
			const [g1, g2] = await guardarArquivos([1, 2].map((n) => ({ link: `https://cdn.discordapp.com/attachments/${n}/1/foto.png`, nome: 'foto.png', tipo: 'image/png', tamanho: 1 })));
			igual(g1.guardado, g2.guardado, 'a mesma imagem em duas mensagens ocupa o lugar de uma');
			respostaDoCdn = () => new Response('sumiu', { status: 404 });
			igual((await guardarArquivos([{ link: 'https://cdn.discordapp.com/attachments/1/1/x.png', nome: 'x.png', tipo: 'image/png', tamanho: 1 }]))[0].guardado, null, 'um arquivo que não existe mais fica anotado como perdido');
			respostaDoCdn = () => new Response('caiu', { status: 503 });
			ok(await guardarArquivos([{ link: 'https://cdn.discordapp.com/attachments/1/1/x.png', nome: 'x.png', tipo: 'image/png', tamanho: 1 }]).then(() => false, () => true), 'o Discord fora do ar: a cópia espera a próxima vez');
			respostaDoCdn = () => new Response(IMAGEM, { headers: { 'content-type': 'image/png' } });
			fs.writeFileSync(path.join(pasta, 'velho.png'), 'x');
			fs.writeFileSync(path.join(pasta, 'novo.png'), 'x');
			fs.utimesSync(path.join(pasta, 'velho.png'), 1, 1);
			fs.utimesSync(path.join(pasta, g1.guardado), 1, 1);
			limparArquivos(new Set([g1.guardado]));
			igual([fs.existsSync(path.join(pasta, 'velho.png')), fs.existsSync(path.join(pasta, 'novo.png')), fs.existsSync(path.join(pasta, g1.guardado))], [false, true, true], 'a limpeza tira só o que ninguém usa');
		}

		// ---------- 11. Sem o banco das mensagens ----------
		{
			const { g, c, ticket } = await montar();
			db.fechar();
			await c.abrir.messages.delete(ticket().mensagemId);
			const r = await restaurar(g);
			igual([r.paineis, ticket().mensagemId], [1, c.abrir.mensagens[0]?.id], 'sem o registro, os painéis que os módulos sabem refazer continuam voltando');
			db.abrir();
		}
	},
	{ errosEsperados: /Mensagens permanentes|não consegui|restaur/i },
);
