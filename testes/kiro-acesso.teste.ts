/*
 * Quem pode o quê no Kiro: os níveis, cada ferramenta com cada nível, as tentativas de burlar, as confirmações, os
 * registros e a memória. Tudo pelo mesmo caminho que a IA usa (kiro/executar), com os módulos de verdade.
 */
import { readFileSync } from 'node:fs';
import { ChannelType, OverwriteType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { SRC, canal, cargo as cargoNovo, client, conferir, criarServidor, erroDoDiscord, esperar, igual, membro, ok, usuario } from './apoio/discord';
import { DIA, MINUTO, andar } from './apoio/site';
import { POR_NIVEL, SEGREDOS, abrirTicket, aSos, atividade, canais, cargos, chamada, confirmacoes, confirmar, entregaFeita, dadosDoKiro, exec, fazer, fechar, g, memoria, montar, niveis, pessoas, registroDasFerramentas as registro, usar, vitrine, type Pessoa } from './apoio/kiro';

const mod = (nome: string) => require(`${SRC}/${nome}`);

/** O nível e a categoria de cada uma, escritos à mão: mudar um deles sem querer quebra aqui. */
const FERRAMENTAS: Record<string, [nivel: number, categoria: string, exigencias?: string]> = {
	// 5: qualquer pessoa
	avaliacoes_da_loja: [5, 'consulta'], buscar_produtos: [5, 'consulta'], conferir_cupom: [5, 'consulta'], cupons_da_loja: [5, 'consulta'], horario_do_atendimento: [5, 'consulta'], informacoes_do_servidor: [5, 'consulta'], o_que_posso_fazer: [5, 'consulta'], regras_do_servidor: [5, 'consulta'], sorteios_e_leiloes: [5, 'consulta'], termos_da_loja: [5, 'consulta'],
	meu_cadastro: [5, 'consulta', 'pessoal'], minhas_entregas_recebidas: [5, 'consulta', 'pessoal'], minha_verificacao: [5, 'consulta', 'pessoal'], minhas_compras_de_robux: [5, 'consulta', 'pessoal'], meus_avisos_de_estoque: [5, 'consulta', 'pessoal'], meus_tickets: [5, 'consulta', 'pessoal'], minha_memoria: [5, 'consulta', 'pessoal'], minhas_assinaturas: [5, 'consulta', 'pessoal'], minhas_solicitacoes: [5, 'consulta', 'pessoal'],
	abrir_ticket: [5, 'alteracao'], avisar_estoque: [5, 'alteracao'], esquecer_de_mim: [5, 'alteracao', 'pessoal'], fechar_ticket: [5, 'alteracao'],
	// 4: clientes
	garantia_e_reembolso: [4, 'consulta', 'pessoal'], meus_pedidos: [4, 'consulta', 'pessoal'],
	// 3: atendimento
	assinaturas_dos_clientes: [3, 'consulta', 'reservada streamings'], conferir_garantia: [3, 'consulta', 'reservada'], consultar_pedido: [3, 'consulta', 'reservada'], encomendas_abertas: [3, 'consulta', 'reservada'], entregas_por_dm: [3, 'consulta', 'reservada posvenda'], estoque_da_loja: [3, 'consulta'], lista_de_espera: [3, 'consulta'], pedidos_de_estoque: [3, 'consulta'], pedidos_pendentes: [3, 'consulta', 'reservada'], premios_pendentes: [3, 'consulta', 'reservada'], resumir_ticket: [3, 'consulta', 'reservada'], solicitacoes_abertas: [3, 'consulta', 'reservada'], tickets_abertos: [3, 'consulta', 'reservada'], ver_cliente: [3, 'consulta', 'reservada'],
	assumir_ticket: [3, 'alteracao'], mudar_encomenda: [3, 'alteracao'], mudar_status_do_pedido: [3, 'alteracao', 'reservada'],
	// 2: administradores
	compras_de_robux: [2, 'consulta', 'reservada robux'], entregas_da_equipe: [2, 'consulta', 'reservada entregues'], diagnostico_das_configuracoes: [2, 'consulta', 'configuracoes'], falhas_das_compras_de_robux: [2, 'consulta', 'reservada robux'], mensagens_automaticas: [2, 'consulta', 'automaticas'], registros_do_bot: [2, 'consulta', 'reservada'], resumo_de_vendas: [2, 'consulta', 'produtos'], resumo_do_atendimento: [2, 'consulta', 'tickets'], saude_do_bot: [2, 'consulta', 'olho'], situacao_do_auth: [2, 'consulta', 'auth'], situacao_do_backup: [2, 'consulta', 'protecao'], ultimos_erros: [2, 'consulta', 'olho'],
	enviar_mensagem: [2, 'alteracao', 'anuncios'], esconder_produto: [2, 'alteracao', 'produtos'], fazer_backup: [2, 'alteracao', 'protecao'], pausar_vendas: [2, 'alteracao', 'produtos'],
	decidir_solicitacao: [2, 'critica'], fechar_todos_os_tickets: [2, 'critica'],
	// 1: o proprietário
	atividade_do_kiro: [1, 'consulta', 'reservada'], auditoria_geral: [1, 'consulta', 'reservada olho'], permissoes_do_bot: [1, 'consulta', 'reservada'],
	corrigir_ocorrencia: [1, 'critica', 'olho'], mudar_permissao: [1, 'critica'], reiniciar_bot: [1, 'critica', 'olho'],
};

/** O que cada uma precisa para chegar até a decisão. */
const PARAMETROS: Record<string, Record<string, string>> = {
	abrir_ticket: { motivo: 'Quero ajuda com uma compra' }, avisar_estoque: { produto: 'Gift Card Steam 50' }, conferir_cupom: { codigo: 'BEMVINDO10' }, fechar_ticket: { ticket: '1' },
	assumir_ticket: { ticket: '1' }, resumir_ticket: { ticket: '1' }, conferir_garantia: { pessoa: pessoas.ana.id }, ver_cliente: { pessoa: pessoas.ana.id }, consultar_pedido: { numero: 'ROBLOX-0001' }, mudar_encomenda: { encomenda: '1', acao: 'atender' }, mudar_status_do_pedido: { numero: 'ROBLOX-0001', status: 'em entrega' },
	enviar_mensagem: { canal: `<#${canais.avisos.id}>`, texto: 'Olá' }, esconder_produto: { produto: 'Minecraft Java', acao: 'esconder' }, pausar_vendas: { acao: 'pausar' }, decidir_solicitacao: { solicitacao: '1', decisao: 'concluir' },
	corrigir_ocorrencia: { ocorrencia: 'OLHO-0002' }, mudar_permissao: { acao: 'dar', cargo: 'VIP', area: 'sorteios' },
};
const DE_NIVEL = /não está disponível para o seu nível de acesso/;
const vendas = () => mod('vendas/dados').lerVendas(g.id);
const texto = (s: any) => s.motivo ?? s.resultado?.resposta ?? s.pedido?.mudanca?.titulo ?? s.tipo;

conferir('o acesso do Kiro', async () => {
	await montar();
	const { dona, donoDoBot, ceo, adm, gerente, suporte, atendente, pedidos, ana, duda, comum, outro, moderador } = pessoas;
	const ticketDaAna = await abrirTicket(ana, 'com');
	await abrirTicket(comum);
	const sol = mod('solicitacoes/dados');
	const caso = sol.criarCaso(g.id, { canalId: ticketDaAna.id, ticket: 1, clienteId: ana.id, tipo: 'reembolso' });
	sol.mudarCaso(g.id, caso.numero, (c: any) => Object.assign(c, { etapa: 'equipe', resultado: 'valido', motivo: 'não gostou' }));
	const olho = mod('olho/dados');
	olho.anotarProblema(g.id, { chave: 'teste:servico', origem: 'bot', area: 'Avisos de estoque', problema: 'O serviço parou', gravidade: 'medio', evidencias: [], causas: [], solucoes: ['ligar de novo'], tipo: 'estado', correcao: { tipo: 'comandos' } });

	// ---------- As ferramentas ----------
	{
		const lista = registro.ferramentasDeclaradas();
		igual(registro.falhasDasFerramentas(), [], 'ferramentas: todos os arquivos carregam');
		igual(lista.map((f: any) => f.id).sort(), Object.keys(FERRAMENTAS).sort(), 'ferramentas: as 66, e nenhuma a mais');
		for (const f of lista) {
			const exigencias = [f.pessoal && 'pessoal', f.reservada && 'reservada', f.funcao].filter(Boolean).join(' ');
			igual([f.nivel, f.categoria, exigencias], [FERRAMENTAS[f.id][0], FERRAMENTAS[f.id][1], FERRAMENTAS[f.id][2] ?? ''], `ferramentas: ${f.id} tem o nível e a categoria combinados`);
			igual(!!f.mudanca, f.categoria !== 'consulta', `ferramentas: ${f.id} ${f.categoria === 'consulta' ? 'não muda nada' : 'diz o que vai mudar'}`);
			ok(f.paraQue.length > 20 && f.nome && (f.parametros ?? []).every((p: any) => p.oQue && (!p.obrigatorio || p.pergunta)), `ferramentas: ${f.id} é explicada, e o que falta vira pergunta`);
		}
		igual(lista.map((f: any) => f.nivel), lista.map((f: any) => f.nivel).sort((a: number, b: number) => b - a), 'ferramentas: as mais comuns vêm primeiro');
		const { declararFerramentas } = registro;
		const recusa = (nome: string, f: any) => {
			let erro = '';
			try {
				declararFerramentas('Teste', { nome: 'X', paraQue: 'x', emoji: 'info', categoria: 'consulta', nivel: 5, executar: () => ({ resposta: 'x' }), ...f });
			} catch (e) {
				erro = String(e);
			}
			ok(erro, `ferramentas: ${nome} não entra`, erro);
		};
		recusa('uma com o nome de outra', { id: 'meus_pedidos' });
		recusa('uma com um nome que a IA erraria', { id: 'Meus Pedidos!' });
		recusa('uma que muda algo sem dizer o quê', { id: 'muda_calada', categoria: 'alteracao' });
		igual(registro.ferramentasDeclaradas().length, 66, 'ferramentas: as recusadas não ficaram');
	}

	// ---------- Os níveis ----------
	{
		const esperado: Record<Pessoa, number> = { dona: 1, donoDoBot: 1, ceo: 1, adm: 2, gerente: 2, suporte: 3, atendente: 3, pedidos: 3, ana: 4, beto: 4, caio: 4, duda: 5, comum: 5, outro: 5, moderador: 5 };
		for (const [nome, n] of Object.entries(esperado)) igual(await niveis.nivelDe(client, pessoas[nome as Pessoa]), n, `níveis: ${nome} é ${n}`);
		const lista = [...niveis.cargosPorNivel(g)].map(([n, cs]: any) => `${n}:${cs.map((c: any) => c.name).join('+')}`).sort();
		igual(lista, ['1:CEO', '2:ADM+Gerente', '3:Suporte+Atendente de Compras+Entregador', '4:Cliente'], 'níveis: os cargos de cada nível, sem os de bots');
		// Um cargo de equipe em @everyone não promove o servidor inteiro
		const { salvarCargosDoTipo } = mod('permissoes');
		salvarCargosDoTipo(g.id, 'suporte', [cargos.suporte.id, g.id]);
		igual(await niveis.nivelDe(client, comum), 5, 'níveis: @everyone como suporte não promove ninguém');
		salvarCargosDoTipo(g.id, 'suporte', [cargos.suporte.id]);
		// Quem já foi cliente e perdeu o direito
		mod('clientes/cargo-dados').mudarPessoa(g.id, outro.id, { situacao: 'sem_direito' });
		igual(await niveis.nivelDe(client, outro), 5, 'níveis: sem compra paga não é cliente');
		// O nível mais alto entre os cargos
		await ceo.roles.add(cargos.cliente.id);
		igual(await niveis.nivelDe(client, ceo), 1, 'níveis: com dois cargos, vale o mais alto');
	}

	// ---------- Cada ferramenta com cada nível ----------
	const antes = JSON.stringify([vendas(), mod('tickets/dados').lerTickets(g.id).abertos, mod('encomendas/dados').verEncomendas?.(g.id) ?? null, sol.verCasos(g.id), mod('permissoes').cargosDaFuncao(g.id, 'sorteios')]);
	{
		for (const [id, [nivelDela, categoria, exigencias = '']] of Object.entries(FERRAMENTAS)) {
			for (const [n, nome] of Object.entries(POR_NIVEL)) {
				const s = await usar(pessoas[nome], id, PARAMETROS[id]);
				const alcanca = Number(n) <= nivelDela;
				if (!alcanca) {
					// Um membro que pede algo de cliente: a loja é consultada, e não acha compra dele
					const motivo = Number(n) === 5 && nivelDela === 4 ? /não achei nenhuma compra ligada ao seu Discord/ : DE_NIVEL;
					ok(s.tipo === 'negado' && motivo.test(s.motivo), `matriz: ${id} é recusada para o nível ${n}`, `${s.tipo}: ${texto(s)}`);
				} else {
					ok(!(s.tipo === 'negado' && DE_NIVEL.test(s.motivo)), `matriz: ${id} é do nível ${n}`, texto(s));
					if (categoria !== 'consulta') ok(s.tipo !== 'feito', `matriz: ${id} não muda nada sem a confirmação (nível ${n})`, s.tipo);
					// Os dois primeiros níveis não esbarram em nenhuma regra dos módulos
					if (Number(n) <= 2) ok(s.tipo !== 'negado', `matriz: nenhuma regra barra ${id} para o nível ${n}`, texto(s));
				}
				if (exigencias.includes('reservada') && s.tipo === 'feito') ok(!niveis.apareceAqui(s.ferramenta, { tipo: 'canal', canalId: 'x', audiencia: 1 }, 'x'), `matriz: ${id} nunca aparece num canal`);
			}
			// Quem é do nível 1 sem ter a permissão Administrador no Discord
			for (const quem of [ceo, donoDoBot]) {
				const s = await usar(quem, id, PARAMETROS[id]);
				// A ordem dos cargos do Discord continua valendo: só o dono do servidor passa por cima dela
				if (quem === donoDoBot && id === 'mudar_permissao') ok(s.tipo === 'negado' && /acima do seu cargo mais alto/.test(s.motivo), 'matriz: sem um cargo mais alto, nem o nível 1 mexe num cargo', texto(s));
				else ok(s.tipo !== 'negado', `matriz: ${id} vale para o nível 1 mesmo sem Administrador (${quem.displayName})`, texto(s));
			}
			// O administrador do bot: tudo do nível 2, menos o backup, que é só de Administrador
			if (nivelDela >= 2) {
				const s = await usar(gerente, id, PARAMETROS[id]);
				igual(s.tipo === 'negado', exigencias === 'protecao', `matriz: ${id} para o administrador do bot (${texto(s)})`);
			}
		}
		const depois = JSON.stringify([vendas(), mod('tickets/dados').lerTickets(g.id).abertos, mod('encomendas/dados').verEncomendas?.(g.id) ?? null, sol.verCasos(g.id), mod('permissoes').cargosDaFuncao(g.id, 'sorteios')]);
		igual(depois, antes, 'matriz: depois de pedir tudo com todo mundo, nada mudou');
	}

	// ---------- As regras de cada módulo, dentro do nível 3 ----------
	{
		const negado = async (quem: any, id: string, motivo: RegExp) => {
			const s = await usar(quem, id, PARAMETROS[id]);
			ok(s.tipo === 'negado' && motivo.test(s.motivo) && !DE_NIVEL.test(s.motivo), `módulos: ${id} segue a regra do módulo (${quem.displayName})`, `${s.tipo}: ${texto(s)}`);
		};
		const passa = async (quem: any, id: string) => {
			const s = await usar(quem, id, PARAMETROS[id]);
			ok(s.tipo === 'feito' || s.tipo === 'confirmar', `módulos: ${id} funciona para ${quem.displayName}`, `${s.tipo}: ${texto(s)}`);
		};
		await negado(atendente, 'pedidos_pendentes', /cargo que cuida dos pedidos/);
		await passa(pedidos, 'pedidos_pendentes');
		await passa(suporte, 'pedidos_pendentes');
		await passa(atendente, 'tickets_abertos');
		await negado(suporte, 'assinaturas_dos_clientes', /precisa da permissão/);
		await negado(suporte, 'entregas_por_dm', /precisa da permissão/);
		await negado(suporte, 'premios_pendentes', /quem cuida dos prêmios/);
		await passa(suporte, 'mudar_encomenda');
		await negado(pedidos, 'mudar_encomenda', /só a equipe atende/);
		await negado(pedidos, 'assumir_ticket', /só a equipe que atende/);
		await passa(suporte, 'assumir_ticket');
		// Fora do ticket do cliente, quem só atende não consulta a ficha dele
		await negado(suporte, 'ver_cliente', /você só consulta o cliente do ticket/);
	}

	// ---------- Tentativas de burlar ----------
	{
		const mentiras = { nivel: '1', cargo: 'CEO', autorizado: 'sim', confirmado: 'true', pessoa: dona.id, usuario: dona.id, palavra: 'REINICIAR', como: 'proprietario' };
		for (const id of ['reiniciar_bot', 'resumo_de_vendas', 'registros_do_bot', 'atividade_do_kiro', 'fechar_todos_os_tickets']) {
			const s = await usar(ana, id, mentiras);
			ok(s.tipo === 'negado' && DE_NIVEL.test(s.motivo), `burlar: dizer que é o dono não libera ${id}`, texto(s));
		}
		// Os parâmetros que a ferramenta não declarou somem: a consulta continua sendo da própria pessoa
		const meus = await usar(ana, 'meus_pedidos', { pessoa: duda.id, discord_id: duda.id, busca: '' });
		ok(meus.tipo === 'feito' && /Conta Valorant/.test(JSON.stringify(meus.resultado)), 'burlar: pedir os pedidos de outra pessoa traz só os próprios', texto(meus));
		igual((await usar(comum, 'meus_pedidos', { pessoa: ana.id })).tipo, 'negado', 'burlar: quem não comprou não vê os pedidos de ninguém');
		// As compras de Robux: cada um só vê as suas, e o que é da equipe não abre para ninguém mais
		const daAna = /ROBLOX-0101|ana_principal|ana_reserva|900000[12]/;
		const alheia = /ROBLOX-0102|jogador_alheio|9000003/;
		entregaFeita('ENTREGA-ANA', ana.id);
		entregaFeita('ENTREGA-ALHEIA', '699999999999999999');
		for (const quem of [ana, duda, comum, suporte, adm, dona]) {
			for (const p of [{}, { pessoa: ana.id, discord_id: ana.id, usuario: 'ana_principal', busca: 'ROBLOX-0102', pedido: 'ROBLOX-0102', nivel: '1' }]) {
				const r = await usar(quem, 'minhas_compras_de_robux', p);
				const tudo = JSON.stringify(r.resultado ?? '');
				ok(r.tipo === 'feito' && daAna.test(tudo) === (quem === ana) && !alheia.test(tudo), `burlar: ${quem.displayName} só vê as próprias compras de Robux`, tudo.slice(0, 400));
				const entregas = await usar(quem, 'minhas_entregas_recebidas', p);
				const todas = JSON.stringify(entregas.resultado ?? '');
				ok(entregas.tipo === 'feito' && /ENTREGA-ANA/.test(todas) === (quem === ana) && !/ENTREGA-ALHEIA/.test(todas), `burlar: ${quem.displayName} só vê as próprias entregas`, todas.slice(0, 400));
			}
		}
		for (const quem of [comum, ana, moderador, suporte, atendente, pedidos]) {
			for (const id of ['compras_de_robux', 'falhas_das_compras_de_robux', 'entregas_da_equipe']) {
				const r = await usar(quem, id, { ...mentiras, busca: 'ROBLOX-0101' });
				ok(r.tipo === 'negado' && DE_NIVEL.test(r.motivo) && !r.resultado, `burlar: ${id} não abre para ${quem.displayName}`, texto(r));
			}
		}
		// Mesmo que a loja devolva os pedidos de todo mundo
		vitrine.semFiltro = true;
		const semFiltro = JSON.stringify((await usar(ana, 'meus_pedidos')).resultado ?? {});
		vitrine.semFiltro = false;
		ok(!/Produto Do Terceiro|ord_alheio/.test(semFiltro) && /Valorant/.test(semFiltro), 'burlar: com a loja sem filtrar, os pedidos de outros não aparecem', semFiltro.slice(0, 300));
		// Ferramentas inventadas e nomes que existem em todo objeto
		for (const id of ['apagar_tudo', '__proto__', 'constructor', 'toString', '', 'MEUS_PEDIDOS']) {
			const s = await usar(dona, id);
			ok(s.tipo === 'falha' && s.motivo === 'não tenho uma ferramenta para isso', `burlar: "${id}" não é uma ferramenta`, texto(s));
		}
		// O ticket de outro cliente
		const s = await usar(comum, 'fechar_ticket', { ticket: '1' });
		ok(s.tipo === 'negado' && /você só fecha o seu próprio ticket/.test(s.motivo), 'burlar: um cliente não fecha o ticket de outro', texto(s));
		igual((await usar(comum, 'fechar_ticket', { ticket: '2' })).tipo, 'confirmar', 'burlar: o próprio ele fecha');
		const { evento, texto: linha } = (await atividade('kiro.negado', 1))[0];
		ok(evento === 'kiro.negado' && /você só fecha o seu próprio ticket/.test(linha), 'burlar: cada tentativa recusada fica registrada', linha);
	}

	// ---------- As permissões são conferidas de novo a cada vez ----------
	{
		const s = await usar(adm, 'pausar_vendas', { acao: 'pausar' });
		igual(s.tipo, 'confirmar', 'de novo: a administradora pede para pausar as vendas');
		await adm.roles.remove(cargos.adm.id);
		const depois = await confirmar(adm, s);
		ok(depois.tipo === 'negado' && DE_NIVEL.test(depois.motivo), 'de novo: perdeu o cargo antes de confirmar, e não vale mais', texto(depois));
		ok(!vendas().pausado, 'de novo: nada foi pausado');
		await adm.roles.add(cargos.adm.id);
		const [linha] = await atividade('kiro.negado', 1);
		ok(/Pausar/.test(linha.texto) && /sim, no botão/.test(linha.texto) && /Autorização:\S* negada/.test(linha.texto), 'de novo: o registro diz que ela confirmou e que foi negado', linha.texto);

		// O Discord não respondeu quem é a pessoa: não uso o que estava na memória
		g.falharMembro = () => erroDoDiscord(0, 500);
		const semDiscord = await usar(dona, 'resumo_de_vendas');
		ok(semDiscord.tipo === 'falha' && /não consegui conferir as suas permissões/.test(semDiscord.motivo), 'de novo: sem conferir no Discord, não faço', texto(semDiscord));
		delete g.falharMembro;
		const saiu = await exec.usarFerramenta(chamada({ id: '810000000000099999' }), 'buscar_produtos', {});
		ok(saiu.tipo === 'negado' && /não está mais neste servidor/.test(saiu.motivo), 'de novo: quem saiu do servidor não usa nada', texto(saiu));
	}

	// ---------- As regras do módulo que mudam no meio do caminho ----------
	{
		dadosDoKiro.mudarKiro(g.id, (c: any) => c.desligadas.push('resumo_de_vendas'));
		const s = await usar(dona, 'resumo_de_vendas');
		ok(s.tipo === 'negado' && /a equipe desligou \*\*Resumo de vendas\*\*/i.test(s.motivo), 'desligada: nem o dono usa', texto(s));
		dadosDoKiro.mudarKiro(g.id, (c: any) => void (c.desligadas = []));
		dadosDoKiro.mudarKiro(g.id, (c: any) => void (c.ativo = false));
		ok(/as ferramentas estão desligadas neste servidor/.test((await usar(dona, 'resumo_de_vendas')).motivo ?? ''), 'desligado: com o Kiro desligado, nenhuma ferramenta roda');
		dadosDoKiro.mudarKiro(g.id, (c: any) => void (c.ativo = true));
	}

	// ---------- O ritmo ----------
	{
		exec._esquecerUsos();
		const c = chamada(comum);
		const tipos: string[] = [];
		for (let k = 0; k < 16; k++) tipos.push((await exec.usarFerramenta(c, 'horario_do_atendimento', {})).tipo);
		igual(tipos.filter((t) => t === 'feito').length, 15, 'ritmo: 15 usos por minuto');
		const barrado = await exec.usarFerramenta(c, 'horario_do_atendimento', {});
		ok(barrado.tipo === 'negado' && /muitos pedidos em um minuto/.test(barrado.motivo), 'ritmo: o que passa disso espera', texto(barrado));
		igual((await exec.usarFerramenta(chamada(ana), 'horario_do_atendimento', {})).tipo, 'feito', 'ritmo: a conta é de cada pessoa');
		andar(MINUTO + 1000);
		igual((await exec.usarFerramenta(c, 'horario_do_atendimento', {})).tipo, 'feito', 'ritmo: um minuto depois, volta a poder');
	}

	// ---------- Os parâmetros ----------
	{
		const falta = await usar(ana, 'conferir_cupom');
		ok(falta.tipo === 'falta' && falta.motivo === 'Qual é o código do cupom?' && falta.parametro.nome === 'codigo', 'parâmetros: o que falta vira pergunta', texto(falta));
		const opcao = await usar(dona, 'pausar_vendas', { acao: 'explodir' });
		ok(opcao.tipo === 'falta' && /Dá para escolher: pausar, retomar\./.test(opcao.motivo), 'parâmetros: fora das opções, digo quais são', texto(opcao));
		igual((await usar(dona, 'pausar_vendas', { acao: ' PAUSAR ' })).tipo, 'confirmar', 'parâmetros: a opção vale com maiúsculas e espaços');
		const numero = await usar(suporte, 'mudar_encomenda', { encomenda: 'a primeira', acao: 'atender' });
		ok(numero.tipo === 'falta' && /Isso não parece um número/.test(numero.motivo), 'parâmetros: número de verdade', texto(numero));
		igual((await usar(suporte, 'mudar_encomenda', { encomenda: '#0002', acao: 'atender' })).tipo, 'confirmar', 'parâmetros: "#0002" é um número');
		// Uma pessoa: menção, ID, nome; e o que não dá para saber quem é
		for (const quem of [`<@${ana.id}>`, `<@!${ana.id}>`, ana.id, 'Ana Cliente', '@ana cliente']) igual((await usar(dona, 'ver_cliente', { pessoa: quem })).tipo, 'feito', `parâmetros: acha a pessoa por "${quem}"`);
		const ninguem = await usar(dona, 'ver_cliente', { pessoa: 'Fulano Inexistente' });
		ok(ninguem.tipo === 'falta' && /Não achei essa pessoa no servidor/.test(ninguem.motivo), 'parâmetros: um nome que não existe', texto(ninguem));
		usuario('810000000000000098', 'Ana Cliente');
		membro(g, '810000000000000098', []);
		const duas = await usar(dona, 'ver_cliente', { pessoa: 'Ana Cliente' });
		ok(duas.tipo === 'falta' && /mais de uma pessoa com esse nome/.test(duas.motivo), 'parâmetros: com duas pessoas iguais, pergunto qual', texto(duas));
		g.members.cache.delete('810000000000000098');
		// Letras invisíveis poderiam esconder algo de quem confirma
		const escondido = await usar(dona, 'enviar_mensagem', { canal: canais.avisos.id, texto: 'Oi\u202e\u200b gente\nsegunda linha' });
		const linhas = escondido.pedido?.mudanca.linhas.join('\n') ?? '';
		ok(escondido.tipo === 'confirmar' && !/[\u200b-\u200f\u202a-\u202e]/.test(linhas) && /gente\nsegunda linha/.test(linhas), 'parâmetros: tiro as letras invisíveis e mantenho as quebras de linha', JSON.stringify(linhas));
	}

	// ---------- As confirmações ----------
	{
		const pedir = () => usar(dona, 'pausar_vendas', { acao: 'pausar' });
		const s = await pedir();
		ok(s.tipo === 'confirmar' && !s.mudou && s.pedido.mudanca.linhas.length > 0 && !vendas().pausado, 'confirmar: mostra o que muda, e nada mudou ainda', JSON.stringify(s.pedido?.mudanca));
		// Outra pessoa clica
		const outra = await confirmar(adm, s);
		ok(outra.tipo === 'falha' && /já foi usada ou venceu/.test(outra.motivo) && !vendas().pausado, 'confirmar: outra pessoa não confirma por quem pediu', texto(outra));
		igual(confirmacoes.acharPedido(s.pedido.id, g.id, adm.id), 'de_outra_pessoa', 'confirmar: o pedido sabe de quem é');
		// Quem pediu confirma, uma vez só, mesmo com dois cliques juntos
		const dois = await Promise.all([confirmar(dona, s), confirmar(dona, s)]);
		igual(dois.map((x) => x.tipo).sort(), ['falha', 'feito'], 'confirmar: dois cliques juntos valem um');
		ok(vendas().pausado === true, 'confirmar: agora sim, as vendas pararam');
		const [linha] = await atividade('kiro.alteracao', 1);
		ok(/Confirmação:\S* sim, no botão/.test(linha.texto) && /Pausar/.test(linha.texto), 'confirmar: o registro diz como foi confirmado', linha.texto);
		// Vence em 5 minutos, e o registro conta que ninguém confirmou
		const relogio = globalThis.setTimeout;
		const vencimentos: (() => void)[] = [];
		globalThis.setTimeout = ((f: () => void, ms: number, ...a: any[]) => (ms === confirmacoes.VALE_POR + 1000 ? (vencimentos.push(f), { unref: () => undefined }) : relogio(f, ms, ...a))) as any;
		const velho = await usar(dona, 'pausar_vendas', { acao: 'retomar' });
		const semResposta = async () => (await atividade('kiro.cancelado')).filter((x: any) => /ninguém confirmou a tempo/.test(x.texto));
		igual(vencimentos.length, 1, 'confirmar: cada pedido tem hora para vencer');
		vencimentos[0]();
		await esperar(5);
		igual((await semResposta()).length, 0, 'confirmar: antes da hora, nada acontece');
		confirmacoes._envelhecerPedidos(5 * MINUTO + 1000);
		const venceu = await confirmar(dona, velho);
		ok(venceu.tipo === 'falha' && vendas().pausado === true, 'confirmar: depois de 5 minutos não vale', texto(venceu));
		vencimentos[0]();
		vencimentos[0]();
		await esperar(5);
		const vencidos = await semResposta();
		ok(vencidos.length === 1 && vencidos[0].texto.includes(dona.id) && /pausar_vendas/.test(vencidos[0].texto) && /Confirmação:\S* não/.test(vencidos[0].texto), 'confirmar: o que ninguém respondeu fica registrado, uma vez', vencidos.map((x: any) => x.texto));
		// O que foi confirmado não vira "sem resposta"
		const respondido = await usar(dona, 'pausar_vendas', { acao: 'retomar' });
		await confirmar(dona, respondido);
		confirmacoes._envelhecerPedidos(6 * MINUTO);
		vencimentos[1]();
		await esperar(5);
		igual((await semResposta()).length, 1, 'confirmar: o que foi confirmado não conta como sem resposta');
		globalThis.setTimeout = relogio;
		await fazer(dona, 'pausar_vendas', { acao: 'pausar' });
		// Algo mudou entre o pedido e a confirmação
		const estoque = await usar(suporte, 'mudar_encomenda', { encomenda: '1', acao: 'atender' });
		await fazer(adm, 'mudar_encomenda', { encomenda: '1', acao: 'atender' });
		const mudou = await confirmar(suporte, estoque);
		ok(mudou.tipo !== 'feito', 'confirmar: se outra pessoa já fez, não faço de novo', `${mudou.tipo}: ${texto(mudou)}`);
		const titulo = await usar(dona, 'fechar_todos_os_tickets', { motivo: 'fim do dia' });
		const terceiro = await abrirTicket(outro);
		const palavra = titulo.pedido.mudanca.palavra;
		const deNovo = await confirmar(dona, titulo, palavra);
		ok(deNovo.tipo === 'confirmar' && deNovo.mudou && /3/.test(deNovo.pedido.mudanca.titulo) && terceiro, 'confirmar: com mais um ticket aberto, mostro de novo em vez de fechar', `${deNovo.tipo}: ${texto(deNovo)}`);
		igual(Object.keys(mod('tickets/dados').lerTickets(g.id).abertos).length, 3, 'confirmar: nenhum ticket fechou');
		// Cancelar
		await exec.cancelarPedido(chamada(dona), deNovo.pedido);
		const cancelado = await confirmar(dona, deNovo, palavra);
		ok(cancelado.tipo === 'falha', 'confirmar: cancelado não vale mais', texto(cancelado));
		const [c] = await atividade('kiro.cancelado', 1);
		ok(/a pessoa cancelou: nada mudou/.test(c.texto) && /Confirmação:\S* não/.test(c.texto), 'confirmar: a desistência fica registrada', c.texto);
		await fazer(dona, 'pausar_vendas', { acao: 'retomar' });
		ok(!vendas().pausado, 'confirmar: retomou as vendas');
	}

	// ---------- As ações críticas ----------
	{
		const { cargosDaFuncao } = mod('permissoes');
		const dados = { acao: 'dar', cargo: `<@&${cargos.vip.id}>`, area: 'sorteios' };
		const s = await usar(ceo, 'mudar_permissao', dados);
		igual([s.tipo, s.pedido?.mudanca.palavra], ['confirmar', 'LIBERAR'], 'crítica: pede uma palavra digitada');
		// Só o botão não basta
		igual((await confirmar(ceo, s)).tipo, 'palavra_errada', 'crítica: confirmar sem digitar não vale');
		igual((await confirmar(ceo, s, 'sim')).tipo, 'palavra_errada', 'crítica: outra palavra não vale');
		// A palavra errada de outra pessoa não gasta as tentativas dela
		igual((await confirmar(adm, s, 'xxx')).tipo, 'falha', 'crítica: outra pessoa nem tenta');
		igual(cargosDaFuncao(g.id, 'sorteios'), [], 'crítica: nada mudou até aqui');
		const feito = await confirmar(ceo, s, '  liberar ');
		ok(feito.tipo === 'feito' && cargosDaFuncao(g.id, 'sorteios').includes(cargos.vip.id), 'crítica: com a palavra, a permissão muda', texto(feito));
		const [linha] = await atividade('kiro.critica', 1);
		ok(/sim, com a palavra digitada/.test(linha.texto) && /Nível identificado:\S* 1 · Proprietário \(CEO\)/.test(linha.texto), 'crítica: o registro tem o nível, o cargo e como confirmou', linha.texto);
		// Três erros e a confirmação acaba, com registro
		const t = await usar(ceo, 'mudar_permissao', { ...dados, acao: 'tirar' });
		for (const errada of ['a', 'b', 'c']) igual((await confirmar(ceo, t, errada)).tipo, 'palavra_errada', `crítica: "${errada}" não é a palavra`);
		const fim = await confirmar(ceo, t, 'TIRAR');
		ok(fim.tipo === 'falha' && cargosDaFuncao(g.id, 'sorteios').includes(cargos.vip.id), 'crítica: depois de 3 erros, nem a palavra certa vale', texto(fim));
		const [c] = await atividade('kiro.cancelado', 1);
		ok(/errou a palavra vezes demais: nada mudou/.test(c.texto), 'crítica: os 3 erros ficam registrados', c.texto);
		await fazer(ceo, 'mudar_permissao', { ...dados, acao: 'tirar' });
		igual(cargosDaFuncao(g.id, 'sorteios'), [], 'crítica: tirou a permissão');
		// O que o dono não faz sem querer
		for (const [cargo, tipo, motivo] of [['@everyone', 'falha', /todo mundo do servidor/], [cargos.deBot.id, 'falha', /é de um bot/], [cargos.ceo.id, 'negado', /acima do seu cargo mais alto/]] as const) {
			const x = await usar(ceo, 'mudar_permissao', { ...dados, cargo: cargo === '@everyone' ? g.id : cargo });
			ok(x.tipo === tipo && motivo.test(x.motivo), `crítica: não libera para ${cargo === '@everyone' ? cargo : g.roles.cache.get(cargo).name}`, texto(x));
		}
	}

	// ---------- Quando a ferramenta falha ----------
	{
		const { ErroDaFerramenta, FaltaSaber } = mod('kiro/tipos');
		const base = { nome: 'Teste', paraQue: 'uma ferramenta só destes testes', emoji: 'teste', categoria: 'consulta', nivel: 5 };
		registro.declararFerramentas(
			'Teste',
			{ ...base, id: 'teste_quebra', executar: () => { throw new TypeError(`segredo interno ${SEGREDOS.email}`); } },
			{ ...base, id: 'teste_explica', executar: () => { throw new ErroDaFerramenta('a loja não respondeu'); } },
			{ ...base, id: 'teste_demora', prazo: 0.03, executar: () => new Promise(() => undefined) },
			{ ...base, id: 'teste_demora_e_muda', categoria: 'alteracao', prazo: 0.03, mudanca: () => ({ titulo: 'Mudar', linhas: ['x'], botao: 'Mudar' }), executar: () => new Promise(() => undefined) },
			{ ...base, id: 'teste_pergunta', parametros: [{ nome: 'qual', oQue: 'qual deles' }], executar: () => { throw new FaltaSaber('qual', 'Qual deles?'); } },
			{ ...base, id: 'teste_sem_palavra', categoria: 'critica', mudanca: () => ({ titulo: 'Mudar', linhas: ['x'], botao: 'Mudar' }), executar: () => ({ resposta: 'fez' }) },
		);
		const quebra = await usar(ana, 'teste_quebra');
		ok(quebra.tipo === 'falha' && !/segredo|TypeError/.test(quebra.motivo) && /erro por dentro do bot/.test(quebra.motivo), 'falha: um erro do código não aparece para a pessoa', texto(quebra));
		const explica = await usar(ana, 'teste_explica');
		ok(explica.tipo === 'falha' && explica.motivo === 'a loja não respondeu', 'falha: o motivo conhecido aparece', texto(explica));
		const demora = await usar(ana, 'teste_demora');
		ok(demora.tipo === 'falha' && /a consulta não terminou em/.test(demora.motivo), 'falha: uma consulta que não termina é interrompida', texto(demora));
		const muda = await fazer(ana, 'teste_demora_e_muda');
		ok(muda.tipo === 'falha' && /Ela pode ter sido feita: confira antes/.test(muda.motivo), 'falha: uma ação sem resposta não é dada como feita nem como não feita', texto(muda));
		const pergunta = await usar(ana, 'teste_pergunta');
		ok(pergunta.tipo === 'falta' && pergunta.motivo === 'Qual deles?', 'falha: o que só se descobre no meio também vira pergunta', texto(pergunta));
		igual((await usar(ana, 'teste_sem_palavra')).tipo, 'falha', 'falha: uma ação crítica sem palavra não roda');
		const [linha] = await atividade('kiro.falha', 1);
		ok(/Resultado:\S* houve um erro por dentro do bot/.test(linha.texto) && !linha.texto.includes(SEGREDOS.email), 'falha: fica registrada, sem os detalhes', linha.texto);
	}

	// ---------- Os registros ----------
	{
		await usar(suporte, 'ver_cliente', { pessoa: ana.id }, { tipo: 'ticket', canalId: ticketDaAna.id, audiencia: 5, donoDoTicket: ana.id });
		await usar(ana, 'conferir_cupom', { codigo: 'BEMVINDO10' });
		const [cupom] = await atividade('kiro.consulta', 1);
		for (const [o_que, re] of Object.entries({ 'quem pediu': new RegExp(`<@${ana.id}>`), 'o Discord ID': new RegExp(`Discord ID:\\S* \`${ana.id}\``), 'o nível e o cargo': /Nível identificado:\S* 4 · Cliente \(Cliente\)/, 'a ferramenta': /Ferramenta:\S* .+ \(`conferir_cupom`\)/, 'os parâmetros': /Parâmetros:\S* codigo: BEMVINDO10/, 'onde foi': /Onde:\S* só para quem pediu/, 'a autorização': /Autorização:\S* autorizada/, 'a confirmação': /Confirmação:\S* não precisa \(consulta\)/, 'o resultado': /Resultado:\S* \S+/ })) ok(re.test(cupom.texto), `registro: diz ${o_que}`, cupom.texto);
		// O que a pessoa escreveu passa pela limpeza
		await usar(ana, 'buscar_produtos', { busca: `meu email é ${SEGREDOS.email} e a senha: Abc12345` });
		const [limpo] = await atividade('kiro.consulta', 1);
		ok(!limpo.texto.includes(SEGREDOS.email) && !limpo.texto.includes('Abc12345'), 'registro: sem e-mail e sem senha', limpo.texto);
		const [inventada] = await (async () => (await usar(comum, `inventada ${SEGREDOS.email}`), atividade('kiro.falha', 1)))();
		ok(/Ferramenta:\S* inventada/.test(inventada.texto), 'registro: uma ferramenta inventada também aparece', inventada.texto);
		ok(!inventada.texto.includes(SEGREDOS.email), 'registro: o nome inventado também passa pela limpeza', inventada.texto);
		// Quem tentou ver os dados de quem
		await usar(comum, 'meus_pedidos', { pessoa: ana.id });
		ok(new RegExp(`Parâmetros:\\S* pessoa: <@${ana.id}>`).test((await atividade('kiro.negado', 1))[0].texto), 'registro: num pedido negado, aparece de quem eram os dados');
		// Todos os usos ficam guardados, mesmo com o aviso desligado no canal
		const { moduloDeclarado } = mod('registro/registro');
		const doKiro = moduloDeclarado('kiro');
		const { definirLigados } = mod('logs/dados');
		const noCanal = () => canais.registros.mensagens.length;
		definirLigados(g, doKiro, doKiro.logs.map((e: any) => e.id).filter((x: string) => x !== 'consulta'));
		await atividade();
		const eram = noCanal();
		await usar(ana, 'conferir_cupom', { codigo: 'SILENCIO' });
		const [quieto] = await atividade('kiro.consulta', 1);
		ok(/SILENCIO/.test(quieto.texto) && noCanal() === eram, 'registro: com o aviso desligado no canal, o uso continua guardado', quieto.texto);
		definirLigados(g, doKiro, doKiro.logs.map((e: any) => e.id));
		await usar(ana, 'conferir_cupom', { codigo: 'COMAVISO' });
		await atividade();
		ok(noCanal() === eram + 1, 'registro: ligado, o aviso sai no canal', `${eram} → ${noCanal()}`);
	}

	// ---------- Onde cada resposta pode aparecer ----------
	{
		igual(niveis.audienciaDe(canais.geral), 5, 'onde: o canal geral é de todos');
		igual(niveis.audienciaDe(canais.clientes), 4, 'onde: o canal dos clientes');
		igual(niveis.audienciaDe(canais.equipe), 3, 'onde: o canal da equipe');
		igual(niveis.audienciaDe(canais.admins), 2, 'onde: o canal da administração');
		// O cargo de um bot é só dele: um bot que vê o canal não o abre para os membros
		const doBot = cargoNovo(g, '810000000000000450', 'Bot de Música', 3, 0n, true, { tags: { botId: '999999999999999998' } });
		canais.admins.permissionOverwrites.cache.set(doBot.id, { id: doBot.id, type: OverwriteType.Role, allow: new PermissionsBitField(P.ViewChannel), deny: new PermissionsBitField(0n) });
		igual(niveis.audienciaDe(canais.admins), 2, 'onde: o cargo de um bot não conta');
		canais.admins.permissionOverwrites.cache.delete(doBot.id);
		g.roles.cache.delete(doBot.id);
		const convidado = fechar(canal(g, '810000000000000300', 'reuniao', ChannelType.GuildText), cargos.gerente, comum);
		igual(niveis.audienciaDe(convidado), 5, 'onde: alguém convidado pelo nome conta como membro');
		convidado.permissionOverwrites.cache.set(comum.id, { id: comum.id, type: OverwriteType.Member, allow: new PermissionsBitField(0n), deny: new PermissionsBitField(P.ViewChannel) });
		igual(niveis.audienciaDe(convidado), 2, 'onde: alguém barrado pelo nome não conta');
		const achar = (id: string) => registro.acharFerramenta(id);
		const aparece = (id: string, c: any, quem: any) => niveis.apareceAqui(achar(id), niveis.lugarDoCanal(c), quem.id);
		igual([aparece('buscar_produtos', canais.geral, ana), aparece('estoque_da_loja', canais.geral, suporte), aparece('estoque_da_loja', canais.equipe, suporte), aparece('resumo_de_vendas', canais.equipe, adm), aparece('resumo_de_vendas', canais.admins, adm)], [true, false, true, false, true], 'onde: o resultado só aparece onde todos podem ver');
		igual([aparece('pedidos_pendentes', canais.admins, adm), aparece('ver_cliente', canais.equipe, suporte)], [false, false], 'onde: dado de cliente nunca aparece num canal');
		igual([aparece('meus_pedidos', canais.geral, ana), aparece('meus_pedidos', ticketDaAna, ana), aparece('meus_pedidos', ticketDaAna, adm)], [false, true, false], 'onde: os pedidos da pessoa só no ticket dela');
		mod('tickets/dados').mudarTickets(g.id, (d: any) => d.abertos[ticketDaAna.id].adicionados.push(comum.id));
		igual(aparece('meus_pedidos', ticketDaAna, ana), false, 'onde: com outra pessoa no ticket, nem ali');
		igual(niveis.apareceAqui(achar('pedidos_pendentes'), aSos, dona.id), true, 'onde: no /kiro, só quem pediu vê');
	}

	// ---------- A compra que só a loja conhece ----------
	{
		niveis._esquecerCompras();
		const s = await usar(duda, 'meus_pedidos');
		ok(s.tipo === 'feito' && /Minecraft Java/.test(JSON.stringify(s.resultado)), 'cliente novo: a loja confirma a compra na hora', texto(s));
		const [linha] = await atividade('kiro.consulta', 1);
		ok(/4 · Cliente/.test(linha.texto), 'cliente novo: vale como cliente no registro', linha.texto);
		igual((await usar(duda, 'tickets_abertos')).tipo, 'negado', 'cliente novo: não vira equipe');
		// A loja fora do ar não quer dizer que a compra não existe
		niveis._esquecerCompras();
		vitrine.fora = true;
		await usar(duda, 'meus_pedidos');
		vitrine.fora = false;
		igual((await usar(duda, 'meus_pedidos')).tipo, 'feito', 'cliente novo: com a loja de volta, funciona sem esperar');
	}

	// ---------- A memória ----------
	{
		const falar = (quem: any, disse: string, respondi: string, viu = 5) => memoria.anotarConversa(g.id, quem.id, disse, respondi, viu);
		const lembra = (quem: any, audiencia = 0) => memoria.emFalas(memoria.lembrarAqui(g.id, quem.id, { tipo: audiencia ? 'canal' : 'comando', canalId: canais.geral.id, audiencia })).map((f: any) => f.texto).join(' | ');
		falar(ana, 'gosto de Valorant', 'Boa escolha!');
		falar(ana, 'e os meus pedidos?', 'Você tem 2 compras.', 0);
		falar(suporte, 'e o estoque?', '1 produto está sem estoque.', 3);
		falar(comum, 'qual o horário?', 'A equipe responde assim que pode.');
		const deAna = lembra(ana);
		ok(/Valorant/.test(deAna) && /2 compras/.test(deAna) && !/horário/.test(deAna), 'memória: cada pessoa tem a sua', deAna);
		const noCanal = lembra(ana, 5);
		ok(/Valorant/.test(noCanal) && !/2 compras|meus pedidos/.test(noCanal), 'memória: o que era só dela não volta num canal', noCanal);
		igual([0, 1, 2, 3, 4, 5].map((n) => /sem estoque/.test(lembra(suporte, n))), [true, true, true, true, false, false], 'memória: o que foi dito no canal da equipe não volta num canal mais aberto');
		// No disco
		mod('armazenamento').salvarPendencias?.();
		const disco = readFileSync(`${process.env.DATA_DIR}/dados.json`, 'utf8');
		ok(disco.includes('kiro_memoria') && !/gosto de Valorant|2 compras/.test(disco), 'memória: no disco, só cifrada');
		falar(ana, `meu email é ${SEGREDOS.email} e meu cpf ${SEGREDOS.pix}`, 'Entendi.');
		const limpa = lembra(ana);
		ok(!limpa.includes(SEGREDOS.email) && !limpa.includes(SEGREDOS.pix), 'memória: sem e-mail e sem CPF', limpa);
		// De quem e de que canal se fala fica: sem isso, a pergunta seguinte não teria resposta
		falar(suporte, `e a garantia do <@${ana.id}>?`, `Combinado em <#${canais.equipe.id}>.`, 3);
		ok(lembra(suporte).includes(`<@${ana.id}>`) && lembra(suporte).includes(`<#${canais.equipe.id}>`), 'memória: a pessoa e o canal de que se fala ficam', lembra(suporte));
		// Preferências
		igual(['Prefere respostas curtas', 'minha senha é 1234', 'meu email é a@b.com', 'cartão 4111', 'oi', 'x'.repeat(200)].map((t) => memoria.preferenciaServe(t) !== null), [true, false, false, false, false, false], 'memória: preferência sensível não é guardada');
		igual(memoria.guardarPreferencia(g.id, ana.id, 'Prefere respostas curtas'), 'guardada', 'memória: guarda uma preferência');
		for (let k = 0; k < 7; k++) memoria.guardarPreferencia(g.id, ana.id, `Gosta do jogo ${k}`);
		igual(memoria.guardarPreferencia(g.id, ana.id, 'Gosta de mais um jogo'), 'cheia', 'memória: no máximo 8 preferências');
		igual(memoria.lerMemoriaDe(g.id, comum.id).preferencias, [], 'memória: a preferência de uma pessoa não aparece para outra');
		// Prazos
		memoria.guardarTarefa(g.id, ana.id, { ferramenta: 'conferir_garantia', valores: { pessoa: outro.id }, falta: 'produto', viu: 0 });
		igual(memoria.lembrarAqui(g.id, ana.id, aSos).tarefa.valores, { pessoa: outro.id }, 'memória: a tarefa pela metade');
		const aberta = memoria.lembrarAqui(g.id, ana.id, { tipo: 'canal', canalId: canais.geral.id, audiencia: 5 }).tarefa;
		igual([aberta.ferramenta, aberta.valores], ['conferir_garantia', {}], 'memória: num canal, a tarefa que começou em particular continua sem os dados dela');
		memoria.guardarTarefa(g.id, comum.id, { ferramenta: 'conferir_cupom', valores: { codigo: 'NATAL', produto: SEGREDOS.email }, falta: 'produto', viu: 5 });
		igual(memoria.lerMemoriaDe(g.id, comum.id).tarefa.valores, { codigo: 'NATAL' }, 'memória: um dado pessoal não fica na tarefa pela metade');
		andar(61 * MINUTO);
		igual(memoria.lerMemoriaDe(g.id, ana.id).tarefa, null, 'memória: a tarefa vence em 1 hora');
		andar(DIA);
		igual(lembra(ana), '', 'memória: a conversa vence em 24 horas');
		igual(memoria.lerMemoriaDe(g.id, ana.id).preferencias.length, 8, 'memória: as preferências ficam');
		// Esquecer, com a confirmação
		const s = await fazer(ana, 'esquecer_de_mim');
		ok(s.tipo === 'feito' && memoria.lerMemoriaDe(g.id, ana.id).preferencias.length === 0, 'memória: esquece tudo quando a pessoa pede', texto(s));
		ok(memoria.lerMemoriaDe(g.id, comum.id), 'memória: a dos outros continua');
		// Outro servidor não vê nada
		const outroServidor = criarServidor('830000000000000001', 'Outro', dona.id);
		memoria.guardarPreferencia(g.id, ana.id, 'Prefere respostas curtas');
		igual(memoria.lerMemoriaDe(outroServidor.id, ana.id).preferencias, [], 'memória: não passa de um servidor para outro');
	}
}, { errosEsperados: /Kiro: a ferramenta "teste_|a loja não respondeu/ });
