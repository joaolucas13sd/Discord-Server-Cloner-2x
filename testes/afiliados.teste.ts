/* Afiliados: a venda aprovada vira uma DM só, os números vêm sempre do site, e cada um vê apenas o próprio perfil. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, MINUTO, andar, cliente, est, estornar, iso, naDm, podeTudo, quantas, site, vender } from './apoio/site';
import { BOT_ID, DONO, SRC, banco, botoesDe, canal, cargo, checarPainel, client, clicar, comoJson, conferir, criarServidor, esperar, igual, novoId, ok, textos } from './apoio/discord';
import { png } from './apoio/imagem';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('afiliados/dados'), B = mod('afiliados/banco'), M = mod('afiliados/motor'), V = mod('afiliados/vendas'), N = mod('afiliados/numeros'), T = mod('afiliados/metas'), PG = mod('util/progresso'), MS = mod('afiliados/mensagem'), PF = mod('afiliados/perfil'), S = mod('afiliados/site');
const { _filasVazias } = mod('logs/registrar');
const { lerPngReduzido } = mod('util/png');

/** O avatar do Discord. */
const avatares = { fora: false, pedidos: 0 };
const outroFetch = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any) => {
	if (new URL(String(u)).hostname !== 'cdn.discordapp.com') return outroFetch(u, init);
	avatares.pedidos++;
	return avatares.fora ? new Response('', { status: 503 }) : new Response(new Uint8Array(png(String(u))));
}) as any;

const REAIS = 100;
const PAGINA = 'https://www.reidosnitros.com.br/account/affiliate';

conferir('afiliados', async () => {
	const G = criarServidor('770000000000000071', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await mod('logs/dados').definirCanalPadrao(G, logs.id);
	mod('pedidos/dados').receberNesteServidor(G.id);
	const registrado = async () => {
		await esperar(20);
		await _filasVazias();
		const t = logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n');
		logs.mensagens.length = 0;
		return t as string;
	};
	const pessoa = (nome: string) => {
		const u = cliente(nome, G);
		u.displayAvatarURL = ({ extension }: any) => `https://cdn.discordapp.com/avatars/${u.id}/${nome}.${extension}`;
		return u;
	};
	const rodar = async (ms = 31_000) => (andar(ms), await M.rodadaDosAfiliados(client));
	const fila = () => site.avisosDe.afiliados;
	const lorena = pessoa('lorena'), breno = pessoa('breno'), semServidor = pessoa('caio');
	const novo = (id: string, u: any, nome: string | null) => site.afiliados.set(id, { discord_id: u?.id ?? null, nome, vendas: [] });
	novo('afi_lorena', lorena, 'Lorena');
	novo('afi_breno', breno, 'Breno');
	novo('afi_sem', null, 'Sem Discord');
	const dmsDe = (u: any): string[] => u.chegou.map((m: any) => comoJson(m.p)).reverse();
	const verPerfil = async (u: any, op: { dono?: any; guild?: string } = {}) => {
		andar(11_000);
		return clicar(null as any, 'botao', `afdm:perfil:${op.guild ?? G.id}`, naDm(u), { dm: true });
	};
	const imagemDe = (r: any) => r.ultimo.files?.[0]?.attachment as Buffer | undefined;

	// ---------- Desligado ----------
	B.abrir();
	const v1 = vender('afi_lorena', 1000 * REAIS, 150 * REAIS);
	await rodar();
	igual([quantas('afiliados/eventos/pegar'), fila().length, dmsDe(lorena).length], [0, 1, 0], 'vem desligado: não busca, e a venda espera no site');
	let r = await verPerfil(lorena);
	ok(/não está disponível agora/.test(textos(r.ultimo)) && quantas('afiliados/perfil') === 0, 'com tudo desligado, o VER PERFIL diz que não está disponível');
	D.mudarConfig(G.id, (c: any) => void (c.ativo = true));

	// ---------- A venda ----------
	await rodar();
	igual([dmsDe(lorena).length, dmsDe(breno).length, fila().length], [1, 0, 0], 'a venda vira uma DM só, para o afiliado dela, e o aviso é confirmado');
	const dm = lorena.chegou[0].p;
	checarPainel('DM da venda', dm, { emojiDoUsuario: true });
	const t = textos(dm);
	const falta = ['⚡ NOVA VENDA REGISTRADA!', '**Lorena**! Você realizou uma nova venda!', '💰 Sua comissão é de **R$ 150,00**!', 'Continue divulgando seu link e aumentando seus resultados na **Rei Dos Nitros**!', v1.venda.id].filter((x) => !t.replace(/ /g, ' ').includes(x));
	igual(falta, [], 'com o texto do modelo');
	ok(/(Bom dia|Boa tarde|Boa noite), \*\*Lorena/.test(t), 'e a saudação', t);
	igual(botoesDe(dm).map((b: any) => [b.label, b.url ?? b.custom_id, b.emoji?.name]), [['CONFERIR', PAGINA, '📊'], ['VER PERFIL', `afdm:perfil:${G.id}`, '👤']], 'os dois botões');
	igual(dm.allowedMentions, { parse: [] }, 'sem mencionar ninguém');
	let reg = await registrado();
	ok(/Nova venda/i.test(reg) && reg.includes(`<@${lorena.id}>`) && /R\$.?150,00/.test(reg) && /R\$.?1\.000,00/.test(reg) && reg.includes(v1.venda.id), 'os registros têm a venda e a comissão', reg.slice(0, 600));
	const p = () => V.verPerfil(G.id, 'afi_lorena');
	igual([p().total, p().vendas, p().maior, p().rank, p().rankMes, p().totalMes, p().conferir], [100_000, 1, 15_000, 1, 1, 100_000, null], 'os números vêm do site logo depois da venda');

	// ---------- Sem repetir ----------
	fila().push(v1, { ...v1, id: 'afe_outro' });
	await rodar();
	igual([dmsDe(lorena).length, fila().length, V.totalDeVendas(G.id)], [1, 0, 1], 'o mesmo aviso, e outro da mesma venda: confirma e não repete');
	est.foraDepois.add(lorena.id);
	vender('afi_lorena', 100 * REAIS, 15 * REAIS);
	await rodar();
	await rodar(10 * MINUTO);
	igual(dmsDe(lorena).length, 2, 'a DM que chegou sem o Discord responder não sai de novo');
	igual(V.listarVendas(G.id, 0, 9).map((x: any) => x.estado), ['enviado', 'enviado'], 'e fica como enviada');

	// ---------- A saudação, em Brasília ----------
	const as = (hora: string) => /\n(Bom dia|Boa tarde|Boa noite), /.exec(`\n${textos(MS.dmDaVenda(G.id, 'Lorena', { id: 'x', comissao: 1, moeda: 'BRL' }, Date.parse(`2026-12-28T${hora}-03:00`)).completa).split('\n').join('\n')}`)?.[1];
	igual(['04:59:59', '05:00:00', '11:59:59', '12:00:00', '17:59:59', '18:00:00', '23:59:59', '00:00:00'].map(as), ['Boa noite', 'Bom dia', 'Bom dia', 'Boa tarde', 'Boa tarde', 'Boa noite', 'Boa noite', 'Boa noite'], 'cada faixa de horário');

	// ---------- VER PERFIL ----------
	let antes = quantas('afiliados/perfil');
	r = await verPerfil(lorena);
	checarPainel('Perfil', r.ultimo, { emojiDoUsuario: true });
	const img = imagemDe(r)!;
	igual([img?.subarray(1, 4).toString('latin1'), img?.readUInt32BE(16), img?.readUInt32BE(20), quantas('afiliados/perfil') - antes, r.adiado], ['PNG', 1600, 1096, 1, {}], 'o VER PERFIL pergunta ao site na hora e manda um PNG na DM');
	ok((await lerPngReduzido(img, 160, 200, false))?.width === 160, 'e o PNG abre');
	igual(site.pedidas.at(-1)!.dados, { discord_id: lorena.id }, 'com o Discord de quem clicou');
	const guardadas = () => (fs.existsSync(path.join(process.env.DATA_DIR!, 'afiliados-imagens')) ? fs.readdirSync(path.join(process.env.DATA_DIR!, 'afiliados-imagens')).sort() : []);
	igual(guardadas().length, 1, 'a imagem fica guardada');
	const pedidos = avatares.pedidos;
	const g1 = guardadas()[0];
	r = await verPerfil(lorena);
	igual([Buffer.compare(imagemDe(r)!, img), avatares.pedidos - pedidos], [0, 0], 'sem nada novo, usa a guardada e não desenha de novo');
	vender('afi_lorena', 50 * REAIS, 5 * REAIS);
	r = await verPerfil(lorena);
	ok(Buffer.compare(imagemDe(r)!, img) !== 0 && guardadas().length === 1 && guardadas()[0] !== g1, 'depois de outra venda, sai uma nova, e a antiga é apagada');
	const semEspera = await clicar(null as any, 'botao', `afdm:perfil:${G.id}`, naDm(lorena), { dm: true });
	ok(/Espere alguns segundos/.test(JSON.stringify(semEspera.ultimo)), 'dois toques seguidos: o segundo espera');
	avatares.fora = true;
	vender('afi_lorena', 50 * REAIS, 5 * REAIS);
	const g2 = guardadas()[0];
	r = await verPerfil(lorena);
	ok(!!imagemDe(r) && guardadas()[0] === g2, 'sem o avatar, a imagem sai assim mesmo, mas não fica guardada');
	avatares.fora = false;

	// ---------- Só os próprios dados ----------
	r = await verPerfil(breno);
	igual(site.pedidas.at(-1)!.dados, { discord_id: breno.id }, 'o botão da DM de um, tocado por outro, mostra os dados de quem tocou');
	r = await verPerfil(semServidor);
	ok(/não achei um afiliado/i.test(textos(r.ultimo)) && !imagemDe(r), 'quem não é afiliado não vê nada de ninguém', textos(r.ultimo));
	site.forcarPerfil = { discord_id: lorena.id, afiliado_id: 'afi_lorena' };
	const deBreno = V.verPerfil(G.id, 'afi_breno');
	r = await verPerfil(breno);
	ok(!/1\.\d{3},00/.test(textos(r.ultimo)) && /estes números são de/.test(textos(r.ultimo)), 'se o site responder com os números de outro, não uso nada deles', textos(r.ultimo));
	igual(V.verPerfil(G.id, 'afi_breno'), deBreno, 'e nada muda no banco');
	site.forcarPerfil = null;
	r = await verPerfil(lorena, { guild: '123' });
	ok(/não está disponível/.test(textos(r.ultimo)), 'um servidor que não existe: não está disponível');

	// ---------- O site fora do ar ou sem assinatura ----------
	for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
		site.assinarResposta = como;
		const total = p().total;
		vender('afi_lorena', 10 * REAIS, REAIS);
		await rodar();
		igual([dmsDe(lorena).length, p().total, fila().length > 0], [2, total, true], `resposta com assinatura "${como}": nada vale, e a venda continua no site`);
	}
	site.assinarResposta = 'certa';
	site.fora = true;
	r = await verPerfil(lorena);
	ok(/O site não respondeu agora: estes números são de <t:\d+:f>/.test(textos(r.ultimo)) && !!imagemDe(r), 'com o site fora do ar, mostra os últimos números e diz de quando são');
	r = await verPerfil(semServidor);
	ok(/o site não respondeu agora/i.test(textos(r.ultimo)), 'sem número guardado, só avisa');
	site.fora = false;
	await registrado();
	await rodar(11 * MINUTO);
	igual([fila().length, dmsDe(lorena).length], [0, 8], 'de volta, as vendas que esperavam chegam (as 6 que faltavam)');

	// ---------- Recompensas e cargo ----------
	const total = () => site.afiliados.get('afi_lorena')!.vendas.reduce((s, v) => s + v.valor, 0);
	reg = await registrado();
	ok(!/recompensa/i.test(reg), 'abaixo de R$ 2.500, nenhuma recompensa');
	const cPrata = cargo(G, novoId(), 'Afiliado Prata', 1, 0n), cOuro = cargo(G, novoId(), 'Afiliado Ouro', 2, 0n);
	D.mudarConfig(G.id, (c: any) => { for (const n of c.niveis) n.cargoId = n.id === 'prata' ? cPrata.id : n.id === 'ouro' ? cOuro.id : null; });
	const m = G.members.cache.get(lorena.id);
	igual(N.conquistasDe(G.id, 'afi_lorena').map((c: any) => c.chave), ['bronze'], 'o primeiro cargo fica registrado, sem DM');
	const q = dmsDe(lorena).length;
	vender('afi_lorena', 2500 * REAIS - total(), REAIS);
	await rodar();
	igual(dmsDe(lorena).length, q + 2, 'chegou a R$ 2.500: a DM da venda e a da recompensa');
	ok(/RECOMPENSA DESBLOQUEADA/.test(dmsDe(lorena).at(-1)!) && /R\$ 2\.500\*\* em vendas/.test(dmsDe(lorena).at(-1)!), 'diz qual recompensa', dmsDe(lorena).at(-1));
	checarPainel('DM da recompensa', lorena.chegou[0].p, { emojiDoUsuario: true });
	ok(/recompensa/i.test(await registrado()), 'e os registros também');
	vender('afi_lorena', 7500 * REAIS, REAIS);
	await rodar();
	const conquista = dmsDe(lorena).at(-1)!;
	ok(dmsDe(lorena).length === q + 4 && /NOVO CARGO ALCANÇADO/.test(conquista) && /Afiliado Ouro/.test(conquista) && /R\$ 5\.000\*\* e \*\*R\$ 10\.000\*\*/.test(conquista), 'um salto de duas metas e um cargo: uma DM só, com tudo', conquista);
	igual([m.roles.cache.has(cOuro.id), m.roles.cache.has(cPrata.id)], [true, false], 'e ganha só o cargo do nível dela');
	reg = await registrado();
	ok(/Novo cargo/i.test(reg) && reg.includes(cOuro.id), 'o novo cargo fica nos registros');

	// Um estorno desce em silêncio e não anuncia de novo quando voltar
	const grande = site.afiliados.get('afi_lorena')!.vendas.at(-1)!;
	const d = dmsDe(lorena).length;
	estornar('afi_lorena', grande.id);
	await rodar();
	igual([dmsDe(lorena).length, p().total, m.roles.cache.has(cOuro.id), PG.desbloqueadas(p().total, T.METAS)], [d, 250_000, false, 1], 'um estorno: os números e o cargo voltam, sem DM');
	ok(/estornada/i.test(await registrado()), 'e fica nos registros');
	vender('afi_lorena', 7500 * REAIS, REAIS);
	await rodar();
	igual([dmsDe(lorena).length, m.roles.cache.has(cOuro.id)], [d + 1, true], 'voltando ao mesmo valor: o cargo volta, sem parabéns repetido');
	ok(!/recompensa|Novo cargo/i.test(await registrado()), 'nem nos registros');
	const desfeita = vender('afi_lorena', 10 * REAIS, REAIS);
	estornar('afi_lorena', desfeita.venda.id);
	await rodar();
	igual(dmsDe(lorena).length, d + 1, 'estornada antes de eu avisar: a DM não sai');
	const orfa = { ...desfeita, id: 'afe_orfa', tipo: 'affiliate.sale.reversed', venda: { ...desfeita.venda, id: 'ord_orfa', estornada_em: iso() } };
	fila().push(orfa, { ...desfeita, id: 'afe_orfa2', venda: { ...desfeita.venda, id: 'ord_orfa' } });
	await rodar();
	igual(dmsDe(lorena).length, d + 1, 'o estorno que chegou antes da venda também segura a DM');

	// Quem já vendia antes do bot
	site.afiliados.get('afi_breno')!.vendas.push({ id: 'velha', valor: 12_000 * REAIS, comissao: 100, em: Date.now() - 90 * DIA });
	rodarSql(`DELETE FROM perfis WHERE afiliado = 'afi_breno'`);
	rodarSql(`DELETE FROM conquistas WHERE afiliado = 'afi_breno'`);
	const antesDele = breno.chegou.length;
	vender('afi_breno', 100 * REAIS, 10 * REAIS);
	await rodar();
	igual([breno.chegou.length - antesDele, N.conquistasDe(G.id, 'afi_breno').filter((c: any) => c.tipo === 'recompensa').length], [1, 3], 'quem já tinha as recompensas antes do bot recebe só a DM da venda');
	await registrado();
	V.conferirTodos(G.id);
	await rodar();
	ok(/#1 → \*\*#2\*\* \(desceu\) no ranking geral/.test(await registrado()) && p().rank === 2, 'Lorena passou a ser a 2ª');
	vender('afi_lorena', 5000 * REAIS, REAIS);
	await rodar();
	ok(/#2 → \*\*#1\*\* \(subiu\) no ranking geral/.test(await registrado()), 'e, ao passar de volta, a mudança de ranking fica nos registros');

	// ---------- Mexer na lista não anuncia nada ----------
	const e = dmsDe(lorena).length;
	D.guardarNiveis(G.id, [...D.lerConfig(G.id).niveis, { id: 'extra', nome: 'Afiliado Titânio', minimo: 12_000 * REAIS, cargoId: null }]);
	V.conferirTodos(G.id);
	await rodar();
	igual([dmsDe(lorena).length, p().nivel], [e, 'extra'], 'uma faixa nova no painel muda o cargo de quem já passou dela, sem DM');

	// ---------- A lista de cargos do site ----------
	site.niveisDeAfiliado = [{ id: 'n1', nome: 'Início', minimo_centavos: 0 }, { id: 'n2', nome: 'Afiliado Ouro', minimo_centavos: 100_000 }];
	await verPerfil(lorena);
	igual(D.lerConfig(G.id).niveis, [{ id: 'n1', nome: 'Início', minimo: 0, cargoId: null }, { id: 'n2', nome: 'Afiliado Ouro', minimo: 100_000, cargoId: cOuro.id }], 'a lista do site vale, e o cargo do Discord com o mesmo nome continua');
	igual([D.lerConfig(G.id).doSite, p().nivel], [true, 'n2'], 'e o nível é o dela');
	site.afiliados.get('afi_lorena')!.nivel_id = 'n1';
	await verPerfil(lorena);
	igual(p().nivel, 'n1', 'se o site disser o cargo, vale o do site');
	delete site.afiliados.get('afi_lorena')!.nivel_id;
	for (const ruim of [[], [{ id: 'n1', nome: 'X' }], [{ id: 'n1', nome: 'X', minimo_centavos: 0 }, { id: 'n2', nome: 'Y', minimo_centavos: 1 }, { id: 'n3', nome: 'Z' }], [{ id: 'n1', nome: 'X', minimo_centavos: 0 }, { id: 'n1', nome: 'Y', minimo_centavos: 1 }], 'x']) {
		site.niveisDeAfiliado = ruim as any;
		await verPerfil(lorena);
		igual(D.lerConfig(G.id).niveis.map((n: any) => n.nome), ['Início', 'Afiliado Ouro'], 'uma lista que não dá para ler não apaga a que vale');
	}
	site.niveisDeAfiliado = null;
	igual((await S.consultarPerfil({ pessoa: lorena.id })).niveis, null, 'sem a lista do site, vale a do painel');

	// ---------- As recompensas do site ----------
	igual([D.lerConfig(G.id).metas, D.metasDe(G.id).length], [null, 8], 'sem a lista do site, valem as oito de fábrica');
	const doSite = (...metas: unknown[]) => metas.map((meta_centavos) => ({ meta_centavos, desbloqueada: false }));
	const agora0 = p().total;
	site.forcarPerfil = { recompensas: doSite(agora0 + 5_000, 100_000, agora0 - 1_000) };
	const dm0 = dmsDe(lorena).length;
	await verPerfil(lorena);
	await rodar();
	igual([D.metasDe(G.id), dmsDe(lorena).length], [[100_000, agora0 - 1_000, agora0 + 5_000], dm0], 'a lista do site vale, em ordem, e uma meta nova que ela já tinha passado não vira DM');
	vender('afi_lorena', 5_000, REAIS);
	await rodar();
	ok(dmsDe(lorena).length === dm0 + 2 && /RECOMPENSA DESBLOQUEADA/.test(dmsDe(lorena).at(-1)!), 'ao passar da meta do site, a DM da recompensa', dmsDe(lorena).at(-1));
	for (const ruim of [[], doSite(100, 100), doSite(0), doSite(100, '200'), [null], 'x', doSite(...Array.from({ length: 25 }, (_, k) => k + 1))]) {
		site.forcarPerfil = { recompensas: ruim };
		r = await verPerfil(lorena);
		ok(!!imagemDe(r) && D.metasDe(G.id).length === 3, 'uma lista que não dá para ler não derruba o perfil nem apaga a que vale', ruim);
	}
	const pedidosDeImagem = imagemDe(await verPerfil(lorena))!;
	site.forcarPerfil = null;
	r = await verPerfil(lorena);
	ok(D.lerConfig(G.id).metas === null && !imagemDe(r)!.equals(pedidosDeImagem), 'sem a lista, voltam as de fábrica, e a imagem é outra');

	// ---------- Os avisos que não servem ----------
	const bom = () => structuredClone(vender('afi_breno', 10 * REAIS, REAIS, { semAviso: true })) as any;
	const casos: [string, (x: any) => void][] = [
		['tipo_invalido', (x) => (x.tipo = 'affiliate.sale.pending')],
		['tipo_invalido', (x) => (x.tipo = 'toString')],
		['afiliado_invalido', (x) => (x.afiliado = null)],
		['discord_invalido', (x) => (x.afiliado.discord_id = 'breno')],
		['venda_invalida', (x) => (x.venda.id = 'a b')],
		['valor_invalido', (x) => (x.venda.comissao_centavos = -1)],
		['valor_invalido', (x) => (x.venda.comissao_centavos = '100')],
		['valor_invalido', (x) => (x.venda.valor_centavos = 1.5)],
		['valor_invalido', (x) => (x.venda.moeda = 'reais')],
		['data_invalida', (x) => (x.venda.aprovada_em = null)],
		['data_invalida', (x) => (x.venda.aprovada_em = iso(Date.now() + 3 * DIA))],
	];
	const f = breno.chegou.length;
	const nVendas = V.totalDeVendas(G.id);
	const ruins = casos.map(([, mexer]) => { const x = bom(); mexer(x); return x; });
	for (const x of ruins) fila().push(x);
	await rodar();
	await rodar();
	igual(ruins.map((x) => site.recusadosDe.afiliados.find((y: any) => y.id === x.id)?.motivo), casos.map(([motivo]) => motivo), 'cada um volta para o site com o motivo');
	igual([breno.chegou.length, V.totalDeVendas(G.id), fila().length], [f, nVendas, 0], 'e nada foi guardado nem avisado');

	// ---------- Quem não recebe ----------
	vender('afi_sem', 10 * REAIS, REAIS);
	vender('afi_breno', 10 * REAIS, REAIS, { em: Date.now() - 4 * DIA });
	await rodar();
	igual([breno.chegou.length, V.listarVendas(G.id, 0, 50).filter((x: any) => x.estado === 'sem_aviso' && !x.estornada).map((x: any) => x.erro).sort()], [f, ['a venda já era antiga quando chegou', 'o afiliado não conectou o Discord no site']], 'sem Discord ou com mais de 3 dias: guarda, sem DM');
	est.fechada.add(breno.id);
	await registrado();
	vender('afi_breno', 10 * REAIS, REAIS);
	await rodar();
	reg = await registrado();
	ok(/DM/.test(reg) && reg.includes(breno.id) && V.contar(G.id).falhas === 1, 'com a DM fechada: fica nos registros, sem insistir', reg.slice(0, 500));
	est.fechada.delete(breno.id);
	await rodar(HORA);
	igual(breno.chegou.length, f, 'não tento sozinho de novo');
	igual(V.repetirFalhas(G.id), 1, 'até a equipe pedir');
	await rodar();
	igual([breno.chegou.length, V.contar(G.id).falhas], [f + 1, 0], 'e aí ela chega');
	est.foraAntes.add(breno.id);
	vender('afi_breno', 10 * REAIS, REAIS);
	await rodar();
	igual(V.contar(G.id).esperando, 1, 'com o Discord fora do ar, ela espera');
	est.foraAntes.delete(breno.id);
	await rodar(HORA);
	igual([breno.chegou.length, V.contar(G.id).esperando], [f + 2, 0], 'e sai depois');

	// ---------- O nome do afiliado é só texto ----------
	const x = MS.dmDaVenda(G.id, '@everyone **x** <@1>', { id: 'x', comissao: 1, moeda: 'BRL' }).completa;
	ok(!comoJson(x).includes('**x** <@1>'), 'o nome não vira formatação nem menção', comoJson(x));

	// ---------- As metas ----------
	igual([0, 249_999, 250_000, 999_999_999, 1_000_000_000].map((x) => PG.desbloqueadas(x, T.METAS)), [0, 0, 1, 7, 8], 'as oito recompensas');
	igual([162_500, 249_999, 1_625_000].map((x) => PG.progressoDe(x, T.METAS)).map((a: any) => [a.porcento, a.proxima]), [[65, 250_000], [99, 250_000], [32, 5_000_000]], 'o percentual até a próxima, sem chegar a 100 antes da hora');
	// ---------- O desenho ----------
	{
		const { desenharPerfil } = mod('afiliados/arte');
		const base = { nome: 'Lorena', avatar: null, cargo: 'Afiliado Ouro', moeda: 'BRL', vendas: 1, maior: 1, rank: 1, rankMes: 1, totalMes: 1, metas: T.METAS as number[] };
		const ver = async (total: number, altura: number, nome = 'Lorena', metas = base.metas) => (await lerPngReduzido(await desenharPerfil({ ...base, nome, total, altura, metas }), 1600, 1096))!;
		/** Quanta cor (e não cinza) há no quadro da placa `k`, da esquerda para a direita. */
		const cor = (img: any, k: number) => {
			let soma = 0;
			for (let y = 720; y < 860; y += 2) for (let x = 85 + 190 * k; x < 185 + 190 * k; x += 2) soma += Math.max(...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)) - Math.min(...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
			return soma / 3500;
		};
		const vazia = await ver(0, 0);
		const todas = [0, 1, 2, 3, 4, 5, 6, 7];
		ok(todas.every((k) => cor(vazia, k) < 15), 'bloqueada, a placa é só a silhueta: sem cor e sem o certificado', todas.map((k) => cor(vazia, k)));
		const cheia = await ver(1e12, 6);
		ok(todas.filter((k) => k !== 1).every((k) => cor(cheia, k) > 25), 'desbloqueadas, as oito aparecem, cada uma com a sua cor', todas.map((k) => cor(cheia, k)));
		const tres = await ver(1_625_000, 2);
		ok(cor(tres, 2) > 25 && [3, 4, 5, 6, 7].every((k) => cor(tres, k) < 15), 'com três abertas, as outras cinco continuam escondidas', todas.map((k) => cor(tres, k)));
		const difere = (a: any, b: any, [x0, y0, x1, y1]: number[]) => {
			let n = 0;
			for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += Math.abs(a.data[(y * a.width + x) * 4] - b.data[(y * a.width + x) * 4]) > 24 ? 1 : 0;
			return n;
		};
		ok(difere(tres, await ver(1_625_000, 2, 'Breno'), [90, 850, 170, 876]) > 8, 'o nome de quem ganhou vai escrito no certificado');
		// As metas do site
		const trocada = T.METAS.map((x: number, k: number) => (k === 2 ? 1_200_000 : x));
		ok(difere(tres, await ver(1_625_000, 2, 'Lorena', trocada), [455, 780, 560, 830]) > 60, 'uma meta que não é de fábrica sai com o número dela no quadro');
		const curtas = await ver(9e9, 2, 'Lorena', [10_000, 20_000, 30_000]);
		ok([0, 1, 2].every((k) => { const x0 = 40 + (1520 / 3) * (k + 0.5); return difere(curtas, vazia, [Math.round(x0 - 40), 720, Math.round(x0 + 40), 860]) > 500; }), 'com três metas, são três placas');
		ok(!!(await ver(1_250_000, 2, 'Lorena', Array.from({ length: 12 }, (_, k) => (k + 1) * 250_000))), 'com doze, aparecem as oito em volta da próxima');
		for (const altura of [1, 3, 4, 5, 11]) ok(!!(await ver(0, altura)), `o cargo ${altura + 1} tem a sua cor e a sua coroa`);
	}
	const { curto } = mod('afiliados/arte');
	igual([250_000, 750_000, 1_234_500, 150_000_000, 99_900, 725_000].map(curto), ['2,5K', '7,5K', '12.345', '1,5M', '999', '7.250'], 'o número curto nunca arredonda');
	igual([PG.progressoDe(300, [200, 400]), PG.desbloqueadas(300, [200, 400])], [{ feitas: 1, proxima: 400, porcento: 75, linha: 1.5 }, 1], 'o progresso segue a lista que valer');
	igual([PG.progressoDe(0, T.METAS).linha, PG.progressoDe(1e12, T.METAS)], [0, { feitas: 8, proxima: null, porcento: 100, linha: 8 }], 'a linha começa vazia e termina cheia');

	// ---------- Um reinício ----------
	M.pararAfiliados();
	B.abrir();
	igual(V.verPerfil(G.id, 'afi_lorena').total, p().total, 'depois de reiniciar, está tudo lá');
	ok(!fs.readFileSync(path.join(process.env.DATA_DIR!, 'afiliados.db')).includes('@exemplo'), 'e o banco não tem e-mail');
	void [BOT_ID, banco];
	M.pararAfiliados();

	function rodarSql(sql: string) {
		B.rodar(sql);
	}
});
