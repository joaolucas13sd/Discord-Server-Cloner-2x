/* Os saques dos afiliados: o pedido que chega do site, a mensagem no canal privado, aprovar, pagar e rejeitar, o saldo (que é do site), a DM, a chave Pix e as ações repetidas. */
import fs from 'node:fs';
import path from 'node:path';
import { PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { ChannelType, HORA, MINUTO, andar, cl, cliente, est, iso, mudarSaqueNoSite, pedirSaque, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, botoesDe, camposDoModal, canal, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, igual, membro, novoId, ok, textos } from './apoio/discord';
import { tela } from './apoio/entregas';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('afiliados/dados'), B = mod('afiliados/banco'), Q = mod('afiliados/saques'), M = mod('afiliados/saques-motor'), QS = mod('afiliados/saques-site');
const { _filasVazias } = mod('logs/registrar');
const EMOJI = { emojiDoUsuario: true };
const REAIS = 100;
const CHAVE = 'lorena.pix@exemplo.com';
const PIX = { tipo: 'email', chave: CHAVE };

conferir('saques dos afiliados', async () => {
	mod('emojis').marcarTemaEscolhido();
	const g = criarServidor('770000000000000081', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const permissoes = mod('permissoes');
	const cAdm = cargo(g, novoId(), 'CEO', 20, P.Administrator), cPaga = cargo(g, novoId(), 'Pagamentos', 9, 0n), cAfiliados = cargo(g, novoId(), 'Cuida dos afiliados', 8, 0n);
	permissoes.salvarCargosDaFuncao(g.id, 'saques', [cPaga.id]);
	permissoes.salvarCargosDaFuncao(g.id, 'afiliados', [cAfiliados.id]);
	const chefe = membro(g, novoId(), [cAdm]), paga = membro(g, novoId(), [cPaga]), soAfiliados = membro(g, novoId(), [cAfiliados]), comum = membro(g, novoId(), []);
	const logs = podeTudo(canal(g, novoId(), 'registros', ChannelType.GuildText));
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	mod('pedidos/dados').receberNesteServidor(g.id);
	let tudoDosRegistros = '';
	const registrado = async () => {
		await esperar(20);
		await _filasVazias();
		const t = logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n');
		logs.mensagens.length = 0;
		tudoDosRegistros += t;
		return t.replace(/\u00a0/g, ' ') as string;
	};
	/** A volta que o clique começou termina antes. */
	const rodar = async (ms = 31_000) => (await M.rodadaDosSaques(client), andar(ms), await M.rodadaDosSaques(client));
	const lorena = cliente('lorena', g), breno = cliente('breno', g);
	const novo = (id: string, u: any, nome: string, disponivel: number) => (site.afiliados.set(id, { discord_id: u?.id ?? null, nome, vendas: [] }), site.saldos.set(id, { disponivel, reservado: 0 }));
	novo('afi_lorena', lorena, 'Lorena', 1000 * REAIS);
	novo('afi_breno', breno, 'Breno', 500 * REAIS);
	novo('afi_sem', null, 'Sem Discord', 500 * REAIS);
	const saldo = (id: string) => Object.values(site.saldos.get(id)!).map((x) => x / REAIS);
	const doCanal = () => g.channels.cache.get(D.lerConfig(g.id).saquesCanal)!;
	const cartoes = (id: string, c = doCanal()) => c.mensagens.filter((m: any) => m.p && comoJson(m.p).includes(`**ID do saque:** \`#${id}\``));
	const cartao = (id: string) => textos(cartoes(id)[0].p).replace(/\u00a0/g, ' ');
	const botoes = (id: string) => botoesDe(cartoes(id)[0].p).map((b: any) => [b.label, !b.disabled]);
	const tocar = (acao: string, id: string, quem: any = paga, op: any = {}) => cl(g, 'botao', `saq:${acao}:${id}`, quem, { channelId: doCanal().id, ...op });
	const enviar = (acao: string, id: string, campos: any, quem: any = paga) => cl(g, 'modal', `saq:${acao}:${id}`, quem, { channelId: doCanal().id, campos });
	const dmsDe = (u: any): string[] => u.chegou.map((m: any) => textos(m.p).replace(/\u00a0/g, ' ')).reverse();
	const ver = (id: string) => Q.verSaque(g.id, id);
	const situacao = (id: string) => [ver(id).situacao, ver(id).quer, site.saques.get(id)!.situacao];
	B.abrir();

	// ---------- Desligado ----------
	const a1 = pedirSaque('afi_lorena', 150 * REAIS, PIX);
	const s1 = a1.saque.id;
	await rodar();
	igual([quantas('afiliados/saques/eventos/pegar'), site.avisosDe.saques.length, saldo('afi_lorena')], [0, 1, [850, 150]], 'vem desligado: não busca, o pedido espera no site, e o valor fica reservado lá');

	// ---------- 1 e 2. O pedido do site vira uma mensagem no canal privado ----------
	let x = await cl(g, 'botao', 'saq:ligar', chefe, { efemera: true });
	checarPainel('Painel dos saques', x.ultimo, EMOJI);
	tela('Saques painel', x.ultimo);
	const c = doCanal();
	igual([c?.name, D.lerConfig(g.id).saquesAtivo], ['💸・saques-afiliados', true], 'ligar cria o 💸・saques-afiliados');
	const ve = (m: any) => c.permissionsFor(m).has(P.ViewChannel);
	igual([g.roles.everyone, comum, soAfiliados, lorena && g.members.cache.get(lorena.id), paga, chefe].map(ve), [false, false, false, false, true, true], 'só a administração e quem cuida dos saques veem');
	igual([site.avisosDe.saques.length, cartoes(s1).length], [0, 1], 'o pedido que esperava chega, é confirmado, e vira uma mensagem');
	const m1 = cartoes(s1)[0].p;
	checarPainel('Mensagem do saque', m1, EMOJI);
	tela('Saques novo', m1);
	let t = cartao(s1);
	const falta = ['💸 NOVA SOLICITAÇÃO DE SAQUE', `👤 **Afiliado:** <@${lorena.id}>`, 'Lorena', `💬 **Discord ID:** \`${lorena.id}\``, `🆔 **ID do saque:** \`#${s1}\``, '💰 **Valor solicitado:** R$ 150,00', '🏦 **Tipo de chave:** E-mail', `🔑 **Chave Pix:** \`${CHAVE}\``, `📅 **Solicitado em:** <t:${Math.floor(Date.parse(a1.saque.solicitado_em) / 1000)}:f>`, '🟡 **Status:** Aguardando aprovação.'].filter((y) => !t.includes(y));
	igual(falta, [], 'com tudo o que o modelo pede');
	igual(botoes(s1), [['APROVAR SAQUE', true], ['REJEITAR SAQUE', true]], 'os botões: o de pagar só aparece depois de aprovar');
	igual(m1.allowedMentions, { parse: [] }, 'sem marcar ninguém');
	let reg = await registrado();
	ok(/Nova solicitação de saque/.test(reg) && reg.includes(s1) && reg.includes('R$ 150,00') && reg.includes(lorena.id), 'os registros contam o pedido', reg.slice(0, 500));

	// ---------- O mesmo aviso de novo, e outro do mesmo saque ----------
	site.avisosDe.saques.push(a1, { ...a1, id: 'afw_outro' });
	await rodar();
	igual([site.avisosDe.saques.length, cartoes(s1).length, (await registrado()).includes(s1)], [0, 1, false], 'um aviso repetido não faz outra mensagem nem outro registro');

	// ---------- Quem pode ----------
	for (const quem of [comum, soAfiliados]) for (const acao of ['aprovar', 'pagar', 'rejeitar']) {
		x = await tocar(acao, s1, quem);
		ok(!x.modal && /permissão/i.test(x.texto), `quem não cuida dos saques não usa ${acao}`, x.texto.slice(0, 200));
		x = await enviar(acao, s1, { valor: '150', motivo: 'não' }, quem);
		ok(/permissão/i.test(x.texto), `nem mandando o formulário de ${acao}`, x.texto.slice(0, 200));
	}
	igual([situacao(s1), quantas('afiliados/saques/status')], [['aguardando', null, 'aguardando_aprovacao'], 0], 'e nada mudou');
	await registrado();

	// ---------- Pagar antes de aprovar ----------
	x = await enviar('pagar', s1, { valor: '150,00' });
	ok(/aprove o saque antes/i.test(x.texto) && situacao(s1)[0] === 'aguardando', 'não dá para pagar antes de aprovar', x.texto);

	// ---------- 3. Aprovar ----------
	const [r1, r2] = await Promise.all([tocar('aprovar', s1), tocar('aprovar', s1, chefe)]);
	igual([[r1, r2].filter((r) => /Aprovei o saque/.test(r.texto)).length, site.decisoes.length, situacao(s1)], [1, 1, ['aprovado', null, 'aprovado']], 'de dois cliques juntos, só um aprova, e o site fica sabendo uma vez');
	ok(/pagamento ainda não está feito/.test(r1.texto + r2.texto), 'e diz que falta pagar');
	const d1 = site.decisoes[0];
	igual([d1.saque_id, d1.situacao, d1.motivo, [paga.id, chefe.id].includes(d1.atendente.id)], [s1, 'aprovado', '', true], 'o site recebe o ID e quem aprovou');
	ok(!JSON.stringify(site.pedidas.filter((p) => p.rota.startsWith('afiliados/saques'))).includes(CHAVE), 'a chave não volta para o site');
	await rodar();
	t = cartao(s1);
	ok(t.includes('Aprovado, aguardando o pagamento.') && /🟢 \*\*Aprovado por:\*\* <@\d+> · <t:\d+:f>/.test(t) && t.includes(CHAVE) && !t.includes('Pagamento registrado'), 'a mensagem muda, diz quem aprovou, e não diz que foi pago', t);
	igual([botoes(s1), cartoes(s1).length, saldo('afi_lorena')], [[['PAGAMENTO REALIZADO', true], ['REJEITAR SAQUE', true]], 1, [850, 150]], 'agora só pagar ou rejeitar; o saldo continua reservado');
	tela('Saques aprovado', cartoes(s1)[0].p);
	reg = await registrado();
	ok(/Aprovado, aguardando o pagamento/.test(reg) && /R\$ 150,00/.test(reg), 'os registros dizem', reg.slice(0, 500));
	x = await tocar('aprovar', s1, chefe);
	ok(/já está aprovado/.test(x.texto) && site.decisoes.length === 1, 'aprovar de novo não faz nada', x.texto);

	// ---------- 7. A DM de aprovado ----------
	igual(dmsDe(lorena).length, 1, 'o afiliado recebe uma DM');
	igual(['💸 Sua solicitação de saque foi aprovada!', '**Valor:** R$ 150,00', 'Estamos seguindo com o processamento do pagamento.'].filter((y) => !dmsDe(lorena)[0].includes(y)), [], 'com o texto do modelo');
	checarPainel('DM do saque', lorena.chegou[0].p, EMOJI);
	tela('Saques DM', lorena.chegou[0].p);

	// ---------- 4. Pagamento realizado ----------
	x = await tocar('pagar', s1);
	checarModal('Confirmar o pagamento', x.modal);
	igual([camposDoModal(x.modal), situacao(s1)[0]], [['valor'], 'aprovado'], 'pede o valor transferido, e abrir não paga');
	x = await enviar('pagar', s1, { valor: '15,00' });
	ok(/O saque é de R\$.150,00/.test(x.texto) && situacao(s1)[0] === 'aprovado', 'um valor diferente não passa', x.texto);
	x = await enviar('pagar', s1, { valor: 'sim' });
	ok(/Não entendi o valor/.test(x.texto) && situacao(s1)[0] === 'aprovado', 'nem um que não é valor', x.texto);
	const [p1, p2] = await Promise.all([enviar('pagar', s1, { valor: 'R$ 150,00' }), enviar('pagar', s1, { valor: '150' }, chefe)]);
	igual([[p1, p2].filter((r) => /Registrei o pagamento/.test(r.texto)).length, site.decisoes.map((d) => d.situacao), situacao(s1)], [1, ['aprovado', 'pago'], ['pago', null, 'pago']], 'de dois cliques juntos, um só pagamento');
	await rodar();
	t = cartao(s1);
	ok(t.includes('🟢 **Status:** Pagamento realizado.') && /💸 \*\*Pagamento registrado por:\*\* <@\d+> · <t:\d+:f>/.test(t) && /Aprovado por/.test(t), 'a mensagem diz quem pagou, quando, e quem aprovou', t);
	ok(!comoJson(cartoes(s1)[0].p).includes(CHAVE) && /escondida: o saque terminou/.test(t) && !botoesDe(cartoes(s1)[0].p).length, 'a chave some e os botões também', t);
	tela('Saques pago', cartoes(s1)[0].p);
	igual([Q.chaveNaMemoria(ver(s1)), saldo('afi_lorena'), dmsDe(lorena).length], [undefined, [850, 0], 2], 'a chave sai da memória, o reservado é gasto, e sai a segunda DM');
	igual(['✅ Seu saque foi pago!', '**Valor:** R$ 150,00', 'Obrigado por fazer parte da **Rei Dos Nitros**!'].filter((y) => !dmsDe(lorena)[1].includes(y)), [], 'com o texto do modelo');
	for (const [acao, campos] of [['aprovar', {}], ['pagar', { valor: '150' }], ['rejeitar', { motivo: 'Erro' }]] as const) {
		x = acao === 'aprovar' ? await tocar(acao, s1) : await enviar(acao, s1, campos);
		ok(/já está pagamento realizado/.test(x.texto) && !x.modal, `um saque pago não aceita ${acao}`, x.texto);
	}
	igual([site.decisoes.length, situacao(s1)[0]], [2, 'pago'], 'e o site não ouve mais nada');
	igual(Q.passosDo(ver(s1)).map((p: any) => [p.tipo, p.situacao, !!p.por, p.em > 0]), [['recebido', 'aguardando', false, true], ['situacao', 'aprovado', true, true], ['situacao', 'pago', true, true]], 'o histórico guarda cada passo');

	// ---------- 5 e 6. Rejeitar devolve o saldo ----------
	const s2 = pedirSaque('afi_lorena', 200 * REAIS, { tipo: 'cpf', chave: '529.982.247-25' }).saque.id;
	await rodar();
	igual([saldo('afi_lorena'), cartoes(s2).length], [[650, 200], 1], 'outro saque reserva o valor');
	ok(!/não parece ser/.test(cartao(s2)), 'uma chave certa não tem aviso', cartao(s2));
	x = await tocar('rejeitar', s2);
	const modal = checarModal('Rejeitar', x.modal);
	igual([camposDoModal(x.modal), modal.components[0].component.required, situacao(s2)[0]], [['motivo'], true, 'aguardando'], 'abre o formulário do motivo, obrigatório');
	x = await enviar('rejeitar', s2, { motivo: '   ' });
	ok(/Escreva o motivo/.test(x.texto) && situacao(s2)[0] === 'aguardando', 'sem motivo não rejeita', x.texto);
	x = await enviar('rejeitar', s2, { motivo: 'A chave 52998224725 não existe' });
	ok(/Não escreva a chave Pix/.test(x.texto) && situacao(s2)[0] === 'aguardando', 'nem com a chave no motivo', x.texto);
	x = await enviar('rejeitar', s2, { motivo: 'Titular [diferente](https://mau.exemplo) do cadastro' });
	await rodar();
	igual([situacao(s2), saldo('afi_lorena')], [['rejeitado', null, 'rejeitado'], [850, 0]], 'o site devolve o valor ao saldo, uma vez');
	ok(/Rejeitei o saque/.test(x.texto), 'e a pessoa vê que valeu', x.texto);
	t = cartao(s2);
	ok(/🔴 \*\*Status:\*\* Rejeitado\./.test(t) && /🔴 \*\*Rejeitado por:\*\* <@/.test(t) && /\*\*Motivo:\*\* Titular/.test(t) && !t.includes('529.982.247-25'), 'a mensagem tem o motivo, sem a chave', t);
	tela('Saques rejeitado', cartoes(s2)[0].p);
	const dm = dmsDe(lorena)[2];
	igual(['⚠️ Sua solicitação de saque foi rejeitada.', '**Valor:** R$ 200,00', '**Motivo:** Titular', 'Consulte o painel de afiliados para mais informações.'].filter((y) => !dm.includes(y)), [], 'a DM leva o motivo');
	ok([dm, t].every((y) => y.includes('\\[diferente](')), 'sem link escondido no motivo', dm);
	igual(site.decisoes.at(-1)!.motivo, 'Titular [diferente](https://mau.exemplo) do cadastro', 'o site recebe o motivo inteiro');
	reg = await registrado();
	ok(/Rejeitado/.test(reg) && /Titular/.test(reg), 'o registro também tem o motivo', reg.slice(-900));

	// ---------- Rejeitar um que já foi aprovado ----------
	const s3 = pedirSaque('afi_breno', 50 * REAIS, { tipo: 'telefone', chave: CHAVE }).saque.id;
	await rodar();
	ok(/não parece ser do tipo informado/.test(cartao(s3)), 'a chave que não é do tipo informado tem um aviso', cartao(s3));
	est.foraAntes.add(breno.id);
	await tocar('aprovar', s3);
	await rodar();
	igual(dmsDe(breno).length, 0, 'com o Discord fora do ar, a DM espera');
	est.foraAntes.clear();
	await enviar('rejeitar', s3, { motivo: 'Dados errados' });
	await rodar();
	igual([dmsDe(breno).map((y) => /aprovada|rejeitada/.exec(y)?.[0]), saldo('afi_breno')], [['rejeitada'], [500, 0]], 'rejeitado antes de a DM de aprovado sair: só a última notícia, e o saldo volta');

	// ---------- 8. O site fora do ar ----------
	const s4 = pedirSaque('afi_breno', 100 * REAIS, PIX).saque.id;
	await rodar();
	site.fora = true;
	x = await tocar('aprovar', s4);
	ok(/o site não confirmou ainda/.test(x.texto) && !/Aprovei/.test(x.texto), 'sem o site, não diz que aprovou', x.texto);
	igual([situacao(s4), botoes(s4).map((b: any) => b[1])], [['aguardando', 'aprovado', 'aguardando_aprovacao'], [false, false]], 'fica guardado, e os botões travam');
	ok(/⏳ <@\d+> marcou \*\*Aprovado/.test(cartao(s4)), 'a mensagem diz o que espera', cartao(s4));
	tela('Saques esperando', cartoes(s4)[0].p);
	x = await enviar('rejeitar', s4, { motivo: 'Outro' }, chefe);
	ok(/já decidiu este saque/.test(x.texto) && ver(s4).quer === 'aprovado', 'ninguém decide outra coisa enquanto isso', x.texto);
	await rodar(10 * MINUTO);
	igual([situacao(s4)[0], dmsDe(breno).length], ['aguardando', 1], 'nem a DM sai antes de o site confirmar');
	// Um reinício no meio
	B.fechar();
	B.abrir();
	Q._esquecerChaves();
	B.rodar('UPDATE saques SET versao = versao + 1 WHERE id = ?', s4);
	await rodar(HORA);
	ok(/o site não respondeu agora/.test(cartao(s4)) && !cartao(s4).includes(CHAVE), 'reiniciei sem o site: a mensagem diz que espera a chave', cartao(s4));
	site.fora = false;
	// O site processou, mas a resposta se perdeu: a consulta que traz a chave já mostra que valeu
	site.perde.add('afiliados/saques/status');
	await rodar(HORA);
	igual([situacao(s4), site.decisoes.filter((d) => d.saque_id === s4).length, cartoes(s4).length, dmsDe(breno).length], [['aprovado', null, 'aprovado'], 1, 1, 2], 'a resposta se perdeu, mas o site conta que valeu, uma vez só, e a DM sai');
	// E com a chave na memória: a segunda tentativa não muda nada lá de novo
	const s4b = pedirSaque('afi_breno', 10 * REAIS, PIX).saque.id;
	await rodar();
	x = await tocar('aprovar', s4b);
	igual([ver(s4b).quer, site.saques.get(s4b)!.situacao, /não confirmou ainda/.test(x.texto)], ['aprovado', 'aprovado', true], 'sem a resposta, a decisão continua esperando');
	site.perde.clear();
	await rodar(HORA);
	igual([situacao(s4b), site.decisoes.filter((d) => d.saque_id === s4b).length, /Aprovado por:\*\* <@/.test(cartao(s4b))], [['aprovado', null, 'aprovado'], 1, true], 'conto de novo, e continua sendo de quem clicou');
	await enviar('rejeitar', s4b, { motivo: 'Teste' });
	await rodar();
	ok(cartao(s4).includes(CHAVE) && /Aprovado por:\*\* <@/.test(cartao(s4)), 'a chave volta, perguntada ao site, e quem aprovou não se perde', cartao(s4));
	await registrado();

	// ---------- O site não aceita ----------
	site.recusarSaque = [409, 'saldo', 'Uma venda foi estornada, e o saldo não cobre este saque.'];
	x = await enviar('pagar', s4, { valor: '100' });
	ok(/não aceitou/.test(x.texto) && /Uma venda foi estornada/.test(x.texto) && /Não pague de novo/.test(x.texto) && !/Registrei/.test(x.texto), 'um pagamento que o site não aceita não é registrado', x.texto);
	igual([ver(s4).situacao, ver(s4).quer, dmsDe(breno).length], ['aprovado', null, 4], 'o saque fica como estava');
	ok(/Não pague de novo/.test(cartao(s4)) && /não aceitou uma decisão/.test(await registrado()), 'a mensagem e os registros avisam', cartao(s4));
	tela('Saques recusado', cartoes(s4)[0].p);
	const semSaldo = pedirSaque('afi_breno', 10 * REAIS, PIX).saque.id;
	await rodar();
	x = await tocar('aprovar', semSaldo);
	ok(/Você pode rejeitar este saque/.test(x.texto) && botoes(semSaldo)[1][1] === true, 'sem saldo para aprovar, oferece rejeitar', x.texto);
	for (const [erro, nome] of [[[400, 'atendente', 'Falta quem fez.'], 'um envio errado'], [[404, 'saque_nao_encontrado', 'Não existe um saque com esse ID.'], 'um saque que o site não tem']] as const) {
		site.recusarSaque = [...erro];
		x = await tocar('aprovar', semSaldo);
		igual([ver(semSaldo).quer, x.texto.includes(erro[2])], [null, true], `${nome} volta para quem clicou, e não repete`);
	}
	site.recusarSaque = [409, 'ocupado', 'Tente de novo.'];
	x = await tocar('aprovar', semSaldo);
	igual([ver(semSaldo).quer, /Guardei, mas o site não confirmou/.test(x.texto)], ['aprovado', true], 'ocupado: espera');
	site.recusarSaque = null;
	await rodar(HORA);
	igual(ver(semSaldo).situacao, 'aprovado', 'e tenta de novo sozinho');
	await registrado();
	for (const [forcar, nome] of [[{ valor_centavos: 1 }, 'outro valor'], [{ id: 'SAQ-1' }, 'outro saque'], [{ situacao: 'aprovado' }, 'outra situação']] as const) {
		const id = pedirSaque('afi_breno', 10 * REAIS, PIX).saque.id;
		await rodar();
		await tocar('aprovar', id);
		site.forcarSaque = forcar;
		x = await enviar('pagar', id, { valor: '10' });
		igual([/Registrei/.test(x.texto), ver(id).situacao], [false, 'aprovado'], `uma resposta com ${nome} não vale`);
		site.forcarSaque = null;
		await rodar(HORA);
		igual([ver(id).situacao, /<@/.test(/Pagamento registrado por:\*\* (\S+)/.exec(cartao(id))?.[1] ?? '')], ['pago', true], `e a tentativa seguinte resolve (${nome})`);
	}
	for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
		const id = pedirSaque('afi_breno', 10 * REAIS, PIX).saque.id;
		await rodar();
		site.assinarResposta = como;
		x = await tocar('aprovar', id);
		igual([/Aprovei/.test(x.texto), ver(id).situacao], [false, 'aguardando'], `uma resposta com a assinatura ${como} não vale`);
		site.assinarResposta = 'certa';
		await rodar(HORA);
		igual(ver(id).situacao, 'aprovado', 'e com a certa, vale');
	}
	site.semFila = 'afiliados/saques';
	const s5 = Q.listarSaques(g.id, 'abertos', 0, 1)[0].id;
	await enviar('rejeitar', s5, { motivo: 'Teste' });
	igual(ver(s5).quer, 'rejeitado', 'uma rota que ainda não existe não é uma recusa: espera');
	site.semFila = '';
	await rodar(HORA);
	igual(ver(s5).situacao, 'rejeitado', 'e entra quando ela existir');

	// ---------- As mudanças do painel do site ----------
	const s6 = pedirSaque('afi_lorena', 30 * REAIS, PIX).saque.id;
	await rodar();
	const antes = dmsDe(lorena).length;
	mudarSaqueNoSite(s6, 'aprovado');
	await rodar();
	ok(ver(s6).situacao === 'aprovado' && /Aprovado por:\*\* a equipe, no painel do site/.test(cartao(s6)) && cartao(s6).includes(CHAVE), 'uma aprovação feita no site muda a mensagem', cartao(s6));
	mudarSaqueNoSite(s6, 'rejeitado', { motivo: 'Conta em análise' });
	await rodar();
	igual([ver(s6).situacao, botoesDe(cartoes(s6)[0].p).length, dmsDe(lorena).length - antes, dmsDe(lorena).at(-1)!.includes('Conta em análise'), cartao(s6).includes(CHAVE)], ['rejeitado', 0, 2, true, false], 'uma rejeição também, com o motivo na DM, e a chave sai');
	// Alguém mudou no site, e o clique chegou antes do aviso
	const s7 = pedirSaque('afi_lorena', 40 * REAIS, PIX).saque.id;
	await rodar();
	mudarSaqueNoSite(s7, 'rejeitado', { motivo: 'Outro', semAviso: true });
	x = await tocar('aprovar', s7);
	igual([ver(s7).situacao, ver(s7).quer, /Aprovei/.test(x.texto), /🔴 \*\*Status/.test(cartao(s7))], ['rejeitado', null, false, true], 'o clique atrasado consulta o site e atualiza a mensagem');
	// O pagamento registrado aqui esperava o site, e ele foi rejeitado lá
	const s7b = pedirSaque('afi_lorena', 40 * REAIS, PIX).saque.id;
	await rodar();
	await tocar('aprovar', s7b);
	site.quebradas.add('afiliados/saques/status');
	await enviar('pagar', s7b, { valor: '40' });
	site.quebradas.clear();
	mudarSaqueNoSite(s7b, 'rejeitado', { motivo: 'Outro' });
	await registrado();
	await rodar();
	ok(ver(s7b).situacao === 'rejeitado' && !ver(s7b).quer && /tinha registrado o pagamento/.test(cartao(s7b)) && /tinha registrado o pagamento/.test(await registrado()), 'um pagamento que o site não vai aceitar não some em silêncio', cartao(s7b));
	// Pago nos dois lugares
	const s7c = pedirSaque('afi_lorena', 40 * REAIS, PIX).saque.id;
	await rodar();
	await tocar('aprovar', s7c);
	mudarSaqueNoSite(s7c, 'pago', { semAviso: true });
	x = await enviar('pagar', s7c, { valor: '40' });
	ok(ver(s7c).situacao === 'pago' && /já estava pago no painel do site/.test(x.texto) && /duas vezes/.test(cartao(s7c)) && /duas vezes/.test(await registrado()), 'pago no site antes de registrar aqui: avisa para conferir o Pix', [x.texto, cartao(s7c)]);
	ok(/Pagamento registrado por:\*\* a equipe, no painel do site/.test(cartao(s7c)), 'e o pagamento fica no nome de quem fez no site', cartao(s7c));
	// Depois de um reinício, a chave que o site manda já não é a do pedido
	const s7e = pedirSaque('afi_lorena', 40 * REAIS, PIX).saque.id;
	await rodar();
	Q._esquecerChaves();
	const pixDeAntes = site.saques.get(s7e)!.pix;
	site.saques.get(s7e)!.pix = { tipo: 'email', chave: 'trocada@exemplo.net' };
	B.rodar('UPDATE saques SET versao = versao + 1 WHERE id = ?', s7e);
	await registrado();
	await rodar(HORA);
	await rodar(HORA);
	igual([cartao(s7e).includes('trocada@'), /Veja no painel do site/.test(cartao(s7e)), (await registrado()).split('chave diferentes').length - 1], [false, true, 1], 'uma chave trocada no meio não aparece, e o aviso sai uma vez só');
	site.saques.get(s7e)!.pix = pixDeAntes;
	await enviar('rejeitar', s7e, { motivo: 'Teste' });
	await rodar();
	// Um pedido que esperou enquanto a equipe resolvia no site
	const s7d = pedirSaque('afi_lorena', 40 * REAIS, PIX).saque.id;
	mudarSaqueNoSite(s7d, 'aprovado', { semAviso: true });
	mudarSaqueNoSite(s7d, 'pago', { semAviso: true });
	await rodar();
	igual([ver(s7d).situacao, cartoes(s7d).length, botoesDe(cartoes(s7d)[0].p).length, /Aprovado por/.test(cartao(s7d)), cartao(s7d).includes(CHAVE)], ['pago', 1, 0, true, false], 'um pedido que já chega pago aparece assim, sem botões');

	// ---------- Avisos que não batem ----------
	const s8 = pedirSaque('afi_lorena', 60 * REAIS, PIX);
	await rodar();
	for (const [nome, mais] of [['o valor', { valor_centavos: 6_000_000 }], ['a chave', { pix: { tipo: 'email', chave: 'outra@exemplo.com', escondida: 'ou***.com' } }]] as const) {
		site.avisosDe.saques.push({ ...s8, fixo: true, id: `afw_troca${nome.length}`, saque: { ...s8.saque, ...mais } });
		await rodar();
		ok(ver(s8.saque.id).valor === 6000 && !cartao(s8.saque.id).includes('outra@') && /valor, o afiliado ou a chave diferentes/.test(await registrado()), `trocar ${nome} de um saque conhecido não vale, e avisa`);
	}
	site.avisosDe.saques.push({ ...s8, fixo: true, id: 'afw_atraso', saque: { ...a1.saque, situacao: 'aprovado', aprovado_em: iso() } });
	await rodar();
	igual([ver(s1).situacao, (await registrado()).includes(s1)], ['pago', false], 'um aviso atrasado, de uma situação de antes, não faz nada');
	site.avisosDe.saques.push({ ...s8, fixo: true, id: 'afw_volta', tipo: 'affiliate.withdrawal.updated', saque: { ...a1.saque, situacao: 'rejeitado', motivo: 'x', rejeitado_em: iso() } });
	await rodar();
	ok(ver(s1).situacao === 'pago' && /já terminou em “Pagamento realizado”/.test(await registrado()), 'um saque pago não volta atrás');
	const ruins: [string, any][] = [
		['tipo_invalido', { tipo: 'affiliate.sale' }],
		['afiliado_invalido', { afiliado: { ...s8.afiliado, id: '' } }],
		['discord_invalido', { afiliado: { ...s8.afiliado, discord_id: '@lorena' } }],
		['saque_invalido', { saque: { ...s8.saque, id: 'a b' } }],
		['valor_invalido', { saque: { ...s8.saque, id: 'SAQ1', valor_centavos: 0 } }],
		['valor_invalido', { saque: { ...s8.saque, id: 'SAQ1', valor_centavos: '6000' } }],
		['data_invalida', { saque: { ...s8.saque, id: 'SAQ1', solicitado_em: 'ontem' } }],
		['situacao_invalida', { saque: { ...s8.saque, id: 'SAQ1', situacao: 'talvez' } }],
	];
	igual(ruins.map(([, mais]) => QS.lerAvisoDeSaque({ ...s8, ...mais })), ruins.map(([m]) => m), 'um aviso errado volta com o motivo');
	const pixDe = (pix: any) => QS.lerAvisoDeSaque({ ...s8, saque: { ...s8.saque, pix } }).pix;
	igual([pixDe({ tipo: 'email', chave: 'a`b@c.com', escondida: 'a***' }), pixDe(null), pixDe({ tipo: 'cpf', chave: '52998224725', escondida: '52998224725' }).escondida.includes('52998224725')], [{ tipo: 'email', chave: null, escondida: 'a***' }, { tipo: null, chave: null, escondida: null }, false], 'uma chave que não dá para mostrar não segura o pedido, e a escondida nunca é a inteira');
	const quantosAntes = Q.quantosSaques(g.id, 'todos');
	site.avisosDe.saques.push({ ...s8, fixo: true, id: 'afw_ruim', saque: { ...s8.saque, id: 'SAQ1', valor_centavos: 0 } });
	await rodar();
	igual([Q.quantosSaques(g.id, 'todos') - quantosAntes, site.recusadosDe.saques.map((r: any) => r.motivo)], [0, ['valor_invalido']], 'e não vira saque');
	site.assinarResposta = 'errada';
	pedirSaque('afi_lorena', 10 * REAIS, PIX);
	await rodar();
	igual([Q.quantosSaques(g.id, 'todos') - quantosAntes, site.avisosDe.saques.length], [0, 1], 'nem um que veio sem a assinatura certa');
	site.assinarResposta = 'certa';
	await rodar(HORA);
	igual(Q.quantosSaques(g.id, 'todos') - quantosAntes, 1, 'com a certa, entra');
	x = await tocar('aprovar', 'SAQ-99999');
	ok(/Não achei esse saque/.test(x.texto), 'um botão com um ID que não existe não faz nada');

	// ---------- DM fechada e afiliado sem Discord ----------
	est.fechada.add(breno.id);
	const s9 = pedirSaque('afi_breno', 20 * REAIS, PIX).saque.id;
	await rodar();
	await tocar('aprovar', s9);
	await rodar();
	igual([ver(s9).situacao, Q.dmDo(ver(s9), 'aprovado').estado, /não recebeu a DM/.test(await registrado())], ['aprovado', 'falhou', true], 'com a DM fechada, a aprovação vale, e fica registrado');
	est.fechada.clear();
	x = await cl(g, 'botao', 'saq:repetir', chefe, { efemera: true });
	igual([Q.dmDo(ver(s9), 'aprovado').estado, /Tentei 1 DM/.test(textos(x.ultimo))], ['enviado', true], 'e o painel manda de novo');
	const s10 = pedirSaque('afi_sem', 20 * REAIS, PIX).saque.id;
	await rodar();
	ok(/não conectou no site/.test(cartao(s10)) && cartao(s10).includes('Sem Discord'), 'um afiliado sem Discord aparece pelo nome', cartao(s10));
	x = await tocar('aprovar', s10);
	igual([/avise por outro meio/.test(x.texto), Q.dmDo(ver(s10), 'aprovado').estado], [true, 'sem_aviso'], 'e quem aprovou sabe que não há DM');
	// A DM que chegou sem o Discord responder não sai de novo
	est.foraDepois.add(breno.id);
	const jaTinha = dmsDe(breno).length;
	await enviar('pagar', s9, { valor: '20' });
	await rodar();
	await rodar(HORA);
	igual(dmsDe(breno).length - jaTinha, 1, 'a DM que chegou não se repete');

	// ---------- A mensagem apagada, o canal trocado e o canal aberto ----------
	const apaga = (m: any) => doCanal().mensagens.splice(doCanal().mensagens.indexOf(m), 1);
	apaga(cartoes(s10)[0]);
	await tocar('pagar', s10);
	await enviar('rejeitar', s8.saque.id, { motivo: 'Teste' });
	igual(cartoes(s8.saque.id).length, 1, 'uma mensagem por saque, sempre');
	B.rodar('UPDATE saques SET versao = versao + 1 WHERE id = ?', s10);
	await rodar();
	igual(cartoes(s10).length, 1, 'a mensagem apagada enquanto eu estava desligado volta');
	for (const id of [s10, s1]) {
		const [m] = cartoes(id);
		apaga(m);
		await mod('afiliados/saques-canal').aoApagarSaques(g, doCanal().id, [m.id]);
		igual(cartoes(id).length, id === s10 ? 1 : 0, id === s10 ? 'apagada com o bot ligado, volta na hora' : 'a de um saque que terminou não volta');
	}
	B.rodar('UPDATE saques SET mensagem = NULL, canal = NULL WHERE id = ?', s10);
	await rodar();
	igual(cartoes(s10).length, 1, 'e a que perdi de vista é achada, não repetida');
	const velho = doCanal();
	velho.permissionOverwrites.cache.set(comum.id, { id: comum.id, type: 1, allow: new PermissionsBitField(P.ViewChannel), deny: new PermissionsBitField(0n) });
	const s11 = pedirSaque('afi_lorena', 25 * REAIS, PIX).saque.id;
	await rodar();
	x = await cl(g, 'botao', 'saq:inicio', chefe, { efemera: true });
	igual([site.avisosDe.saques.map((y: any) => y.saque.id), /não posso postar/.test(await registrado())], [[s11], true], 'o aviso espera no site, e os registros contam');
	ok(!cartoes(s11).length && ver(s11).situacao === 'aguardando' && /outras pessoas veem esse canal/.test(textos(x.ultimo)), 'num canal que outra pessoa vê, nada novo é postado', textos(x.ultimo));
	x = await cl(g, 'botao', `saq:criarcanal`, chefe, { efemera: true });
	ok(doCanal().id !== velho.id, 'pedir outro canal cria um fechado');
	await rodar();
	igual(site.avisosDe.saques.length, 0, 'com um canal certo, o aviso é confirmado');
	igual([cartoes(s11).length, cartoes(s10).length, cartoes(s10, velho).length, comoJson({ components: velho.mensagens.flatMap((m: any) => m.p?.components ?? []) }).includes(CHAVE)], [1, 1, 0, false], 'os saques em aberto mudam de canal, e nenhuma chave fica para trás');
	igual(cartoes(s2, velho).length, 1, 'os que terminaram ficam onde estavam');

	await doCanal().delete();
	await rodar();
	x = await cl(g, 'botao', 'saq:inicio', chefe, { efemera: true });
	ok(/foi apagado/.test(textos(x.ultimo)), 'sem o canal, o painel diz', textos(x.ultimo));
	x = await cl(g, 'botao', 'saq:criarcanal', chefe, { efemera: true });
	igual([cartoes(s11).length, cartoes(s10).length], [1, 1], 'e com outro, os saques em aberto voltam');
	const novoCanal = doCanal();

	// ---------- Quem perde a função deixa de ver ----------
	const vePaga = () => novoCanal.permissionsFor(paga).has(P.ViewChannel);
	igual(vePaga(), true, 'quem cuida dos saques vê o canal novo');
	permissoes.salvarCargosDaFuncao(g.id, 'saques', []);
	await rodar();
	igual(vePaga(), false, 'e deixa de ver quando perde a função');
	x = await tocar('aprovar', s11, paga);
	ok(/permissão/i.test(x.texto) && ver(s11).situacao === 'aguardando', 'e os botões também deixam de valer');
	permissoes.salvarCargosDaFuncao(g.id, 'saques', [cPaga.id]);
	await rodar();
	igual(vePaga(), true, 'e volta a ver');
	// Num canal escolhido à mão, só sai o acesso que eu dei
	novoCanal.permissionOverwrites.cache.delete(cPaga.id);
	novoCanal.permissionOverwrites.cache.set(cAdm.id, { id: cAdm.id, type: 0, allow: new PermissionsBitField(P.ViewChannel), deny: new PermissionsBitField(0n) });
	D.mudarConfig(g.id, (c: any) => void (c.saquesCargos = []));
	await rodar();
	igual(vePaga(), true, 'num canal escolhido à mão, abro para quem cuida');
	permissoes.salvarCargosDaFuncao(g.id, 'saques', []);
	await rodar();
	igual([vePaga(), novoCanal.permissionOverwrites.cache.has(cAdm.id)], [false, true], 'e tiro só o que eu dei');
	permissoes.salvarCargosDaFuncao(g.id, 'saques', [cPaga.id]);
	await rodar();

	// ---------- O Discord recusa a mensagem ----------
	novoCanal.falharEnvio = () => erroDoDiscord(50013, 403);
	const s12 = pedirSaque('afi_lorena', 15 * REAIS, PIX).saque.id;
	await rodar();
	const caiu = !cartoes(s12).length;
	ok(!caiu || /não consegui atualizar a mensagem/.test(await registrado()), 'sem conseguir postar, avisa');
	delete novoCanal.falharEnvio;
	await rodar(HORA);
	igual(cartoes(s12).length, 1, 'e posta depois');

	// ---------- Desligar ----------
	await cl(g, 'botao', 'saq:ligar', chefe, { efemera: true });
	x = await tocar('aprovar', s12);
	ok(/desligados/.test(x.texto) && ver(s12).situacao === 'aguardando', 'desligado, os botões não funcionam', x.texto);
	pedirSaque('afi_lorena', 10 * REAIS, PIX);
	const buscas = quantas('afiliados/saques/eventos/pegar');
	await rodar(HORA);
	igual([quantas('afiliados/saques/eventos/pegar') - buscas, site.avisosDe.saques.length], [0, 1], 'e os pedidos novos esperam no site');

	// ---------- A chave ----------
	await registrado();
	const chaves = [CHAVE, '529.982.247-25', '52998224725', 'lorena.pix'];
	const arquivos = fs.readdirSync(process.env.DATA_DIR!, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
	B.rodar('PRAGMA wal_checkpoint(TRUNCATE)');
	igual(chaves.filter((k) => tudoDosRegistros.includes(k)), [], 'a chave nunca está nos registros');
	igual(arquivos.filter((f) => { const lido = fs.readFileSync(f); return chaves.some((k) => lido.includes(k)); }).map((f) => path.basename(f)), [], 'nem no disco');
	igual([lorena, breno].flatMap((u) => u.chegou).filter((m: any) => chaves.some((k) => comoJson(m.p).includes(k))).length, 0, 'nem numa DM');
	ok(!B.todos('PRAGMA table_info(saques)').some((y: any) => y.name === 'chave'), 'o banco nem tem onde guardar');

	// ---------- O documento do site ----------
	const doc = fs.readFileSync(path.join(SRC, '..', 'docs', 'saques-site.md'), 'utf8');
	const [aviso, decisao] = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
	const lido = QS.lerAvisoDeSaque(aviso);
	igual([lido.id, lido.valor, lido.pix, lido.situacao, Object.keys(aviso.saque).sort()], [aviso.saque.id, 5000, aviso.saque.pix, 'aguardando', Object.keys(a1.saque).sort()], 'o aviso de exemplo é aceito, e é igual ao dos testes');
	igual([Object.keys(decisao), Object.keys(decisao.atendente)], [Object.keys(site.decisoes[0]), Object.keys(site.decisoes[0].atendente)], 'a decisão de exemplo é a que o bot manda');
	const secao = doc.split(/^## /m).find((y) => y.startsWith('As situações'))!;
	igual([...secao.matchAll(/^\| `(\w+)` \|/gm)].map((m) => QS.lerAvisoDeSaque({ ...aviso, saque: { ...aviso.saque, situacao: m[1] } }).situacao).sort(), Object.keys(Q.SITUACOES).sort(), 'as situações são as do bot');
	igual([...doc.match(/`pix.tipo`: (.*)/)![1].matchAll(/`(\w+)`/g)].map((m) => m[1]).sort(), Object.keys(Q.TIPOS_DE_CHAVE).sort(), 'e os tipos de chave');
});
