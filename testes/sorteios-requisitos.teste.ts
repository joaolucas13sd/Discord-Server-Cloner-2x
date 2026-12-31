/* Os requisitos de cada sorteio: o primeiro toque mostra, o segundo pergunta, e só a confirmação inscreve. No painel, no sorteio que já está no canal e no diário. */
import fs from 'node:fs';
import { ChannelType } from 'discord.js';
import { DONO, SRC, banco, botaoDe, botoesDe, camposDoModal, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, foraDoAr, idsDe, igual, membro, novoId, ok, textos } from './apoio/discord';

const mod = (x: string) => require(`${SRC}/${x}`);
const EMOJI = { emojiDoUsuario: true };
function tela(nome: string, p: any) {
	checarPainel(nome, p, EMOJI);
	if (process.env.TELAS) fs.writeFileSync(`${process.env.TELAS}/${nome}.json`, `{"components":${comoJson(p)}}`);
}
const LINK = 'https://discord.gg/exemplo', PERFIL = 'https://www.roblox.com/users/123/profile';

conferir('requisitos dos sorteios', async () => {
	mod('emojis').marcarTemaEscolhido();
	const g = criarServidor('770000000000000101', 'Loja de teste', DONO);
	const dono = g.members.cache.get(DONO);
	const vip = cargo(g, novoId(), 'VIP', 3, 0n);
	const [ana, breno, caio] = [membro(g, novoId(), []), membro(g, novoId(), []), membro(g, novoId(), [vip])];
	const c = canal(g, novoId(), 'sorteios', ChannelType.GuildText);
	const base = (id: string, mudar: any = {}) => ({
		id, guildId: g.id, titulo: `Prêmio ${id}`, descricao: 'Boa sorte!', vencedores: 1, duracao: { valor: 1, unidade: 'horas' }, canalId: c.id, cargosPermitidos: [], cargosDuplos: [], premio: null, status: 'rascunho', participantes: {}, mensagemId: null, terminaEm: null, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: Date.now(), enviadoEm: null, encerradoEm: null, ...mudar,
	});
	const ver = (id: string) => banco.obterSorteio(id);
	const tocar = (acao: string, id: string, quem: any, op: any = {}) => clicar(g, 'botao', `sorteio:${acao}:${id}`, quem, op);
	const salvar = (id: string, campos: any = {}) => clicar(g, 'modal', `srt:m:requisitos:${id}`, dono, { efemera: true, campos: { ativo: true, titulo: '', descricao: '', link: LINK, botao: '', ...campos } });
	const doCanal = (id: string) => textos(c.mensagens.find((m: any) => m.id === ver(id).mensagemId).p);
	const participantes = (id: string) => Object.keys(ver(id).participantes);

	// ---------- Um sorteio sem requisitos continua como sempre ----------
	banco.criarSorteio(base('aaaa1000'));
	await clicar(g, 'botao', 'srt:enviar:aaaa1000', dono);
	let r = await tocar('participar', 'aaaa1000', ana);
	ok(/Você está participando/.test(textos(r.ultimo)), 'sem requisitos, um toque inscreve', textos(r.ultimo));
	igual([participantes('aaaa1000'), ver('aaaa1000').entrou, ver('aaaa1000').viram], [[ana.id], undefined, undefined], 'sem guardar nada a mais');
	ok(!/requisitos/i.test(doCanal('aaaa1000')), 'e a mensagem não fala de requisitos');
	r = await tocar('confirmar', 'aaaa1000', breno);
	igual(participantes('aaaa1000'), [ana.id, breno.id], 'o botão de confirmar de antes também inscreve quando os requisitos foram desligados');

	// ---------- Configurar na criação ----------
	banco.criarSorteio(base('aaaa1001', { titulo: 'Nitro de 1 mês' }));
	r = await clicar(g, 'botao', 'srt:config:aaaa1001', dono, { efemera: true });
	tela('sorteio-config', r.ultimo);
	ok(idsDe(r.ultimo).includes('srt:requisitos:aaaa1001') && /Requisitos: desligados/.test(textos(r.ultimo)), 'a criação tem os requisitos, desligados', idsDe(r.ultimo));
	r = await clicar(g, 'botao', 'srt:requisitos:aaaa1001', dono, { efemera: true });
	checarModal('Requisitos', r.modal);
	igual(camposDoModal(r.modal), ['ativo', 'titulo', 'descricao', 'link', 'botao'], 'o formulário: ligar, título, descrição, link e botão');
	for (const [link, erro] of [['', /obrigatório/], ['javascript:alert(1)', /não é válido/], ['discord.gg/x', /não é válido/], ['http://', /não é válido/], ['https://localhost/x', /não é válido/], ['https://a:b@exemplo.com', /não é válido/], [`https://exemplo.com/${'a'.repeat(510)}`, /512/]] as const) {
		r = await salvar('aaaa1001', { link, descricao: 'Entre no servidor.' });
		ok(/Nada mudou/.test(textos(r.ultimo)) && erro.test(textos(r.ultimo)) && !ver('aaaa1001').requisitos, `link recusado: ${link.slice(0, 40) || '(vazio)'}`, textos(r.ultimo).slice(0, 200));
	}
	r = await clicar(g, 'botao', 'srt:requisitos:aaaa1001', dono, { efemera: true });
	ok(JSON.stringify(r.modal.toJSON()).includes('Entre no servidor.'), 'o que foi escrito volta no formulário');
	r = await salvar('aaaa1001', { titulo: 'Antes de participar!', descricao: 'Entre no servidor parceiro.', botao: 'Entrar no servidor' });
	igual(ver('aaaa1001').requisitos, { ativo: true, titulo: 'Antes de participar!', descricao: 'Entre no servidor parceiro.', link: LINK, botao: 'Entrar no servidor' }, 'salvou');
	igual((await salvar('aaaa1000', { ativo: false, link: '' })).erro, '', 'desligado, o link pode ficar vazio');
	igual(ver('aaaa1000').requisitos.ativo, false, 'e fica desligado');
	banco.criarSorteio(base('aaaa1002', { titulo: '1.000 Robux' }));
	await salvar('aaaa1002', { link: PERFIL });
	igual([ver('aaaa1001').requisitos.link, ver('aaaa1002').requisitos.link], [LINK, PERFIL], 'cada sorteio tem o próprio link');

	// ---------- Primeiro toque ----------
	for (const id of ['aaaa1001', 'aaaa1002']) await clicar(g, 'botao', `srt:enviar:${id}`, dono);
	ok(/Tem requisitos/.test(doCanal('aaaa1001')), 'a mensagem do canal avisa que tem requisitos');
	r = await tocar('participar', 'aaaa1001', ana);
	tela('sorteio-primeiro-toque', r.ultimo);
	let t = textos(r.ultimo);
	ok(['Antes de participar!', 'Entre no servidor parceiro.', '🎁 **Prêmio:** Nitro de 1 mês', '━━━'].every((x) => t.includes(x)), 'o primeiro toque mostra o que falta', t);
	igual(botoesDe(r.ultimo).map((b: any) => [b.label, b.url]), [['Entrar no servidor', LINK]], 'com o link daquele sorteio');
	igual([participantes('aaaa1001'), ver('aaaa1001').entrou], [[], undefined], 'e ninguém foi inscrito');
	ok(!!r.respostas.length && r.respostas[0].flags & 64, 'só quem tocou vê');
	r = await tocar('participar', 'aaaa1002', ana);
	t = textos(r.ultimo);
	ok(t.includes('ANTES DE PARTICIPAR') || t.includes('Antes de participar!'), 'sem título, usa o padrão');
	ok(t.includes('você precisa cumprir os requisitos estabelecidos pela administração') && botoesDe(r.ultimo)[0].label === 'CUMPRIR REQUISITOS' && botoesDe(r.ultimo)[0].url === PERFIL, 'e o texto e o botão do documento', t);

	// ---------- Confirmar sem ter visto ----------
	r = await tocar('confirmar', 'aaaa1001', breno);
	ok(botoesDe(r.ultimo)[0].url === LINK && !participantes('aaaa1001').length, 'quem nunca viu os requisitos não entra por um botão antigo');

	// ---------- O bot reiniciou no meio ----------
	banco.salvarPendencias();
	const salvo = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/dados.json`, 'utf8'));
	ok(JSON.stringify(salvo).includes(`"viram":{"${ana.id}"`), 'quem já viu fica guardado no disco');

	// ---------- Segundo toque e confirmação ----------
	r = await tocar('participar', 'aaaa1001', ana);
	tela('sorteio-segundo-toque', r.ultimo);
	t = textos(r.ultimo);
	ok(t.includes('VOCÊ JÁ CUMPRIU OS REQUISITOS?') && botaoDe(r.ultimo, 'sorteio:confirmar:aaaa1001')?.label === 'CONFIRMAR PARTICIPAÇÃO', 'o segundo toque pede a confirmação', t);
	igual(participantes('aaaa1001'), [], 'e ainda não inscreve');
	const antes = Date.now();
	const dois = await Promise.all([1, 2].map(() => tocar('confirmar', 'aaaa1001', ana, { efemera: true })));
	igual([participantes('aaaa1001'), dois.filter((x) => /Você está participando/.test(textos(x.ultimo))).length], [[ana.id], 1], 'a confirmação inscreve, uma vez só');
	ok(ver('aaaa1001').entrou[ana.id] >= antes, 'e guarda a hora');
	r = await tocar('participar', 'aaaa1001', ana);
	ok(/já está participando/i.test(textos(r.ultimo)) && idsDe(r.ultimo).includes('sorteio:sair:aaaa1001'), 'quem já participa continua com o botão Sair', textos(r.ultimo));

	// ---------- Sair e voltar ----------
	await tocar('sair', 'aaaa1001', ana, { efemera: true });
	igual([participantes('aaaa1001'), ver('aaaa1001').entrou], [[], {}], 'sair tira a inscrição e a hora');
	r = await tocar('participar', 'aaaa1001', ana);
	ok(/JÁ CUMPRIU/.test(textos(r.ultimo)), 'voltar pede a confirmação de novo');
	await tocar('confirmar', 'aaaa1001', ana, { efemera: true });
	igual(participantes('aaaa1001'), [ana.id], 'e inscreve');

	// ---------- Mudar com o sorteio no ar ----------
	const mensagens = c.mensagens.length;
	await tocar('participar', 'aaaa1001', breno);
	r = await clicar(g, 'botao', 'srt:ver:aaaa1001', dono, { efemera: true });
	tela('sorteio-detalhe', r.ultimo);
	ok(['srt:requisitos:aaaa1001', 'srt:prova:aaaa1001'].every((x) => idsDe(r.ultimo).includes(x)), 'o sorteio no ar também tem os botões');
	const NOVO = 'https://exemplo.com/assinatura';
	r = await salvar('aaaa1001', { link: NOVO, descricao: 'Siga a página.', botao: 'Abrir' });
	igual([participantes('aaaa1001'), c.mensagens.length], [[ana.id], mensagens], 'quem já participava continua, e a mensagem é a mesma');
	r = await tocar('confirmar', 'aaaa1001', breno, { efemera: true });
	ok(/mudaram/.test(textos(r.ultimo)) && botoesDe(r.ultimo)[0].url === NOVO && !participantes('aaaa1001').includes(breno.id), 'quem só tinha visto os antigos vê os novos antes', textos(r.ultimo));
	await tocar('confirmar', 'aaaa1001', breno, { efemera: true });
	igual(participantes('aaaa1001'), [ana.id, breno.id], 'e então entra');
	await salvar('aaaa1001', { link: NOVO, descricao: 'Siga a página.', botao: 'Outro texto' });
	await tocar('sair', 'aaaa1001', breno, { efemera: true });
	r = await tocar('participar', 'aaaa1001', breno);
	ok(/JÁ CUMPRIU/.test(textos(r.ultimo)), 'mudar só o texto do botão não faz ver tudo de novo');
	await salvar('aaaa1001', { ativo: false, link: NOVO });
	ok(!/Tem requisitos/.test(doCanal('aaaa1001')), 'desligar tira o aviso da mensagem, sem recriar');
	r = await tocar('participar', 'aaaa1001', breno);
	ok(participantes('aaaa1001').includes(breno.id), 'e um toque volta a inscrever');
	c.falharEdicao = foraDoAr();
	r = await salvar('aaaa1001', { link: NOVO });
	ok(/Não consegui atualizar a mensagem/.test(textos(r.ultimo)) && ver('aaaa1001').requisitos.ativo, 'se o Discord falhar, vale nos botões e diz isso', textos(r.ultimo).slice(0, 300));
	c.falharEdicao = undefined;

	// ---------- Cargos ----------
	banco.atualizarSorteio('aaaa1002', (x: any) => (x.cargosPermitidos = [vip.id]));
	r = await tocar('confirmar', 'aaaa1002', ana, { efemera: true });
	igual(participantes('aaaa1002'), [], 'a regra dos cargos continua valendo na confirmação');
	await tocar('participar', 'aaaa1002', caio);
	await tocar('confirmar', 'aaaa1002', caio, { efemera: true });
	igual(participantes('aaaa1002'), [caio.id], 'quem tem o cargo entra');

	// ---------- Acabou ----------
	banco.atualizarSorteio('aaaa1002', (x: any) => Object.assign(x, { status: 'encerrado', encerradoEm: Date.now() }));
	r = await tocar('confirmar', 'aaaa1002', ana, { efemera: true });
	ok(!participantes('aaaa1002').includes(ana.id) && !/Você está participando/.test(textos(r.ultimo)), 'não dá para confirmar num sorteio encerrado');
	r = await salvar('aaaa1002', { link: LINK });
	igual(ver('aaaa1002').requisitos.link, PERFIL, 'nem mudar os requisitos dele');
	r = await clicar(g, 'modal', 'srt:m:requisitos:aaaa1001', ana, { efemera: true, campos: { ativo: true, titulo: '', descricao: '', link: 'https://golpe.exemplo.com', botao: '' } });
	igual(ver('aaaa1001').requisitos.link, NOVO, 'quem não cuida dos sorteios não muda o link');

	// ---------- O diário ----------
	const { padraoDiario, lerDiario, salvarDiario, sortearDoDia } = mod('sorteios/diario');
	salvarDiario(g.id, { ...padraoDiario(), canalId: c.id });
	r = await clicar(g, 'botao', 'srtd:inicio', dono, { efemera: true });
	tela('diario', r.ultimo);
	ok(['srtd:requisitos', 'srtd:prova'].every((x) => idsDe(r.ultimo).includes(x)), 'o diário tem os dois botões');
	r = await clicar(g, 'botao', 'srtd:requisitos', dono, { efemera: true });
	checarModal('Requisitos do diário', r.modal);
	r = await clicar(g, 'modal', 'srtd:m:requisitos', dono, { efemera: true, campos: { ativo: true, titulo: 'x', descricao: 'Quero {premio}', link: 'nada', botao: '' } });
	ok(/Nada mudou/.test(textos(r.ultimo)) && !lerDiario(g.id).requisitos, 'link ruim: nada muda');
	ok(JSON.stringify((await clicar(g, 'botao', 'srtd:requisitos', dono, { efemera: true })).modal.toJSON()).includes('Quero {premio}'), 'e o texto volta');
	await clicar(g, 'modal', 'srtd:m:requisitos', dono, { efemera: true, campos: { ativo: true, titulo: 'Ganhe {premio}', descricao: 'Siga a página para ganhar {premio}.', link: LINK, botao: 'Seguir' } });
	r = await clicar(g, 'botao', 'srtd:prova', dono, { efemera: true });
	checarModal('Prova do diário', r.modal);
	igual(camposDoModal(r.modal), ['pedir', 'texto', 'estoque'], 'a prova do diário: pedir, texto e estoque');
	r = await clicar(g, 'modal', 'srtd:m:prova', dono, { efemera: true, campos: { pedir: true, texto: 'Mostre {premio}', estoque: false } });
	tela('diario-ligado', r.ultimo);
	igual([lerDiario(g.id).prova, lerDiario(g.id).doEstoque, padraoDiario().doEstoque], [{ pedir: true, texto: 'Mostre {premio}' }, false, true], 'salvou');
	void sortearDoDia;
});
