/* Leilões: painel, lances, dou-lhe, fim, DMs, tópico e regras. */
import fs from 'node:fs';
import { ChannelType, MessageFlags, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botoesDe, campoDoModal, campos, camposDoModal, canal, cargo, checagens, checarModal, checarPainel, clicar, client, criarServidor, dms, esperar, falhas, idsDe, igual, membro, mensagem, novoId, ok, textos, topico, usuarios } from './apoio/discord';

const R = SRC;
const efemera = (r: any) => {
	const p = r.respostas.at(-1) ?? r.atualizacoes.at(-1);
	return !!p && (Number(p.flags) & MessageFlags.Ephemeral) !== 0;
};
const { PNG } = require('pngjs');
function pngDeCor(rgb: number[], lado = 32): Buffer {
	const png = new PNG({ width: lado, height: lado });
	for (let i = 0; i < png.data.length; i += 4) {
		png.data[i] = rgb[0];
		png.data[i + 1] = rgb[1];
		png.data[i + 2] = rgb[2];
		png.data[i + 3] = 255;
	}
	return PNG.sync.write(png);
}
const pedidosDeImagem: string[] = [];
globalThis.fetch = (async (url: any) => {
	const u = String(url);
	pedidosDeImagem.push(u);
	if (u.startsWith('https://cdn.discordapp.com/attachments/')) return new Response(pngDeCor([200, 30, 30]), { headers: { 'content-type': 'image/png' } });
	throw new Error(`fetch inesperado: ${u}`);
}) as any;

const avisosNoConsole: string[] = [];
const avisoOriginal = console.warn;
console.warn = (...a: any[]) => {
	avisosNoConsole.push(a.map(String).join(' '));
	avisoOriginal(...a);
};

(async () => {
	const emojis = require(`${SRC}/emojis`);
	const dados = require(`${SRC}/leilao/dados`);
	const leiloeiro = require(`${SRC}/leilao/leiloeiro`);
	const painelMod = require(`${SRC}/painel/painel`);
	const temaMensagens = require(`${SRC}/tema/mensagens`);
	// Os ícones como emojis do aplicativo (numa API de mentira), para os painéis usarem
	let idEmoji = 300000000000000000n;
	const remotos: any[] = [];
	await emojis.sincronizarIcones(
		{
			get: async () => ({ items: remotos.map((e) => ({ ...e })) }),
			post: async (_r: string, { body }: any) => {
				const e = { id: String(idEmoji++), name: body.name, animated: false };
				remotos.push(e);
				return e;
			},
			delete: async () => {},
		},
		BOT_ID,
	);
	ok(/^<:\w+:\d+>$/.test(emojis.icone('martelo')) && /^<:\w+:\d+>$/.test(emojis.icone('lance')) && /^<:\w+:\d+>$/.test(emojis.icone('historico')), 'ícones novos prontos');
	const trofeu = emojis.icone('trofeu');

	// ---------- Valores e tempo ----------
	console.log('Valores e tempo');
	const valores: [string, number | null][] = [
		['10', 1000],
		['10,5', 1050],
		['R$ 1.234,56', 123456],
		['1234.56', 123456],
		['1.000', 100000],
		['0,50', 50],
		['1,234.56', 123456],
		['1.5', 150],
		['1 000,00', 100000],
		['abc', null],
		['1,2,3', null],
		['10,555', null],
		['1,500', null],
		['2,000', null],
		[',50', null],
		['12.34.56', null],
		['-5', null],
	];
	for (const [t, e] of valores) igual(dados.lerValor(t), e, `lerValor("${t}")`);
	const tempos: [string, number | null][] = [
		['30 minutos', 1_800_000],
		['2h', 7_200_000],
		['1h30', 5_400_000],
		['1 dia e 6 horas', 108_000_000],
		['45', 2_700_000],
		['1,5 horas', 5_400_000],
		['90 segundos', 90_000],
		['abc', null],
		['30 xyz', null],
		['0 minutos', null],
	];
	for (const [t, e] of tempos) igual(dados.lerDuracao(t), e, `lerDuracao("${t}")`);
	igual([dados.brl(150), dados.brl(123456789), dados.valorDigitavel(100)], ['R$ 1,50', 'R$ 1.234.567,89', '1,00'], 'brl');
	igual([dados.descreverDuracao(1_800_000), dados.descreverDuracao(5_400_000), dados.descreverDuracao(86_400_000)], ['30 minutos', '1 hora e 30 minutos', '1 dia'], 'descreverDuracao');
	const cfgPadrao = dados.padraoLeiloes().config;
	igual([dados.taxaDoMM(100, cfgPadrao), dados.taxaDoMM(10000, cfgPadrao), dados.taxaDoMM(10000, { ...cfgPadrao, taxa: { porcento: 0, minimo: 0 } })], [50, 1000, null], 'taxa de MM');

	// ---------- Servidor ----------
	const g = criarServidor('900000000000000001', 'Servidor Teste', DONO);
	const canalLeiloes = canal(g, novoId(), 'leiloes', ChannelType.GuildText);
	const canalOutro = canal(g, novoId(), 'outro', ChannelType.GuildText);
	const vip = cargo(g, novoId(), 'VIP', 3, 0n);
	const gerente = membro(g, '600000000000000022', [cargo(g, novoId(), 'Staff', 4, PermissionFlagsBits.ManageMessages)]);
	const comum = membro(g, '600000000000000021', []);
	const a = membro(g, '600000000000000031', [vip]);
	const b = membro(g, '600000000000000032', [vip]);
	const c = membro(g, '600000000000000033', [vip]);
	const d = membro(g, '600000000000000034', [vip]);
	leiloeiro.iniciarLeiloes(client);
	const todos = () => dados.lerLeiloes(g.id).leiloes;
	const config = () => dados.lerLeiloes(g.id).config;
	const mexer = (f: (x: any) => void) => {
		const x = dados.lerLeiloes(g.id);
		f(x);
		dados.salvarLeiloes(g.id, x);
		leiloeiro.reprogramarLeiloes();
	};
	const ESPERA = leiloeiro.ESPERA_EDICAO + 150;
	/** Cria, configura e envia um leilão pelo painel. */
	async function novoLeilao(titulo: string, op: { inicial?: string; incremento?: string; duracao?: string } = {}) {
		await clicar(g, 'modal', 'lei:m:criar', gerente, {
			campos: { titulo, descricao: '', inicial: op.inicial ?? '1,00', incremento: op.incremento ?? '1,00', duracao: op.duracao ?? '1 hora' },
		});
		const l: any = Object.values(todos()).find((x: any) => x.titulo === titulo && x.status === 'rascunho');
		const r = await clicar(g, 'botao', `lei:enviar:${l.id}`, gerente);
		ok(/Leilão enviado/.test(r.texto), `${titulo}: enviado (${r.texto.slice(0, 200)})`);
		return todos()[l.id];
	}
	const lance = (quem: any, id: string, valor: string) => clicar(g, 'modal', `leilao:m:lance:${id}`, quem, { campos: { valor } });

	// ---------- Painel principal ----------
	console.log('Painel principal');
	const principal = painelMod.painelPrincipal(gerente, gerente.permissions);
	checarPainel('Painel principal', principal);
	const botaoLeiloes = botoesDe(principal).find((x) => x.custom_id === 'painel:ir:leiloes');
	ok(botaoLeiloes && !botaoLeiloes.disabled && botaoLeiloes.label === 'Leilões', 'painel: botão Leilões para quem gerencia mensagens');
	ok(/\*\*Leilões\*\* · nenhum acontecendo/.test(textos(principal)), 'painel: resumo dos leilões');
	ok(botoesDe(painelMod.painelPrincipal(comum, comum.permissions)).find((x) => x.custom_id === 'painel:ir:leiloes')?.disabled, 'painel: Leilões bloqueado para quem não pode');
	const semPermissao = await clicar(g, 'botao', 'painel:ir:leiloes', comum);
	ok(/não tem (permissão|acesso)/i.test(semPermissao.texto), 'painel: sem permissão');
	const inicio = await clicar(g, 'botao', 'painel:ir:leiloes', gerente);
	checarPainel('Leilões', inicio.ultimo);
	ok(/Leilões acontecendo: `0`/.test(inicio.texto), 'leilões: estatísticas');
	igual(idsDe(inicio.ultimo), ['lei:criar', 'lei:gerenciar', 'lei:config', 'painel:inicio'], 'leilões: botões');
	const comumCriar = await clicar(g, 'botao', 'lei:criar', comum);
	ok(!comumCriar.modal && /não tem permissão para usar os leilões/.test(comumCriar.texto), 'lei: só a equipe');

	// ---------- Criar ----------
	console.log('Criar');
	const abre = await clicar(g, 'botao', 'lei:criar', gerente);
	checarModal('Criar leilão', abre.modal);
	igual(camposDoModal(abre.modal), ['titulo', 'descricao', 'inicial', 'incremento', 'duracao'], 'criar: campos');
	const errado = await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'Espada Op', descricao: 'x', inicial: 'abc', incremento: '1,00', duracao: '30 minutos' } });
	ok(/não criei o leilão: o lance inicial/i.test(errado.texto), 'criar: valor errado avisa');
	const deNovo = await clicar(g, 'botao', 'lei:criar', gerente);
	igual([campoDoModal(deNovo.modal, 'titulo'), campoDoModal(deNovo.modal, 'inicial')], ['Espada Op', 'abc'], 'criar: o que foi escrito volta');
	const curto = await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'X', descricao: '', inicial: '1', incremento: '1', duracao: '30 segundos' } });
	ok(/pelo menos 1 minuto/.test(curto.texto), 'criar: duração curta');
	const longo = await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'X', descricao: '', inicial: '1', incremento: '1', duracao: '31 dias' } });
	ok(/até 30 dias/.test(longo.texto), 'criar: duração longa');
	const semIncremento = await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'X', descricao: '', inicial: '1', incremento: '0', duracao: '1h' } });
	ok(/o incremento precisa ser/.test(semIncremento.texto), 'criar: incremento zero');
	igual(Object.keys(todos()).length, 0, 'criar: nada salvo com erro');
	const criado = await clicar(g, 'modal', 'lei:m:criar', gerente, {
		campos: { titulo: '  Espada   Op  ', descricao: 'Item **lendário** :diamante:', inicial: '1,00', incremento: '1', duracao: '30 minutos' },
	});
	checarPainel('Configurar leilão', criado.ultimo);
	const l1: any = Object.values(todos())[0];
	const id1 = l1.id;
	igual(
		[l1.titulo, l1.inicial, l1.incremento, l1.duracao, l1.status, l1.vendedorId, l1.canalId],
		['Espada Op', 100, 100, 1_800_000, 'rascunho', gerente.id, null],
		'criar: rascunho salvo',
	);
	ok(/Para enviar falta: escolher o canal/.test(criado.texto), 'configurar: falta o canal');
	ok(botoesDe(criado.ultimo).find((x) => x.custom_id === `lei:enviar:${id1}`)?.disabled, 'configurar: Enviar desligado sem canal');

	// ---------- Configurações ----------
	console.log('Configurações');
	const cfg = await clicar(g, 'botao', 'lei:config', gerente);
	checarPainel('Configurações dos leilões', cfg.ultimo);
	ok(/10% do valor \(mínimo R\$ 0,50\)/.test(cfg.texto) && /últimos 2 min/.test(cfg.texto) && /10 segundos entre cada chamada/.test(cfg.texto), 'config: padrões');
	await clicar(g, 'canais', 'lei:canalpadrao', gerente, { values: [canalLeiloes.id] });
	igual(config().canalId, canalLeiloes.id, 'config: canal padrão');

	// ---------- Configurar o rascunho ----------
	console.log('Configurar o rascunho');
	await clicar(g, 'canais', `lei:canal:${id1}`, gerente, { values: [canalLeiloes.id] });
	igual(todos()[id1].canalId, canalLeiloes.id, 'rascunho: canal');
	const comBot = await clicar(g, 'usuarios', `lei:vendedor:${id1}`, gerente, { usuarios: [usuarios.get(BOT_ID)] });
	ok(/não um bot/.test(comBot.texto) && todos()[id1].vendedorId === gerente.id, 'rascunho: bot não vende');
	await clicar(g, 'usuarios', `lei:vendedor:${id1}`, gerente, { usuarios: [c.user] });
	igual(todos()[id1].vendedorId, c.id, 'rascunho: quem vende');
	await clicar(g, 'cargos', `lei:cargos:${id1}`, gerente, { values: [vip.id, g.id] });
	igual(todos()[id1].cargos, [vip.id], 'rascunho: cargos (sem @everyone)');

	const abreImagem = await clicar(g, 'botao', `lei:imagem:${id1}`, gerente);
	checarModal('Imagem do item', abreImagem.modal);
	const imagem = (campos: any) => clicar(g, 'modal', `lei:m:imagem:${id1}`, gerente, { campos: { link: '', tirar: false, ...campos } });
	ok(/endereço completo/.test((await imagem({ link: 'ftp://x' })).texto), 'imagem: link inválido');
	ok(/link direto/.test((await imagem({ link: 'https://exemplo.com/pagina' })).texto), 'imagem: link que não é imagem');
	await imagem({ link: 'https://exemplo.com/espada.png' });
	igual(todos()[id1].imagem, { url: 'https://exemplo.com/espada.png' }, 'imagem: link salvo');
	await imagem({ tirar: true });
	igual(todos()[id1].imagem, null, 'imagem: tirada');
	const grande = await imagem({ arquivo: [{ id: '1', url: 'https://cdn.discordapp.com/attachments/1/2/espada.png', size: 9 * 1024 * 1024, name: 'espada.png' }] });
	ok(/passa de 8 MB/.test(grande.texto) && todos()[id1].imagem === null, 'imagem: grande demais');
	await imagem({ arquivo: [{ id: '1', url: 'https://cdn.discordapp.com/attachments/1/2/espada.png', size: 1000, name: 'espada.png' }] });
	const arquivo = todos()[id1].imagem?.arquivo;
	ok(arquivo && todos()[id1].imagem.nome === 'espada.png' && fs.existsSync(banco.caminhoImagem(arquivo)), 'imagem: arquivo guardado');
	// A limpeza de arquivos guarda a imagem do leilão e apaga uma sobra antiga
	const sobra = banco.guardarImagem(pngDeCor([1, 2, 3]), 'png');
	const velho = (Date.now() - 3_600_000) / 1000;
	fs.utimesSync(banco.caminhoImagem(sobra), velho, velho);
	fs.utimesSync(banco.caminhoImagem(arquivo), velho, velho);
	banco._limparNaProxima();
	banco.salvarModulo(g.id, 'teste_limpeza', { x: 1 });
	ok(!fs.existsSync(banco.caminhoImagem(sobra)), 'arquivos: a sobra antiga sai');
	ok(fs.existsSync(banco.caminhoImagem(arquivo)), 'arquivos: a imagem do leilão fica');

	// ---------- Enviar ----------
	console.log('Enviar');
	const enviado = await clicar(g, 'botao', `lei:enviar:${id1}`, gerente);
	ok(/Leilão enviado em/.test(enviado.texto), 'enviar: aviso');
	checarPainel('Detalhe do leilão', enviado.ultimo);
	const msg1 = canalLeiloes.mensagens.at(-1);
	checarPainel('Mensagem do leilão', msg1.p);
	const t1 = textos(msg1.p);
	ok(/^## Espada Op/.test(t1), 'mensagem: o item no topo');
	ok(/Item \*\*lendário\*\* <:diamante_\w+:\d+>/.test(t1), 'mensagem: descrição com ícone');
	ok(/## Lance inicial: R\$ 1,00/.test(t1), 'mensagem: lance inicial');
	ok(/Líder: ninguém deu lance ainda · Encerra <t:\d+:R>/.test(t1), 'mensagem: líder e fim');
	ok(/· Próximo mínimo: `R\$ 1,00`/.test(t1) && /· Taxa estimada de MM: `R\$ 0,50`/.test(t1), 'mensagem: mínimo e taxa');
	ok(/Lance nos últimos `2 min` adia o fim/.test(t1), 'mensagem: prorrogação');
	ok(new RegExp(`Quem pode dar lance: <@&${vip.id}>`).test(t1), 'mensagem: cargos');
	ok(new RegExp(`leiloado por <@${c.id}> · ID \`${id1}\``).test(t1), 'mensagem: leiloado por');
	igual(
		botoesDe(msg1.p).map((x) => [x.label, x.style, x.custom_id]),
		[
			['Dar lance', 3, `leilao:lance:${id1}`],
			['Dar dole', 2, `leilao:dole:${id1}`],
			['Histórico', 2, `leilao:hist:${id1}`],
			['Configurações', 2, `leilao:cfg:${id1}`],
		],
		'mensagem: botões como no modelo',
	);
	const json1 = msg1.p.components[0].toJSON();
	igual(json1.accent_color, undefined, 'mensagem: sem linha do lado');
	const galeria = json1.components.find((x: any) => x.type === 12);
	igual([galeria?.items[0].media.url, msg1.p.files?.[0]?.name], ['attachment://leilao.png', 'leilao.png'], 'mensagem: a imagem enviada vai anexada');
	igual(msg1.p.allowedMentions, { parse: [] }, 'mensagem: não notifica');
	const l1e = todos()[id1];
	ok(l1e.status === 'ativo' && l1e.mensagemId === msg1.id && Math.abs(l1e.terminaEm - (Date.now() + 1_800_000)) < 5000, 'enviar: salvo como acontecendo');
	const topico1 = msg1.topico;
	ok(topico1 && topico1.name === 'Discussão · Espada Op' && l1e.topicoId === topico1.id, 'tópico: aberto com o nome do item');
	ok(/Converse sobre \*\*Espada Op\*\*/.test(textos(topico1?.mensagens[0]?.p)), 'tópico: mensagem de abertura');
	const mudarCanal = await clicar(g, 'canais', `lei:canal:${id1}`, gerente, { values: [canalOutro.id] });
	ok(/já foi enviado/.test(mudarCanal.texto) && todos()[id1].canalId === canalLeiloes.id, 'enviado: o canal não muda');
	const enviarDeNovo = await clicar(g, 'botao', `lei:enviar:${id1}`, gerente);
	ok(/já foi enviado/.test(enviarDeNovo.texto) && canalLeiloes.mensagens.length === 1, 'enviado: não envia duas vezes');
	ok(/\*\*Leilões\*\* · 1 acontecendo · o próximo termina <t:\d+:R>/.test(textos(painelMod.painelPrincipal(gerente, gerente.permissions))), 'painel: 1 acontecendo');

	// ---------- Lances ----------
	console.log('Lances');
	const semCargo = await clicar(g, 'botao', `leilao:lance:${id1}`, comum);
	ok(!semCargo.modal && new RegExp(`só quem tem <@&${vip.id}>`).test(semCargo.texto) && efemera(semCargo), 'lance: sem o cargo não abre');
	const vendedora = await clicar(g, 'botao', `leilao:lance:${id1}`, c);
	ok(!vendedora.modal && /você é quem está vendendo/.test(vendedora.texto), 'lance: quem vende não dá lance');
	const abreLance = await clicar(g, 'botao', `leilao:lance:${id1}`, a);
	checarModal('Dar lance', abreLance.modal);
	igual(campoDoModal(abreLance.modal, 'valor'), '1,00', 'lance: o formulário vem com o mínimo');
	const baixo = await lance(a, id1, '0,50');
	ok(/o lance mínimo agora é R\$ 1,00 \(você digitou R\$ 0,50\)/i.test(baixo.texto) && idsDe(baixo.ultimo).includes(`leilao:lance:${id1}`) && efemera(baixo), 'lance: abaixo do mínimo');
	ok(/não é um valor/.test((await lance(a, id1, 'abc')).texto), 'lance: letras');
	const comumModal = await lance(comum, id1, '5');
	ok(/só quem tem/.test(comumModal.texto) && todos()[id1].lances.length === 0, 'lance: sem o cargo, nem pelo formulário');
	const primeiro = await lance(a, id1, '1,00');
	checarPainel('Lance registrado', primeiro.ultimo);
	ok(/Lance registrado!/.test(primeiro.texto) && /eu te aviso na DM/.test(primeiro.texto) && efemera(primeiro), 'lance: aceito');
	igual(todos()[id1].lances.map((x: any) => [x.userId, x.valor]), [[a.id, 100]], 'lance: salvo');
	await esperar(50);
	const t2 = textos(msg1.p);
	ok(/## Lance atual: R\$ 1,00/.test(t2) && new RegExp(`Líder: <@${a.id}>`).test(t2) && /Próximo mínimo: `R\$ 2,00`/.test(t2), 'mensagem: atualizada na hora');
	igual(msg1.editada, 1, 'mensagem: uma edição');
	ok(/você já está na frente com R\$ 1,00/.test((await clicar(g, 'botao', `leilao:lance:${id1}`, a)).texto), 'lance: quem está na frente espera');
	ok(/o lance mínimo agora é R\$ 2,00/i.test((await lance(b, id1, '1,50')).texto), 'lance: incremento');
	const dmsAntes = dms.length;
	await lance(b, id1, '2');
	const paraA = dms.slice(dmsAntes).filter((x) => x.para === a.id);
	igual(paraA.length, 1, 'coberto: uma DM para quem estava na frente');
	ok(/Seu lance foi coberto/.test(textos(paraA[0]?.p)) && /\*\*R\$ 2,00\*\*/.test(textos(paraA[0]?.p)) && /o seu era R\$ 1,00/.test(textos(paraA[0]?.p)), 'coberto: valores');
	ok(idsDe(paraA[0]?.p).includes(msg1.url), 'coberto: botão para o leilão');
	ok(!dms.slice(dmsAntes).some((x) => x.para === b.id), 'coberto: quem deu o lance não recebe');
	// Mais uma mudança logo em seguida: continua sendo uma edição só
	leiloeiro.atualizarMensagemEmBreve(g, id1);
	await esperar(50);
	igual(msg1.editada, 1, 'edições: dois lances seguidos esperam para virar uma edição');
	await esperar(ESPERA);
	igual(msg1.editada, 2, 'edições: depois da espera, a edição sai');
	ok(new RegExp(`Líder: <@${b.id}>`).test(textos(msg1.p)), 'edições: com o lance mais novo');

	const alto = await lance(a, id1, '100');
	ok(/Confirmar lance de R\$ 100,00\?/.test(alto.texto) && idsDe(alto.ultimo).includes(`leilao:ok:${id1}:10000`), 'confirmar: lance alto pede confirmação');
	igual(todos()[id1].lances.length, 2, 'confirmar: nada salvo antes');
	const desiste = await clicar(g, 'botao', `leilao:nao:${id1}`, a);
	ok(/nenhum lance foi dado/.test(textos(desiste.atualizacoes[0])), 'confirmar: desistir');
	const confirma = await clicar(g, 'botao', `leilao:ok:${id1}:10000`, a);
	ok(/Lance registrado/.test(textos(confirma.atualizacoes[0])) && todos()[id1].lances.at(-1).valor === 10000, 'confirmar: aceito');
	const dmsAntes2 = dms.length;
	await lance(b, id1, '101');
	igual(dms.slice(dmsAntes2).filter((x) => x.para === a.id).length, 0, 'coberto: no máximo uma DM por minuto');
	const velho2 = await clicar(g, 'botao', `leilao:ok:${id1}:10000`, a);
	ok(/o lance não entrou: o lance mínimo agora é R\$ 102,00/i.test(textos(velho2.atualizacoes[0])), 'confirmar: botão velho não passa por cima');
	const inventado = await clicar(g, 'botao', `leilao:ok:${id1}:-5`, a);
	ok(!inventado.ultimo && todos()[id1].lances.length === 4, 'confirmar: valor inválido no botão é ignorado');
	const [x1, x2] = await Promise.all([lance(a, id1, '102'), lance(d, id1, '102')]);
	igual(todos()[id1].lances.filter((x: any) => x.valor === 10200).length, 1, 'ao mesmo tempo: só um lance de R$ 102 entra');
	igual([x1, x2].filter((x) => /Lance registrado/.test(x.texto)).length, 1, 'ao mesmo tempo: o outro é avisado');
	ok(/lance máximo é R\$ 1\.000\.000,00/.test((await lance(b, id1, '2.000.000,00')).texto), 'lance: máximo');
	ok(/esse leilão não existe mais/.test((await lance(a, 'ffffffff', '10')).texto), 'lance: leilão que não existe');
	{
		// O fim passou, mas o relógio ainda não encerrou: lance não entra
		const x = dados.lerLeiloes(g.id);
		const fimReal = x.leiloes[id1].terminaEm;
		x.leiloes[id1].terminaEm = Date.now() - 5;
		dados.salvarLeiloes(g.id, x);
		ok(/esse leilão já terminou/.test((await lance(b, id1, '500')).texto), 'lance: depois do fim, antes do relógio');
		mexer((y) => {
			y.leiloes[id1].terminaEm = fimReal;
		});
	}
	const forjado = await clicar(g, 'botao', `leilao:ok:${id1}:200000000`, b);
	ok(/lance máximo/.test(textos(forjado.atualizacoes[0])) && todos()[id1].lances.at(-1).valor === 10200, 'confirmar: botão forjado acima do máximo não passa');

	const hist = await clicar(g, 'botao', `leilao:hist:${id1}`, comum);
	checarPainel('Histórico', hist.ultimo);
	const lh = todos()[id1];
	const frente = lh.lances.at(-1);
	ok(efemera(hist), 'histórico: só para quem tocou');
	ok(new RegExp(`${lh.totalDeLances} lances · ${new Set(lh.lances.map((x: any) => x.userId)).size} participantes`).test(hist.texto), 'histórico: contagem');
	ok(hist.texto.includes(`${trofeu} <@${frente.userId}> · \`R$ 102,00\``), 'histórico: troféu em quem está na frente');
	ok(/`2\.` <@\d+> · `R\$ 101,00`/.test(hist.texto) && /Lance inicial R\$ 1,00 · incremento R\$ 1,00/.test(hist.texto), 'histórico: ordem e rodapé');

	// Prorrogação: lance nos últimos 2 minutos
	mexer((x) => {
		x.leiloes[id1].terminaEm = Date.now() + 30_000;
	});
	const snipe = await lance(b, id1, '103');
	const ls = todos()[id1];
	ok(ls.terminaEm >= Date.now() + 115_000 && ls.prorrogacoes === 1, 'prorrogação: lance no fim adia o fim');
	ok(/seu lance foi no fim/.test(snipe.texto), 'prorrogação: aviso para quem deu o lance');
	ok(topico1.mensagens.some((m: any) => /Lance no fim: o leilão foi até <t:\d+:T>/.test(textos(m.p))), 'prorrogação: aviso no tópico');
	mexer((x) => {
		x.leiloes[id1].terminaEm = Date.now() + 600_000;
	});
	await lance(a, id1, '104');
	igual(todos()[id1].prorrogacoes, 1, 'prorrogação: longe do fim não prorroga');
	ok(Math.abs(todos()[id1].terminaEm - (Date.now() + 600_000)) < 2000, 'prorrogação: o fim fica igual');

	// ---------- Dou-lhe ----------
	console.log('Dou-lhe');
	const doleComum = await clicar(g, 'botao', `leilao:dole:${id1}`, comum);
	ok(/Só a equipe/.test(doleComum.texto) && !todos()[id1].dole, 'dole: só a equipe');
	mexer((x) => {
		x.config.dole = 3;
	});
	const dole1 = await clicar(g, 'botao', `leilao:dole:${id1}`, gerente);
	ok(/Dou-lhe uma…/.test(dole1.texto) && efemera(dole1), 'dole: começou');
	igual(todos()[id1].dole?.etapa, 1, 'dole: etapa 1');
	await esperar(ESPERA);
	const vendidoEm = Math.floor((todos()[id1].dole.proxima + 2 * 3000) / 1000);
	ok(textos(msg1.p).includes(`vendido <t:${vendidoEm}:R>`), 'dole: a hora do vendido conta as três chamadas');
	ok(/### <:martelo_\w+:\d+> Dou-lhe uma…/.test(textos(msg1.p)) && /Se ninguém cobrir, vendido <t:\d+:R>/.test(textos(msg1.p)), 'dole: aparece na mensagem');
	ok(botoesDe(msg1.p).some((x) => x.label === 'Parar dole'), 'dole: o botão vira Parar dole');
	ok(topico1.mensagens.some((m: any) => /Dou-lhe uma…/.test(textos(m.p))), 'dole: aviso no tópico');
	await lance(b, id1, '105');
	ok(todos()[id1].dole === null, 'dole: um lance para a contagem');
	ok(topico1.mensagens.some((m: any) => new RegExp(`<@${b.id}> cobriu com \\*\\*R\\$ 105,00\\*\\*: a contagem parou`).test(textos(m.p))), 'dole: o tópico conta que parou');
	await clicar(g, 'botao', `leilao:dole:${id1}`, gerente);
	const parar = await clicar(g, 'botao', `leilao:dole:${id1}`, gerente);
	ok(/Contagem parada/.test(parar.texto) && todos()[id1].dole === null, 'dole: parar');
	ok(topico1.mensagens.some((m: any) => /A equipe parou a contagem/.test(textos(m.p))), 'dole: parada no tópico');
	mexer((x) => {
		x.config.dole = 0.3;
	});
	const lider1 = todos()[id1].lances.at(-1);
	const dmsAntes3 = dms.length;
	await clicar(g, 'botao', `leilao:dole:${id1}`, gerente);
	await esperar(250);
	igual(todos()[id1].dole?.etapa, 1, 'dole: ainda na primeira');
	await esperar(200);
	igual(todos()[id1].dole?.etapa, 2, 'dole: dou-lhe duas');
	await esperar(1200);
	const fim1 = todos()[id1];
	ok(fim1.status === 'encerrado' && fim1.vencedor?.userId === lider1.userId && fim1.vencedor?.valor === lider1.valor, 'dole: vendido para quem estava na frente');
	ok(['Dou-lhe uma…', 'Dou-lhe duas…', 'Dou-lhe três…'].every((ch) => topico1.mensagens.some((m: any) => textos(m.p).includes(ch))), 'dole: as três chamadas no tópico');
	ok(topico1.mensagens.some((m: any) => new RegExp(`Vendido!\\n<@${lider1.userId}> arrematou por \\*\\*R\\$ 105,00\\*\\*`).test(textos(m.p))), 'fim: vendido no tópico');
	const tf = textos(msg1.p);
	ok(/## Vendido por R\$ 105,00/.test(tf) && new RegExp(`Vencedor: <@${lider1.userId}> · Encerrou <t:\\d+:R>`).test(tf), 'fim: a mensagem mostra quem levou');
	ok(!botoesDe(msg1.p).some((x) => x.label === 'Dar lance' || x.label === 'Dar dole') && /Lances: `\d+` · Participantes: `\d+`/.test(tf), 'fim: sem botão de lance, com os números');
	ok(/Taxa estimada de MM: `R\$ 10,50`/.test(tf), 'fim: taxa sobre o valor final');
	const anuncio = canalLeiloes.mensagens.at(-1);
	ok(anuncio.id !== msg1.id && anuncio.p.reply?.messageReference === msg1.id, 'fim: anúncio respondendo o leilão');
	ok(new RegExp(`Parabéns <@${lider1.userId}>! Você arrematou \\*\\*Espada Op\\*\\* por \\*\\*R\\$ 105,00\\*\\*`).test(textos(anuncio.p)), 'fim: texto do anúncio');
	igual([...anuncio.p.allowedMentions.users].sort(), [lider1.userId, c.id].sort(), 'fim: o anúncio notifica só quem ganhou e quem vendeu');
	const dmsFim = dms.slice(dmsAntes3);
	const dmVencedor = dmsFim.find((x) => x.para === lider1.userId);
	ok(/Você venceu o leilão!/.test(textos(dmVencedor?.p)) && /\*\*R\$ 105,00\*\*/.test(textos(dmVencedor?.p)) && /Taxa estimada de MM: `R\$ 10,50`/.test(textos(dmVencedor?.p)), 'fim: DM para quem ganhou');
	ok(new RegExp(`Fale com <@${c.id}> \\(pessoa033\\)`).test(textos(dmVencedor?.p)), 'fim: com quem falar');
	ok(/Seu leilão terminou/.test(textos(dmsFim.find((x) => x.para === c.id)?.p)), 'fim: DM para quem vendeu');
	ok(/esse leilão já terminou/.test((await lance(a, id1, '500')).texto), 'fim: não aceita mais lance');
	igual([config().estatisticas.encerrados, config().estatisticas.vendidos, config().estatisticas.arrecadado], [1, 1, 10500], 'estatísticas');
	igual(config().estatisticas.lances, todos()[id1].totalDeLances, 'estatísticas: lances');
	// A imagem enviada é um anexo: se o Discord não achar o anexo na edição, ela vai de novo junto
	canalLeiloes.falharEdicaoSemArquivo = 1;
	ok(await leiloeiro.atualizarMensagem(g, id1), 'anexo perdido: a edição sai mesmo assim');
	igual([msg1.p.files?.[0]?.name, msg1.p.attachments], ['leilao.png', []], 'anexo perdido: a imagem vai de novo');
	ok(/## Vendido por R\$ 105,00/.test(textos(msg1.p)), 'anexo perdido: com o texto certo');

	// ---------- Fim pelo tempo ----------
	console.log('Fim pelo tempo');
	const l2 = await novoLeilao('Escudo');
	igual(l2.canalId, canalLeiloes.id, 'canal padrão: o leilão novo já vem com ele');
	await lance(a, l2.id, '5');
	await lance(b, l2.id, '6');
	g.members.cache.delete(b.id);
	mexer((x) => {
		x.leiloes[l2.id].terminaEm = Date.now() + 200;
	});
	await esperar(800);
	const fim2 = todos()[l2.id];
	ok(fim2.status === 'encerrado' && fim2.vencedor?.userId === a.id && fim2.vencedor?.valor === 500, 'tempo: quem saiu perde a vez para o próximo');
	g.members.cache.set(b.id, b);
	ok(/## Vendido por R\$ 5,00/.test(textos(canalLeiloes.mensagens.find((m: any) => m.id === fim2.mensagemId).p)), 'tempo: a mensagem mostra o valor de quem levou');

	const l3 = await novoLeilao('Arco');
	const doleSem = await clicar(g, 'botao', `leilao:dole:${l3.id}`, gerente);
	ok(/ninguém deu lance ainda/.test(doleSem.texto) && !todos()[l3.id].dole, 'dole: sem lance não começa');
	const pergEnc = await clicar(g, 'botao', `lei:encerrar:${l3.id}`, gerente);
	checarPainel('Confirmar o encerramento', pergEnc.ultimo);
	ok(todos()[l3.id].status === 'ativo' && idsDe(pergEnc.ultimo).includes(`lei:encerrar-sim:${l3.id}`), 'encerrar: primeiro pergunta');
	igual(pergEnc.ultimo.components[0].toJSON().accent_color, undefined, 'encerrar: a pergunta sem linha do lado (não é um perigo)');
	const enc = await clicar(g, 'botao', `lei:encerrar-sim:${l3.id}`, gerente);
	ok(/encerrado sem vencedor/.test(enc.texto), 'encerrar agora: sem lances');
	ok(/## Encerrado sem lances/.test(textos(canalLeiloes.mensagens.find((m: any) => m.id === l3.mensagemId).p)), 'sem lances: mensagem');
	const anuncio3 = canalLeiloes.mensagens.at(-1);
	ok(/Ninguém deu lance em \*\*Arco\*\*/.test(textos(anuncio3.p)) && anuncio3.p.allowedMentions.users.length === 0, 'sem lances: anúncio sem notificar');

	// ---------- Equipe ----------
	console.log('Equipe');
	const l4 = await novoLeilao('Capa');
	await lance(a, l4.id, '1');
	await lance(b, l4.id, '2');
	const cfgComum = await clicar(g, 'botao', `leilao:cfg:${l4.id}`, comum);
	ok(/não tem permissão/.test(cfgComum.texto), 'configurações: só a equipe');
	const det = await clicar(g, 'botao', `leilao:cfg:${l4.id}`, gerente);
	checarPainel('Detalhe (da mensagem)', det.ultimo);
	ok(efemera(det), 'configurações: só para quem tocou');
	for (const acao of ['encerrar', 'prorrogar', 'remover', 'cancelar', 'editar', 'reenviar']) ok(idsDe(det.ultimo).includes(`lei:${acao}:${l4.id}`), `detalhe: botão ${acao}`);
	const comumEncerra = await clicar(g, 'botao', `lei:encerrar:${l4.id}`, comum);
	ok(/não tem permissão/.test(comumEncerra.texto) && todos()[l4.id].status === 'ativo', 'equipe: quem não pode não encerra');

	const rem = await clicar(g, 'botao', `lei:remover:${l4.id}`, gerente);
	ok(new RegExp(`O lance de <@${b.id}> \\(\\*\\*R\\$ 2,00\\*\\*\\) sai do leilão`).test(rem.texto), 'remover: confirmação');
	await clicar(g, 'botao', `lei:remover-sim:${l4.id}`, gerente);
	igual([todos()[l4.id].lances.map((x: any) => x.valor), todos()[l4.id].totalDeLances], [[100], 1], 'remover: o anterior volta a valer');
	const topico4 = canalLeiloes.mensagens.find((m: any) => m.id === l4.mensagemId).topico;
	ok(topico4.mensagens.some((m: any) => new RegExp(`tirou o lance de <@${b.id}>`).test(textos(m.p))), 'remover: aviso no tópico');

	const abreProrrogar = await clicar(g, 'botao', `lei:prorrogar:${l4.id}`, gerente);
	checarModal('Prorrogar', abreProrrogar.modal);
	ok(/não entendi o tempo/i.test((await clicar(g, 'modal', `lei:m:prorrogar:${l4.id}`, gerente, { campos: { tempo: 'xyz' } })).texto), 'prorrogar: tempo errado');
	const fimAntes = todos()[l4.id].terminaEm;
	await clicar(g, 'modal', `lei:m:prorrogar:${l4.id}`, gerente, { campos: { tempo: '10 minutos' } });
	ok(Math.abs(todos()[l4.id].terminaEm - fimAntes - 600_000) < 2000, 'prorrogar: 10 minutos a mais');
	const longe = await clicar(g, 'modal', `lei:m:prorrogar:${l4.id}`, gerente, { campos: { tempo: '30 dias' } });
	ok(/pode ir até 30 dias/.test(longe.texto) && Math.abs(todos()[l4.id].terminaEm - fimAntes - 600_000) < 2000, 'prorrogar: até 30 dias a partir de agora');

	const abreEditar = await clicar(g, 'botao', `lei:editar:${l4.id}`, gerente);
	igual(camposDoModal(abreEditar.modal), ['titulo', 'descricao', 'incremento'], 'editar acontecendo: só nome, descrição e incremento');
	await clicar(g, 'modal', `lei:m:editar:${l4.id}`, gerente, { campos: { titulo: 'Capa Rara', descricao: 'nova', incremento: '0,50' } });
	igual([todos()[l4.id].titulo, todos()[l4.id].incremento, todos()[l4.id].inicial], ['Capa Rara', 50, 100], 'editar: salvo');
	await esperar(ESPERA);
	const msg4 = () => canalLeiloes.mensagens.find((m: any) => m.id === todos()[l4.id].mensagemId);
	ok(/^## Capa Rara/.test(textos(msg4().p)) && /Próximo mínimo: `R\$ 1,50`/.test(textos(msg4().p)), 'editar: a mensagem muda');

	const idAntigo = todos()[l4.id].mensagemId;
	await clicar(g, 'botao', `lei:reenviar:${l4.id}`, gerente);
	ok(todos()[l4.id].mensagemId !== idAntigo && !canalLeiloes.mensagens.some((m: any) => m.id === idAntigo), 'reenviar: mensagem nova, antiga apagada');

	const pergCanc = await clicar(g, 'botao', `lei:cancelar:${l4.id}`, gerente);
	igual(pergCanc.ultimo.components[0].toJSON().accent_color, 0xed4245, 'cancelar: a pergunta em vermelho, porque não tem volta');
	await clicar(g, 'botao', `lei:cancelar-sim:${l4.id}`, gerente);
	igual(todos()[l4.id].status, 'cancelado', 'cancelar: salvo');
	ok(/## Leilão cancelado/.test(textos(msg4().p)) && msg4().p.components[0].toJSON().accent_color === 0x80848e, 'cancelar: mensagem cinza');
	ok(topico4.mensagens.some((m: any) => /Leilão cancelado pela equipe/.test(textos(m.p))), 'cancelar: aviso no tópico');
	ok(/esse leilão foi cancelado/.test((await clicar(g, 'botao', `leilao:lance:${l4.id}`, a)).texto), 'cancelar: sem lances');

	const l5 = await novoLeilao('Botas');
	ok(/cancele ou encerre/i.test((await clicar(g, 'botao', `lei:apagar:${l5.id}`, gerente)).texto) && todos()[l5.id], 'apagar: acontecendo não apaga');
	ok(/cancele ou encerre/i.test((await clicar(g, 'botao', `lei:apagar-sim:${l5.id}`, gerente)).texto) && todos()[l5.id], 'apagar: o "sim" de uma tela antiga também não apaga o que está acontecendo');
	const pergApagar = await clicar(g, 'botao', `lei:apagar:${l4.id}`, gerente);
	ok(todos()[l4.id] && idsDe(pergApagar.ultimo).includes(`lei:apagar-sim:${l4.id}`), 'apagar: primeiro pergunta');
	await clicar(g, 'botao', `lei:apagar-sim:${l4.id}`, gerente);
	ok(!todos()[l4.id], 'apagar: cancelado sai da lista');
	const ger = await clicar(g, 'botao', 'lei:gerenciar', gerente);
	checarPainel('Gerenciar leilões', ger.ultimo);
	const escolhe = await clicar(g, 'lista', 'lei:escolher', gerente, { values: [l5.id] });
	ok(/## <:martelo_\w+:\d+> Botas/.test(escolhe.texto), 'gerenciar: abre o leilão');

	// ---------- Regras ----------
	console.log('Regras');
	const abreRegras = await clicar(g, 'botao', 'lei:regras', gerente);
	checarModal('Regras', abreRegras.modal);
	const regras = (campos: any) => clicar(g, 'modal', 'lei:m:regras', gerente, { campos: { porcento: '10', minimo: '0,50', prorrogar: '2', dole: '10', ...campos } });
	ok(/não salvei: a taxa/i.test((await regras({ porcento: '60' })).texto) && config().taxa.porcento === 10, 'regras: taxa alta');
	ok(/não salvei: o tempo do dou-lhe/i.test((await regras({ dole: '2' })).texto), 'regras: dou-lhe curto');
	await lance(a, l5.id, '1');
	await regras({ porcento: '2,5', minimo: '1,00', prorrogar: '0', dole: '7' });
	igual([config().taxa, config().prorrogar, config().dole], [{ porcento: 2.5, minimo: 100 }, 0, 7], 'regras: salvas');
	await esperar(ESPERA);
	const msg5 = () => canalLeiloes.mensagens.find((m: any) => m.id === todos()[l5.id].mensagemId);
	ok(/Taxa estimada de MM: `R\$ 1,00`/.test(textos(msg5().p)) && !/adia o fim/.test(textos(msg5().p)), 'regras: a mensagem acontecendo muda');
	await regras({ porcento: '0', minimo: '0', prorrogar: '0', dole: '7' });
	await esperar(ESPERA);
	ok(!/Taxa estimada/.test(textos(msg5().p)), 'regras: sem taxa, a linha some');

	await clicar(g, 'botao', 'lei:avisos', gerente);
	igual(config().avisarSuperado, false, 'avisos: desligado');
	const dmsAntes4 = dms.length;
	await lance(b, l5.id, '2');
	igual(dms.slice(dmsAntes4).filter((x) => x.para === a.id).length, 0, 'avisos: desligado não manda DM');
	await clicar(g, 'botao', 'lei:topico', gerente);
	const l6 = await novoLeilao('Anel');
	const msg6 = canalLeiloes.mensagens.find((m: any) => m.id === l6.mensagemId);
	ok(!msg6.topico && todos()[l6.id].topicoId === null, 'tópico desligado: sem tópico');
	await clicar(g, 'botao', 'lei:topico', gerente);

	// Sem a permissão de criar tópicos: sai igual, sem o tópico
	const semTopico = canal(g, novoId(), 'sem-topicos', ChannelType.GuildText);
	semTopico.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All & ~PermissionFlagsBits.CreatePublicThreads & ~PermissionFlagsBits.Administrator);
	await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'Colar', descricao: '', inicial: '1', incremento: '1', duracao: '1h' } });
	const l7: any = Object.values(todos()).find((x: any) => x.titulo === 'Colar');
	const conf7 = await clicar(g, 'canais', `lei:canal:${l7.id}`, gerente, { values: [semTopico.id] });
	ok(/sai sem o tópico de discussão/.test(conf7.texto), 'sem permissão de tópico: avisa');
	await clicar(g, 'botao', `lei:enviar:${l7.id}`, gerente);
	ok(todos()[l7.id].status === 'ativo' && todos()[l7.id].topicoId === null, 'sem permissão de tópico: envia sem tópico');
	const semFalarEmTopico = canal(g, novoId(), 'sem-falar-em-topico', ChannelType.GuildText);
	semFalarEmTopico.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All & ~PermissionFlagsBits.SendMessagesInThreads & ~PermissionFlagsBits.Administrator);
	ok(!leiloeiro.podeAbrirTopico(g, semFalarEmTopico.id) && leiloeiro.podeAbrirTopico(g, canalLeiloes.id), 'tópico: precisa também de enviar mensagens em tópicos');
	// Sem Anexar arquivos, o leilão com imagem enviada não sai
	const semAnexo = canal(g, novoId(), 'sem-anexo', ChannelType.GuildText);
	semAnexo.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All & ~PermissionFlagsBits.AttachFiles & ~PermissionFlagsBits.Administrator);
	await clicar(g, 'modal', 'lei:m:criar', gerente, { campos: { titulo: 'Elmo', descricao: '', inicial: '1', incremento: '1', duracao: '1h' } });
	const l8: any = Object.values(todos()).find((x: any) => x.titulo === 'Elmo');
	await clicar(g, 'modal', `lei:m:imagem:${l8.id}`, gerente, { campos: { link: '', tirar: false, arquivo: [{ id: '1', url: 'https://cdn.discordapp.com/attachments/1/2/elmo.png', size: 1000, name: 'elmo.png' }] } });
	const conf8 = await clicar(g, 'canais', `lei:canal:${l8.id}`, gerente, { values: [semAnexo.id] });
	ok(/Anexar arquivos/.test(conf8.texto) && botoesDe(conf8.ultimo).find((x) => x.custom_id === `lei:enviar:${l8.id}`)?.disabled, 'sem Anexar arquivos: não envia');
	const forcar = await clicar(g, 'botao', `lei:enviar:${l8.id}`, gerente);
	ok(/não enviei: falta/i.test(forcar.texto) && todos()[l8.id].status === 'rascunho' && !semAnexo.mensagens.length, 'sem Anexar arquivos: nem forçando');
	// O arquivo da imagem sumiu da pasta: pede a imagem de novo
	const armazenamento = require(`${SRC}/armazenamento`);
	fs.unlinkSync(armazenamento.caminhoImagem(todos()[l8.id].imagem.arquivo));
	const conf8b = await clicar(g, 'canais', `lei:canal:${l8.id}`, gerente, { values: [canalLeiloes.id] });
	ok(/o arquivo sumiu/.test(conf8b.texto) && botoesDe(conf8b.ultimo).find((x) => x.custom_id === `lei:enviar:${l8.id}`)?.disabled, 'imagem sumiu: pede de novo');

	// ---------- Reinício ----------
	console.log('Reinício');
	await clicar(g, 'botao', `leilao:dole:${l5.id}`, gerente);
	ok(todos()[l5.id].dole, 'reinício: contagem começou');
	leiloeiro.pararLeiloes();
	leiloeiro.iniciarLeiloes(client);
	ok(todos()[l5.id].dole === null, 'reinício: a contagem do meio não termina sozinha');
	await esperar(ESPERA);
	ok(!/Dou-lhe/.test(textos(msg5().p)), 'reinício: a mensagem tira a contagem');
	mexer((x) => {
		x.leiloes[l5.id].terminaEm = Date.now() - 1000;
	});
	leiloeiro.pararLeiloes();
	leiloeiro.iniciarLeiloes(client);
	await esperar(300);
	igual(todos()[l5.id].status, 'encerrado', 'reinício: leilão vencido encerra ao voltar');

	// ---------- Tema ----------
	console.log('Tema');
	const tema = emojis.lerTemaDosIcones();
	tema.cor = 'roxo';
	banco.salvarModulo(banco.GLOBAL, 'tema_icones', tema);
	const edicoes6 = msg6.editada ?? 0;
	const feitas = await temaMensagens.atualizarMensagensComNovosIcones(client);
	ok(feitas >= 2 && (msg6.editada ?? 0) === edicoes6 + 1, 'tema: os leilões acontecendo são atualizados');
	igual(msg6.p.components[0].toJSON().accent_color, undefined, 'tema: a cor é só dos ícones');

	// ---------- Guardar ----------
	console.log('Guardar');
	const base = todos()[l6.id];
	mexer((x) => {
		for (let k = 0; k < 40; k++) x.leiloes[`velho${k}`] = { ...base, id: `velho${k}`, status: 'encerrado', encerradoEm: 1000 + k, mensagemId: null };
		x.leiloes[l6.id].lances = Array.from({ length: 310 }, (_, k) => ({ userId: k % 2 ? a.id : b.id, valor: 100 + k * 100, em: Date.now() }));
		x.leiloes[l6.id].totalDeLances = 310;
	});
	const terminados = Object.values(todos()).filter((x: any) => x.status === 'encerrado' || x.status === 'cancelado');
	igual(terminados.length, dados.GUARDAR_ENCERRADOS, 'guardar: só os encerrados mais recentes');
	ok(!todos()['velho0'] && todos()[id1], 'guardar: os mais antigos saem primeiro');
	igual([todos()[l6.id].lances.length, todos()[l6.id].lances.at(-1).valor, todos()[l6.id].totalDeLances], [300, 31000, 310], 'guardar: os lances mais baixos saem, o total fica');

	// ---------- Segurança ----------
	console.log('Segurança');
	const enviadasNoCanal = [canalLeiloes, semTopico, ...[...g.channels.cache.values()].filter((x: any) => x.isThread?.())].flatMap((x: any) => x.mensagens ?? []);
	ok(enviadasNoCanal.every((m: any) => !m.p.allowedMentions?.parse?.length), 'menções: nada de @everyone ou cargos');
	ok(!avisosNoConsole.some((x) => /leilão/i.test(x)), `console: sem avisos de leilão (${avisosNoConsole.filter((x) => /leilão/i.test(x)).join(' | ')})`);
	ok(pedidosDeImagem.every((u) => u.startsWith('https://cdn.discordapp.com/attachments/')), 'internet: só as imagens enviadas');
	leiloeiro.pararLeiloes();

	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('ERRO', e);
	process.exit(1);
});
