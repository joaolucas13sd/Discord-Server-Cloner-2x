import { ButtonStyle, ChannelSelectMenuBuilder, FileUploadBuilder, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { escrito } from '../logs/registrar';
import { problemaDoCargoDeMembro, explicarProblemaDoCargo } from '../membros/cargo';
import { ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeMudarCargos } from '../permissoes';
import { conexaoDoSite } from '../site/fila';
import { imagemDoFormulario } from '../util/links';
import { servidorPronto } from '../util/discord';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import {
	FLAGS_PAINEL_NOVO,
	TIPOS_DE_CANAL,
	botao,
	botaoLink,
	campo,
	container,
	linha,
	lista,
	maiuscula,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	separador,
	texto,
	trecho,
	valorDoCampo,
	type Interacao,
	type Painel,
} from '../util/ui';
import { ErroDeUsuario, corHex, explicarErro, lerCorHex } from '../util/validacao';
import { conferirSegredo, faltaNoLogin } from './acoes';
import { aplicarATodos, definirCanais, definirCargos, definirValidade, mudar, problemasDoAuth } from './ajustes';
import { abrirBanco, bancoRecuperado, problemaDoBanco } from './banco';
import { acertarPendentes } from './cargos';
import { contagem, quantasPendentes } from './contas';
import {
	CERTO_PADRAO,
	ERRO_PADRAO,
	MAX_CARGOS,
	MAX_PAINEIS,
	VALIDADES,
	aparenciaPadrao,
	clientIdEmUso,
	credenciais,
	guardarSegredo,
	lerAplicativo,
	lerConfig,
	mudarAplicativo,
	mudarConfig,
	segredoIlegivel,
	segredoNoEnv,
} from './dados';
import { anotar, estatisticas } from './eventos';
import { ID_AUTH } from './ids';
import { problemaDoSegredo, retornosDoPortal } from './oauth';
import { atualizarPaineis, mensagemDoPainel, paineisNoAr } from './paineis';
import { tratarPessoas } from './painel-pessoas';
import { encerrarSessoes, sessoesAbertas } from './sessoes';
import { atualizarPagina, enderecoDeRetorno, lerRetorno, problemaDoWorker } from './site';

/** O painel do Auth (/painel → Auth ou /auth): o login do Discord, o que aparece nos canais, os cargos e as mensagens. */

const quando = (em: number) => `<t:${segundos(em)}:R>`;
const mencoes = (ids: readonly string[]) => ids.map((id) => `<@&${id}>`).join(' ');

export function resumoDoAuth(guild: Guild): string {
	if (!lerConfig(guild.id).ativo) return 'desligado';
	if (problemaDoBanco() || faltaNoLogin(guild.client.user.id).length) return 'ligado, mas ninguém consegue se verificar';
	return `ligado · ${plural(contagem(guild.id).ativa, 'conta verificada', 'contas verificadas')}`;
}

/** Outros módulos põem botões na tela inicial (a migração). */
const botoesDaTela: ((guild: Guild) => { linha: string; botao: ReturnType<typeof botao> })[] = [];
export const acrescentarNoInicio = (f: (typeof botoesDaTela)[number]) => void botoesDaTela.push(f);

export function painelAuth(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const fora = problemaDoBanco();
	const falta = faltaNoLogin(guild.client.user.id);
	const n = fora ? null : contagem(guild.id);
	const noAr = paineisNoAr(guild);
	const pendentes = fora ? 0 : quantasPendentes(guild.id);
	const mais = botoesDaTela.map((f) => f(guild));
	const recuperado = bancoRecuperado();
	const atencao = [
		...(c.ativo ? problemasDoAuth(guild) : falta.map((f) => `falta ${f}`)),
		...(c.ultimoErro ? [`${c.ultimoErro.motivo} (${quando(c.ultimoErro.em)})`] : []),
		...(recuperado ? [`o banco do Auth estragou ${quando(recuperado.em)}: ${recuperado.de ? `voltei para a cópia de ${recuperado.de.slice(5, 15)}` : 'não havia cópia, e comecei outro'}`] : []),
	];
	return painel(
		container([
			texto([`## ${icone('verificado')} Auth`, '-# As pessoas confirmam a conta com o login oficial do Discord e ganham acesso ao servidor. Não guardo senha, e-mail nem token de ninguém.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(c.ativo ? 'ligar' : 'pausar')} **Verificação** · ${c.ativo ? 'ligada' : 'desligada'}`,
					`${icone('chave')} **Login do Discord** · ${falta.length ? 'ainda não está pronto' : 'pronto'}`,
					`${icone('cargo')} **Quem se verifica** · ${c.dar.length ? `ganha ${mencoes(c.dar)}` : 'não ganha nenhum cargo'}${c.tirar.length ? ` e perde ${mencoes(c.tirar)}` : ''}`,
					`${icone('canal')} **Painel** · ${noAr.length ? `em ${noAr.map((id) => `<#${id}>`).join(' ')}` : 'em nenhum canal ainda'}`,
					...(n ? [`${icone('usuarios')} **Contas** · ${plural(n.ativa, 'verificada', 'verificadas')}${n.expirada ? ` · ${plural(n.expirada, 'vencida', 'vencidas')}` : ''}${n.desvinculada ? ` · ${plural(n.desvinculada, 'desvinculada', 'desvinculadas')}` : ''}${pendentes ? ` · ${pendentes} esperando cargo` : ''}`] : []),
					...mais.map((x) => x.linha),
				].join('\n'),
			),
			...(atencao.length ? [texto(atencao.slice(0, 5).map((t) => `-# ${icone('aviso')} ${trecho(t, 300)}`).join('\n'))] : []),
			separador(),
			linha(
				botao(ID_AUTH.app, 'OAuth2', { emoji: icone('chave') }),
				botao(ID_AUTH.aparencia, 'Painel no canal', { emoji: icone('aparencia') }),
				botao(ID_AUTH.cargos, 'Cargos', { emoji: icone('cargo') }),
				botao(ID_AUTH.mensagens, 'Mensagens', { emoji: icone('texto') }),
				botao(`${ID_LOG.ver}:auth`, 'Canais de log', { emoji: icone('logs') }),
			),
			linha(
				botao(ID_AUTH.usuarios, 'Usuários', { emoji: icone('usuarios'), desativado: !!fora }),
				botao(ID_AUTH.estatisticas, 'Estatísticas', { emoji: icone('grafico'), desativado: !!fora }),
				botao(`${ID_AUTH.historico}:todos:0`, 'Histórico', { emoji: icone('historico'), desativado: !!fora }),
				botao(`${ID_AUTH.historico}:erros:0`, 'Erros', { emoji: icone('aviso'), desativado: !!fora }),
				...mais.map((x) => x.botao),
			),
		]),
		linha(
			botao(ID_AUTH.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_AUTH.reiniciar, 'Reiniciar processos', { emoji: icone('repetir') }),
			voltarPara(ID_PAINEL.inicio),
		),
	);
}

// ---------- O login do Discord ----------

function painelAplicativo(guild: Guild, dono: boolean, aviso?: string): Painel {
	const eu = guild.client.user.id;
	const d = lerAplicativo();
	const id = clientIdEmUso(eu);
	const retorno = enderecoDeRetorno();
	const temSegredo = !!credenciais(eu);
	const segredo = segredoNoEnv() ? 'no arquivo .env' : segredoIlegivel() ? 'não consigo mais abrir: cole de novo' : temSegredo ? 'guardado, cifrado' : 'falta colar';
	const passos = [
		...(conexaoDoSite() || d.retorno ? [] : ['Conecte o site em **Configurações → Encomendas do site → Conexão com o site**. É por ele que o login volta para mim.']),
		`Abra o portal do Discord e, em **OAuth2 → Redirects**, adicione o endereço de retorno${retorno ? ' acima' : ''} e salve.`,
		'Na mesma página, copie o **Client Secret** e cole aqui, em **Client ID e Secret**.',
		'Toque em **Testar**.',
	];
	return painel(
		container([
			texto([`## ${icone('chave')} Login do Discord (OAuth2)`, '-# Vale para todos os servidores deste bot, e só o dono do bot muda.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('robo')} **Client ID** · \`${id}\`${id === eu ? ' (o aplicativo do próprio bot)' : ''}`,
					`${icone('cadeado')} **Client Secret** · ${segredo}`,
					`${icone(!d.conferido ? 'info' : d.conferido.problema ? 'aviso' : 'sucesso')} **Última conferência** · ${d.conferido ? `${d.conferido.problema ?? 'o Discord aceitou'} (${quando(d.conferido.em)})` : 'nenhuma ainda'}`,
					`${icone('globo')} **Endereço de retorno**${d.retorno ? ' (próprio)' : ''}`,
				].join('\n'),
			),
			texto(retorno ? `\`\`\`\n${retorno}\n\`\`\`` : ruim('o site ainda não está conectado')),
			...(temSegredo && !d.conferido?.problema ? [] : [separador(), texto(['### Como preparar', ...passos.map((p, k) => `${k + 1}. ${p}`)].join('\n'))]),
			separador(),
			linha(
				botao(ID_AUTH.appEditar, 'Client ID e Secret', { estilo: ButtonStyle.Primary, emoji: icone('chave'), desativado: !dono || segredoNoEnv() }),
				botao(ID_AUTH.appTestar, 'Testar', { estilo: ButtonStyle.Success, emoji: icone('teste'), desativado: !temSegredo }),
				botao(ID_AUTH.appRetorno, 'Endereço próprio', { emoji: icone('link'), desativado: !dono }),
				botaoLink('Portal do Discord', `https://discord.com/developers/applications/${id}/oauth2`, icone('globo')),
			),
		]),
		linha(voltarPara(ID_AUTH.inicio), ...(d.segredo ? [botao(ID_AUTH.appEsquecer, 'Esquecer o Client Secret', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !dono })] : [])),
	);
}

const modalDoAplicativo = (idAtual: string) =>
	new ModalBuilder()
		.setCustomId(ID_AUTH.appSalvar)
		.setTitle('Client ID e Client Secret')
		.addLabelComponents(
			rotulo('Client ID', 'Vazio = o aplicativo do próprio bot, que é o mais simples.').setTextInputComponent(campo('id', { max: 22, valor: idAtual })),
			rotulo('Client Secret', 'Portal do Discord → OAuth2 → Client Secret. Fica cifrado, e ninguém consegue ver depois.').setTextInputComponent(campo('segredo', { max: 100, dica: 'Vazio = continuar com o que já está guardado' })),
		);

/** Confere com o Discord antes de guardar: um segredo errado não substitui o que funciona. */
async function salvarAplicativo(i: Interacao, id: string, segredo: string): Promise<string> {
	const eu = i.client.user.id;
	if (id && !/^\d{15,22}$/.test(id)) return ruim('o Client ID tem só números, de 15 a 22. Ele está em OAuth2, no portal do Discord');
	if (segredo && !/^[\w-]{20,100}$/.test(segredo)) return ruim('isso não parece um Client Secret: ele tem 32 letras e números, sem espaços. Não confunda com o token do bot');
	const clientId = id || eu;
	const novo = segredo || credenciais(eu)?.segredo;
	if (!novo) return ruim('cole também o Client Secret');
	const problema = await problemaDoSegredo({ clientId, segredo: novo }, enderecoDeRetorno() ?? 'https://discord.com/auth/retorno');
	if (problema && /recusou o Client/.test(problema)) return ruim('o Discord recusou esse par de Client ID e Client Secret, e não guardei nada. Gere outro segredo em **Reset Secret** e copie na hora');
	if (segredo) guardarSegredo(segredo);
	mudarAplicativo((d) => {
		d.clientId = clientId === eu ? null : clientId;
		d.conferido = problema ? null : { em: Date.now(), problema: null };
	});
	anotar(i.guild, 'admin', { por: i.user.id, detalhe: segredo ? 'trocou o Client Secret do login' : 'trocou o Client ID do login' });
	return problema ? ruim(`guardei, mas não consegui conferir agora: ${problema}. Toque em **Testar** daqui a pouco`) : bom('Guardado. O Discord aceitou o Client ID e o Client Secret.');
}

/** Tudo o que o login precisa, um por um. */
async function testar(i: Interacao): Promise<string> {
	const eu = i.client.user.id;
	const retorno = enderecoDeRetorno();
	const id = clientIdEmUso(eu);
	const [site, segredo, portal] = await Promise.all([problemaDoWorker(), conferirSegredo(eu), id === eu ? retornosDoPortal(i.client) : null]);
	const linha = (nome: string, problema: string | null, certo: string) => `${icone(problema ? 'aviso' : 'sucesso')} **${nome}** · ${problema ?? certo}`;
	const noPortal = !retorno
		? 'falta conectar o site'
		: portal && !portal.includes(retorno)
			? 'falta adicionar o endereço de retorno em **OAuth2 → Redirects** no portal do Discord (e salvar)'
			: null;
	if (!site && retorno) await atualizarPagina(i.guild.name).catch(() => null);
	return [
		linha('Site', site, 'as páginas do login estão no ar'),
		linha('Client Secret', segredo, 'o Discord aceitou'),
		linha('Endereço de retorno', noPortal, portal ? 'está no portal do Discord' : 'não consigo ver o portal deste aplicativo: confira se o endereço está em **OAuth2 → Redirects**'),
		...(!site && !segredo && !noPortal ? [bom('Tudo pronto para as pessoas se verificarem.')] : []),
	].join('\n');
}

// ---------- O painel nos canais ----------

function painelAparencia(guild: Guild, aviso?: string): Painel {
	const { aparencia: a, paineis } = lerConfig(guild.id);
	const imagem = a.imagem ? ('arquivo' in a.imagem ? trecho(a.imagem.nome, 60) : 'um link') : 'nenhuma';
	return painel(
		container([
			texto([`## ${icone('aparencia')} Painel no canal`, '-# A mensagem com o botão de verificar. Mudou algo aqui, os painéis publicados mudam na hora.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('texto')} **Título** · ${trecho(a.titulo, 100)}`,
					`${icone('editar')} **Texto** · ${trecho(a.texto, 200)}`,
					`${icone('verificado')} **Botão** · ${trecho(a.botao, 80)}`,
					`${icone('ajuda')} **Por que verificar?** · ${a.porque ? trecho(a.porque, 120) : 'sem esse botão'}`,
					`${icone('aparencia')} **Cor** · ${a.cor === null ? 'a do tema' : corHex(a.cor)} · **Imagem** · ${imagem}`,
					`${icone('canal')} **Publicado em** · ${paineis.length ? paineis.map((p) => (guild.channels.cache.has(p.canalId) ? `<#${p.canalId}>` : 'um canal apagado')).join(' ') : 'nenhum canal'}`,
				].join('\n'),
			),
			separador(),
			linha(new ChannelSelectMenuBuilder().setCustomId(ID_AUTH.publicar).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder(`Canais com o painel (até ${MAX_PAINEIS})`).setMinValues(0).setMaxValues(MAX_PAINEIS).setDefaultChannels(paineis.map((p) => p.canalId).filter((id) => guild.channels.cache.has(id)))),
			linha(
				botao(ID_AUTH.textos, 'Textos e cor', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
				botao(ID_AUTH.imagem, 'Imagem', { emoji: icone('imagem') }),
				...(a.imagem ? [botao(ID_AUTH.semImagem, 'Tirar a imagem', { emoji: icone('lixeira') })] : []),
				botao(ID_AUTH.previa, 'Ver como fica', { emoji: icone('olho') }),
				botao(ID_AUTH.padrao, 'Voltar ao padrão', { emoji: icone('restaurar') }),
			),
		]),
		linha(voltarPara(ID_AUTH.inicio), botao(ID_AUTH.atualizar, 'Atualizar nos canais', { emoji: icone('repetir'), desativado: !paineis.length })),
	);
}

const VARIAVEIS = 'Dá para usar {servidor}.';
function modalDosTextos(guildId: string) {
	const { aparencia: a } = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(ID_AUTH.textosSalvar)
		.setTitle('Painel de verificação')
		.addLabelComponents(
			rotulo('Título', VARIAVEIS).setTextInputComponent(campo('titulo', { max: 100, obrigatorio: true, valor: a.titulo })),
			rotulo('Texto', VARIAVEIS).setTextInputComponent(campo('texto', { longo: true, max: 1500, obrigatorio: true, valor: a.texto })),
			rotulo('Texto do botão').setTextInputComponent(campo('botao', { max: 40, obrigatorio: true, valor: a.botao })),
			rotulo('Por que verificar?', 'Quem toca nesse botão lê isto. Vazio = sem o botão.').setTextInputComponent(campo('porque', { longo: true, max: 1500, valor: a.porque })),
			rotulo('Cor da barra', 'Um código como #5865F2. Vazio = a cor do tema.').setTextInputComponent(campo('cor', { max: 7, valor: a.cor === null ? '' : corHex(a.cor) })),
		);
}

/** Depois de mudar a aparência: o que está nos canais muda junto. */
async function comOsPaineis(guild: Guild, feito: string): Promise<string> {
	const erros = await atualizarPaineis(guild);
	return erros.length ? ruim(`${feito}, mas ${erros[0]}`) : bom(`${feito}.`);
}

// ---------- Cargos ----------

const nomeDaValidade = (d: number | null) => (d === null ? 'não vence' : d === 365 ? '1 ano' : `${d} dias`);

function painelCargos(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const existem = (ids: string[]) => ids.filter((id) => guild.roles.cache.has(id));
	const problemas = [...c.dar, ...c.tirar].flatMap((id) => {
		const p = problemaDoCargoDeMembro(guild, guild.roles.cache.get(id));
		return p ? [explicarProblemaDoCargo(p, `<@&${id}>`, 'a quem se verifica')] : [];
	});
	return painel(
		container([
			texto([`## ${icone('cargo')} Cargos da verificação`, '-# Só mexo nestes cargos: os outros que a pessoa tem não mudam.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('entrada')} **Quem se verifica ganha** · ${c.dar.length ? mencoes(c.dar) : 'nenhum cargo'}`,
					`${icone('saida')} **Quem se verifica perde** · ${c.tirar.length ? mencoes(c.tirar) : 'nenhum cargo'}`,
					`${icone('boas_vindas')} **Quem entra sem estar verificado** · ${c.naEntrada ? `recebe ${c.tirar.length ? mencoes(c.tirar) : 'os cargos da segunda lista (ainda vazia)'}` : 'não recebe nada'}`,
					`${icone('calendario')} **A verificação** · ${c.validade === null ? 'não vence' : `vale por ${nomeDaValidade(c.validade)}`}${c.validade === null ? '' : c.tirarAoVencer ? ', e depois os cargos saem' : ', e os cargos ficam mesmo depois de vencer'}`,
				].join('\n'),
			),
			...(problemas.length ? [texto(problemas.slice(0, 4).map((p) => `-# ${icone('aviso')} ${p}`).join('\n'))] : []),
			separador(),
			linha(new RoleSelectMenuBuilder().setCustomId(ID_AUTH.dar).setPlaceholder('Quem se verifica ganha…').setMinValues(0).setMaxValues(MAX_CARGOS).setDefaultRoles(existem(c.dar))),
			linha(new RoleSelectMenuBuilder().setCustomId(ID_AUTH.tirar).setPlaceholder('Quem se verifica perde… (ex.: Não verificado)').setMinValues(0).setMaxValues(MAX_CARGOS).setDefaultRoles(existem(c.tirar))),
			linha(lista(ID_AUTH.validade, ...VALIDADES.map((d) => opcao(String(d ?? 0), d === null ? 'A verificação não vence' : `Vale por ${nomeDaValidade(d)}`, { emoji: icone('calendario'), padrao: d === c.validade })))),
			linha(
				botao(ID_AUTH.naEntrada, c.naEntrada ? 'Não dar cargo a quem entra' : 'Dar o cargo a quem entra', { emoji: icone('boas_vindas'), desativado: !c.naEntrada && !c.tirar.length }),
				...(c.validade === null ? [] : [botao(ID_AUTH.aoVencer, c.tirarAoVencer ? 'Manter os cargos ao vencer' : 'Tirar os cargos ao vencer', { emoji: icone('ampulheta') })]),
				botao(ID_AUTH.aplicarATodos, 'Aplicar a todos', { emoji: icone('usuarios'), desativado: !!problemaDoBanco() || !(c.dar.length || c.tirar.length) }),
				...(c.dar.length ? [] : [botao(ID_AUTH.criarCargo, 'Criar o cargo Verificado', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: !podeMudarCargos(member) })]),
			),
		]),
		linha(voltarPara(ID_AUTH.inicio)),
	);
}

async function criarCargoVerificado(i: Interacao): Promise<string> {
	if (!podeMudarCargos(i.member, i.memberPermissions ?? undefined)) return ruim('só quem tem a permissão **Gerenciar cargos** cria um cargo por aqui');
	const existente = i.guild.roles.cache.find((r) => r.name === 'Verificado' && !r.managed);
	try {
		const cargo = existente ?? (await i.guild.roles.create({ name: 'Verificado', permissions: [], reason: `Auth: pedido por ${i.user.username}` }));
		const aviso = definirCargos(i.guild, 'dar', [cargo.id], { member: i.member, permissoes: i.memberPermissions ?? i.member.permissions });
		return existente ? aviso : `${aviso}\n-# ${icone('info')} Agora diga, em cada canal, o que o cargo **Verificado** pode ver.`;
	} catch (e) {
		return ruim(`não consegui criar o cargo: ${explicarErro(e)}`);
	}
}

// ---------- Mensagens ----------

function painelMensagens(guild: Guild, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	return painel(
		container([
			texto([`## ${icone('texto')} Mensagens da verificação`, '-# O que a pessoa lê quando termina, no Discord e na página do navegador.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`${icone('sucesso')} **Deu certo**${c.certo ? '' : ' (padrão)'}\n>>> ${c.certo || CERTO_PADRAO}`),
			texto(`${icone('aviso')} **Não deu certo**${c.erro ? '' : ' (padrão)'}\n>>> ${c.erro || ERRO_PADRAO}`),
			texto('-# Dá para usar **{servidor}** nas duas, **{pessoa}** e **{cargos}** na primeira, e **{motivo}** na segunda.'),
		]),
		linha(voltarPara(ID_AUTH.inicio), botao(ID_AUTH.mensagensEditar, 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar') })),
	);
}
function modalDasMensagens(guildId: string) {
	const c = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(ID_AUTH.mensagensSalvar)
		.setTitle('Mensagens da verificação')
		.addLabelComponents(
			rotulo('Quando dá certo', 'Vazio = a mensagem padrão. Aceita {servidor}, {pessoa} e {cargos}.').setTextInputComponent(campo('certo', { longo: true, max: 500, valor: c.certo || CERTO_PADRAO })),
			rotulo('Quando não dá certo', 'Vazio = a mensagem padrão. Aceita {servidor} e {motivo}.').setTextInputComponent(campo('erro', { longo: true, max: 400, valor: c.erro || ERRO_PADRAO })),
		);
}

// ---------- Estatísticas ----------

const BARRA = 12;
function painelEstatisticas(guild: Guild): Painel {
	const n = contagem(guild.id);
	const e = estatisticas(guild.id);
	const maior = Math.max(1, ...e.porDia.map((d) => d.n));
	const taxa = e.iniciadas ? Math.round((e.concluidas / e.iniciadas) * 100) : null;
	const tempo = e.tempoMedio === null ? 'nenhuma ainda' : e.tempoMedio < 90_000 ? `${Math.max(1, Math.round(e.tempoMedio / 1000))} segundos` : `${Math.round(e.tempoMedio / 60_000)} minutos`;
	return painel(
		container([
			texto(`## ${icone('grafico')} Estatísticas do Auth`),
			separador(),
			texto(
				[
					`${icone('usuarios')} **Contas verificadas** · ${n.ativa} (vencidas: ${n.expirada} · desvinculadas: ${n.desvinculada})`,
					`${icone('calendario')} **Verificações** · ${e.hoje} em 24 horas · ${e.semana} em 7 dias · ${e.mes} em 30 dias`,
					`${icone('sucesso')} **De quem começou, terminou** · ${taxa === null ? 'ninguém começou nos últimos 30 dias' : `${taxa}% (${e.concluidas} de ${e.iniciadas}, em 30 dias)`}`,
					`${icone('cronometro')} **Tempo médio** · ${tempo}`,
					`${icone('play')} **No meio de um login agora** · ${sessoesAbertas(guild.id)}`,
				].join('\n'),
			),
			separador(),
			texto(['### Verificações por dia', '```', ...e.porDia.map((d) => `${d.dia.slice(8)}/${d.dia.slice(5, 7)} ${'█'.repeat(d.n ? Math.max(1, Math.round((d.n / maior) * BARRA)) : 0).padEnd(BARRA, '·')} ${d.n}`), '```'].join('\n')),
			...(e.motivos.length ? [texto(['### Por que não deu certo (30 dias)', ...e.motivos.map((m) => `• ${escrito(m.motivo, 120)}: ${m.n}`)].join('\n'))] : []),
		]),
		linha(voltarPara(ID_AUTH.inicio), botao(ID_AUTH.estatisticas, 'Atualizar', { emoji: icone('repetir') })),
	);
}

// ---------- Ações ----------

async function ligar(i: Interacao): Promise<string> {
	const { guild } = i;
	const c = lerConfig(guild.id);
	const por = i.user.id;
	if (c.ativo) {
		mudar(guild, por, 'verificação desligada', (x) => (x.ativo = false));
		return bom('Desliguei. Quem já se verificou continua com os cargos, e o botão do painel avisa que está desligada.');
	}
	const falta = faltaNoLogin(guild.client.user.id);
	if (falta.length) return ruim(`não liguei: falta ${falta[0]}`);
	const site = await problemaDoWorker();
	if (site) return ruim(`não liguei: as páginas do login não estão no ar. ${maiuscula(site)}`);
	// O nome que as páginas mostram; sem ele, elas funcionam do mesmo jeito
	await atualizarPagina(guild.name).catch(() => null);
	mudar(guild, por, 'verificação ligada', (x) => {
		x.ativo = true;
		x.ultimoErro = null;
	});
	const proximo = [...(c.dar.length ? [] : ['escolha em **Cargos** o que a pessoa ganha']), ...(paineisNoAr(guild).length ? [] : ['publique o painel em **Painel no canal**'])];
	return bom(`Liguei.${proximo.length ? ` Agora ${proximo.join(' e ')}.` : ''}`);
}

/** Recomeça o que estiver travado, sem mexer em quem já se verificou. */
async function reiniciar(i: Interacao): Promise<string> {
	const { guild } = i;
	const banco = problemaDoBanco() ? abrirBanco() : true;
	if (!banco) return ruim(`o banco do Auth continua fechado: ${problemaDoBanco()}`);
	const encerradas = encerrarSessoes(guild.id);
	const certas = await acertarPendentes((id) => (id === guild.id ? servidorPronto(i.client, id) : undefined));
	const erros = await atualizarPaineis(guild);
	anotar(guild, 'admin', { por: i.user.id, detalhe: 'reiniciou os processos da verificação' });
	const site = await problemaDoWorker();
	mudarConfig(guild.id, (c) => (c.ultimoErro = null));
	return [
		bom(`Reiniciei: ${plural(encerradas, 'login aberto encerrado', 'logins abertos encerrados')}, ${plural(certas, 'conta com os cargos em dia', 'contas com os cargos em dia')}.`),
		...erros.map((e) => ruim(e)),
		...(site ? [ruim(site)] : []),
	].join('\n');
}

const SO_O_DONO = 'só o dono do bot muda o login do Discord: ele vale para todos os servidores';

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('auth:')) return false;
	const { guild, member } = i;
	const inicio = (aviso?: string) => mostrar(i, painelAuth(member, aviso));
	const quem = { member, permissoes: i.memberPermissions ?? member.permissions };
	const dono = () => ehDonoDoBot(i.client, i.user.id);
	const aplicativo = async (aviso?: string) => mostrar(i, painelAplicativo(guild, await dono(), aviso));
	const acao = i.customId.split(':').slice(0, 2).join(':');
	switch (acao) {
		case ID_AUTH.inicio:
			await inicio();
			break;
		case ID_AUTH.ligar:
			if (!i.isModalSubmit()) await i.deferUpdate();
			await inicio(await ligar(i));
			break;
		case ID_AUTH.reiniciar:
			await mostrar(
				i,
				painelConfirmar({
					titulo: 'Reiniciar os processos?',
					linhas: ['Encerro os logins que estão abertos (quem estiver no meio toca no botão de novo), tento de novo os cargos que faltaram, confiro o site e atualizo os painéis.', 'Quem já se verificou não perde nada.'],
					sim: { id: ID_AUTH.reiniciarSim, rotulo: 'Reiniciar', estilo: ButtonStyle.Primary, emoji: icone('repetir') },
					nao: { id: ID_AUTH.inicio },
					emoji: icone('repetir'),
					emojiVoltar: icone('voltar'),
					cor: 0xfee75c,
				}),
			);
			break;
		case ID_AUTH.reiniciarSim:
			if (!i.isModalSubmit()) await i.deferUpdate();
			await inicio(await reiniciar(i));
			break;

		case ID_AUTH.app:
			await aplicativo();
			break;
		case ID_AUTH.appEditar:
			if (!i.isButton()) break;
			if (!(await dono())) await aplicativo(ruim(SO_O_DONO));
			else await i.showModal(modalDoAplicativo(lerAplicativo().clientId ?? ''));
			break;
		case ID_AUTH.appSalvar:
			if (!i.isModalSubmit()) break;
			await i.deferUpdate();
			await aplicativo((await dono()) ? await salvarAplicativo(i, valorDoCampo(i, 'id').trim(), valorDoCampo(i, 'segredo').trim()) : ruim(SO_O_DONO));
			break;
		case ID_AUTH.appTestar:
			if (!i.isModalSubmit()) await i.deferUpdate();
			await aplicativo(await testar(i));
			break;
		case ID_AUTH.appRetorno:
			if (!i.isButton()) break;
			if (!(await dono())) await aplicativo(ruim(SO_O_DONO));
			else
				await i.showModal(
					new ModalBuilder()
						.setCustomId(ID_AUTH.appRetornoSalvar)
						.setTitle('Endereço de retorno próprio')
						.addLabelComponents(
							rotulo('Endereço', 'Um domínio da loja apontado para o mesmo Worker. Vazio = o endereço do próprio Worker.').setTextInputComponent(campo('endereco', { max: 200, dica: 'https://login.sualoja.com.br', valor: lerAplicativo().retorno ?? '' })),
						),
				);
			break;
		case ID_AUTH.appRetornoSalvar: {
			if (!i.isModalSubmit()) break;
			const digitado = valorDoCampo(i, 'endereco').trim();
			const retorno = digitado ? lerRetorno(digitado) : null;
			if (!(await dono())) await aplicativo(ruim(SO_O_DONO));
			else if (digitado && !retorno) await aplicativo(ruim('esse endereço não serve: use só o domínio, com https (ex.: https://login.sualoja.com.br)'));
			else {
				mudarAplicativo((d) => (d.retorno = retorno));
				anotar(guild, 'admin', { por: i.user.id, detalhe: 'trocou o endereço de retorno do login' });
				await aplicativo(bom(`Endereço de retorno trocado. Adicione o novo em **OAuth2 → Redirects**, no portal do Discord, e toque em **Testar**.`));
			}
			break;
		}
		case ID_AUTH.appEsquecer:
			await mostrar(
				i,
				painelConfirmar({
					titulo: 'Esquecer o Client Secret?',
					linhas: ['Ninguém consegue se verificar até você colar outro, em nenhum servidor.', 'Quem já se verificou não perde nada.'],
					sim: { id: ID_AUTH.appEsquecerSim, rotulo: 'Sim, esquecer', emoji: icone('lixeira') },
					nao: { id: ID_AUTH.app },
					emoji: icone('lixeira'),
					emojiVoltar: icone('voltar'),
				}),
			);
			break;
		case ID_AUTH.appEsquecerSim:
			if (!(await dono())) await aplicativo(ruim(SO_O_DONO));
			else {
				guardarSegredo(null);
				anotar(guild, 'admin', { por: i.user.id, detalhe: 'apagou o Client Secret do login' });
				await aplicativo(bom('Esqueci o Client Secret.'));
			}
			break;

		case ID_AUTH.aparencia:
			await mostrar(i, painelAparencia(guild));
			break;
		case ID_AUTH.publicar:
			if (!i.isChannelSelectMenu()) break;
			await i.deferUpdate();
			await mostrar(i, painelAparencia(guild, await definirCanais(guild, i.values, i.user.id)));
			break;
		case ID_AUTH.atualizar:
			if (!i.isModalSubmit()) await i.deferUpdate();
			await mostrar(i, painelAparencia(guild, await comOsPaineis(guild, 'Painéis atualizados')));
			break;
		case ID_AUTH.previa:
			await i.reply({ ...mensagemDoPainel(guild), flags: FLAGS_PAINEL_NOVO });
			break;
		case ID_AUTH.textos:
			if (i.isButton()) await i.showModal(modalDosTextos(guild.id));
			break;
		case ID_AUTH.textosSalvar: {
			if (!i.isModalSubmit()) break;
			const v = (id: string) => valorDoCampo(i, id).trim();
			const cor = v('cor') ? lerCorHex(v('cor')) : null;
			if (v('cor') && cor === null) {
				await mostrar(i, painelAparencia(guild, ruim('essa cor não serve: use um código como #5865F2. Não mudei nada')));
				break;
			}
			await i.deferUpdate();
			const padrao = aparenciaPadrao();
			mudar(guild, i.user.id, 'textos do painel de verificação', (c) => Object.assign(c.aparencia, { titulo: v('titulo') || padrao.titulo, texto: v('texto') || padrao.texto, botao: v('botao') || padrao.botao, porque: v('porque'), cor }));
			await mostrar(i, painelAparencia(guild, await comOsPaineis(guild, 'Textos salvos')));
			break;
		}
		case ID_AUTH.imagem:
			if (i.isButton())
				await i.showModal(
					new ModalBuilder()
						.setCustomId(ID_AUTH.imagemSalvar)
						.setTitle('Imagem do painel')
						.addLabelComponents(
							rotulo('Arquivo', 'PNG, JPG, GIF ou WebP.').setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMinValues(0).setMaxValues(1)),
							rotulo('Ou um link direto').setTextInputComponent(campo('link', { max: 500, dica: 'https://… .png' })),
						),
				);
			break;
		case ID_AUTH.imagemSalvar: {
			if (!i.isModalSubmit()) break;
			let aviso: string;
			try {
				const imagem = await imagemDoFormulario(i);
				if (!imagem) aviso = ruim('envie um arquivo ou cole um link');
				else {
					mudar(guild, i.user.id, 'imagem do painel de verificação', (c) => (c.aparencia.imagem = imagem));
					if (!i.deferred) await i.deferUpdate();
					aviso = await comOsPaineis(guild, 'Imagem salva');
				}
			} catch (e) {
				if (!(e instanceof ErroDeUsuario)) throw e;
				aviso = ruim(e.message);
			}
			await mostrar(i, painelAparencia(guild, aviso));
			break;
		}
		case ID_AUTH.semImagem:
			if (!i.isModalSubmit()) await i.deferUpdate();
			mudar(guild, i.user.id, 'imagem do painel de verificação', (c) => (c.aparencia.imagem = null));
			await mostrar(i, painelAparencia(guild, await comOsPaineis(guild, 'Tirei a imagem')));
			break;
		case ID_AUTH.padrao:
			await mostrar(
				i,
				painelConfirmar({
					titulo: 'Voltar ao painel padrão?',
					linhas: ['Os textos, a cor e a imagem que você escolheu são apagados. Os canais em que ele está não mudam.'],
					sim: { id: ID_AUTH.padraoSim, rotulo: 'Sim, voltar ao padrão', emoji: icone('restaurar') },
					nao: { id: ID_AUTH.aparencia },
					emoji: icone('restaurar'),
					emojiVoltar: icone('voltar'),
				}),
			);
			break;
		case ID_AUTH.padraoSim:
			if (!i.isModalSubmit()) await i.deferUpdate();
			mudar(guild, i.user.id, 'painel de verificação de volta ao padrão', (c) => (c.aparencia = aparenciaPadrao()));
			await mostrar(i, painelAparencia(guild, await comOsPaineis(guild, 'O painel voltou ao padrão')));
			break;

		case ID_AUTH.cargos:
			await mostrar(i, painelCargos(member));
			break;
		case ID_AUTH.dar:
		case ID_AUTH.tirar:
			if (i.isRoleSelectMenu()) await mostrar(i, painelCargos(member, definirCargos(guild, acao === ID_AUTH.dar ? 'dar' : 'tirar', i.values, quem)));
			break;
		case ID_AUTH.naEntrada: {
			const c = mudar(guild, i.user.id, 'cargo de quem entra sem se verificar', (x) => (x.naEntrada = !x.naEntrada));
			await mostrar(i, painelCargos(member, bom(c.naEntrada ? 'Quem entrar sem estar verificado recebe os cargos da segunda lista.' : 'Quem entra não recebe mais esses cargos.')));
			break;
		}
		case ID_AUTH.validade: {
			const dias = i.isStringSelectMenu() ? Number(i.values[0]) || null : null;
			if (VALIDADES.includes(dias)) await mostrar(i, painelCargos(member, definirValidade(guild, dias, i.user.id)));
			break;
		}
		case ID_AUTH.aoVencer: {
			const c = mudar(guild, i.user.id, 'cargos quando a verificação vence', (x) => (x.tirarAoVencer = !x.tirarAoVencer));
			await mostrar(i, painelCargos(member, bom(c.tirarAoVencer ? 'Quando vencer, a pessoa perde os cargos da verificação.' : 'Quando vencer, a pessoa continua com os cargos.')));
			break;
		}
		case ID_AUTH.aplicarATodos: {
			const n = problemaDoBanco() ? 0 : aplicarATodos(guild, i.user.id);
			await mostrar(i, painelCargos(member, n ? bom(`Vou conferir os cargos de ${plural(n, 'conta verificada', 'contas verificadas')}, aos poucos.`) : ruim('ninguém está verificado ainda')));
			break;
		}
		case ID_AUTH.criarCargo:
			if (!i.isModalSubmit()) await i.deferUpdate();
			await mostrar(i, painelCargos(member, await criarCargoVerificado(i)));
			break;

		case ID_AUTH.mensagens:
			await mostrar(i, painelMensagens(guild));
			break;
		case ID_AUTH.mensagensEditar:
			if (i.isButton()) await i.showModal(modalDasMensagens(guild.id));
			break;
		case ID_AUTH.mensagensSalvar: {
			if (!i.isModalSubmit()) break;
			// A mensagem padrão não fica gravada: se ela melhorar numa versão nova, o servidor ganha a nova
			const v = (id: string, padrao: string) => (valorDoCampo(i, id).trim() === padrao ? '' : valorDoCampo(i, id).trim());
			mudar(guild, i.user.id, 'mensagens da verificação', (c) => Object.assign(c, { certo: v('certo', CERTO_PADRAO), erro: v('erro', ERRO_PADRAO) }));
			await mostrar(i, painelMensagens(guild, bom('Mensagens salvas.')));
			break;
		}

		case ID_AUTH.estatisticas:
			await (problemaDoBanco() ? inicio() : mostrar(i, painelEstatisticas(guild)));
			break;
		default:
			return tratarPessoas(i, acao);
	}
	return true;
}
