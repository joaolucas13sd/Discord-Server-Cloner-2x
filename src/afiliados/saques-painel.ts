import { ButtonStyle, ChannelSelectMenuBuilder, ModalBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { lerValor, valorDigitavel } from '../leilao/dados';
import { formatarPreco } from '../loja/ereemby';
import { COR_DO_LOG, escrito, registrarEvento, verMensagem } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { bom, caber, plural, ruim, segundos, voltarPara } from '../util/texto';
import { TIPOS_DE_CANAL, botao, campo, container, emCodigo, linha, lista, maiuscula, opcao, painel, responder, rotulo, segurar, separador, texto, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, problema } from './banco';
import { lerConfig, mudarConfig } from './dados';
import { ID_AFL, ID_SAQ } from './ids';
import { FILTROS, SITUACOES, TIPOS_DE_CHAVE, contarSaques, decidir, decisoesJa, dmDo, emAberto, impedeDecidir, listarSaques, numeroDo, passosDo, quantosSaques, repetirDms, valorDo, verSaque, type Decisao, type Filtro, type PassoDoSaque, type Saque } from './saques';
import { canalDosSaques, definirCanalDosSaques, mostrarSaque, prepararCanalDosSaques, problemaDoCanalDosSaques } from './saques-canal';
import { rodadaDosSaques } from './saques-motor';
import { buscarSaquesJa, situacaoDosSaques } from './saques-leitor';
import { chaveDoSaque, contarDecisao } from './saques-site';
import { quemE } from './vendas';

/** Os botões da mensagem de cada saque e o painel deles (/painel → Configurações → Afiliados → Saques). Quem chega aqui já passou pela função "saques" (src/comandos.ts). */

/** O limite do site. */
const MAX_MOTIVO = 300;
const SEM_BANCO = () => `o banco dos afiliados não abriu (${problema()})`;
const so = (t: string): Painel => painel(container([texto(t)]));

// ---------- O começo ----------

export function resumoDosSaques(guild: Guild): string {
	if (!lerConfig(guild.id).saquesAtivo) return 'desligados';
	if (problema()) return 'parados: o banco não abriu';
	const n = contarSaques(guild.id);
	const partes = [n.aguardando && `${n.aguardando.toLocaleString('pt-BR')} aguardando aprovação`, n.aprovados && `${n.aprovados.toLocaleString('pt-BR')} para pagar (${formatarPreco(n.aPagar)})`].filter(Boolean);
	return `ligados · ${partes.join(' · ') || 'nenhum em aberto'}${problemaDoCanalDosSaques(guild) ? ` · ${icone('aviso')} confira o canal` : ''}`;
}

export function painelSaques(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const site = situacaoDosSaques(guild.id);
	const semBanco = !!problema();
	const n = semBanco ? null : contarSaques(guild.id);
	const canal = canalDosSaques(guild);
	const doCanal = c.saquesAtivo || c.saquesCanal ? problemaDoCanalDosSaques(guild) : null;
	const problemas = [...(semBanco ? [SEM_BANCO()] : []), ...(doCanal ? [doCanal] : [])];
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_SAQ.canal).setPlaceholder('Canal dos saques').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	return painel(
		container([
			texto([`## ${icone('moedas')} Saques dos afiliados`, '-# Cada saque pedido no site vira uma mensagem num canal privado, com os botões para aprovar, registrar o pagamento ou rejeitar.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.saquesAtivo ? 'pausar' : problemas.length || !site.bom ? 'aviso' : 'ligar')} **Recebimento** · ${c.saquesAtivo ? 'ligado' : 'desligado: os saques esperam no site'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}`,
					...(n
						? [
								`${icone('dinheiro')} **Saques** · ${n.aguardando.toLocaleString('pt-BR')} aguardando · ${n.aprovados.toLocaleString('pt-BR')} para pagar (${formatarPreco(n.aPagar)}) · ${plural(n.pagos, 'pago', 'pagos')}`,
								...(n.decisoes ? [`-# ${icone('relogio')} ${plural(n.decisoes, 'decisão espera', 'decisões esperam')} o site confirmar. Tento sozinho.`] : []),
								...(n.falhas ? [`-# ${icone('aviso')} ${plural(n.falhas, 'DM não chegou', 'DMs não chegaram')}.`] : []),
							]
						: []),
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
			linha(menu),
			texto(`-# ${icone('info')} O bot não faz Pix: quem paga é a equipe. A chave aparece só na mensagem do canal, e some quando o saque termina.`),
		]),
		linha(
			botao(ID_SAQ.ligar, c.saquesAtivo ? 'Desligar' : 'Ligar', { estilo: c.saquesAtivo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.saquesAtivo ? 'pausar' : 'ligar') }),
			botao(`${ID_SAQ.lista}:abertos:0`, 'Ver os saques', { estilo: ButtonStyle.Primary, emoji: icone('dinheiro'), desativado: semBanco }),
			...(canal ? [] : [botao(ID_SAQ.criarCanal, 'Criar o canal', { emoji: icone('canal') })]),
			...(n?.falhas ? [botao(ID_SAQ.repetir, 'Repetir as DMs', { emoji: icone('email') })] : []),
			botao(ID_SAQ.atualizar, 'Atualizar', { emoji: icone('repetir') }),
		),
		linha(voltarPara(podeUsar(member, 'afiliados') ? ID_AFL.inicio : podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio)),
	);
}

// ---------- A lista e o histórico ----------

const NA_PAGINA = 8;
const NOME_DO_FILTRO: Record<Filtro, string> = { abertos: 'Em aberto', todos: 'Todos' };

function painelLista(guildId: string, filtro: Filtro, pagina: number): Painel {
	const total = quantosSaques(guildId, filtro);
	const paginas = Math.max(1, Math.ceil(total / NA_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const saques = listarSaques(guildId, filtro, p, NA_PAGINA);
	const outro: Filtro = filtro === 'abertos' ? 'todos' : 'abertos';
	return painel(
		container([
			texto(`## ${icone('dinheiro')} Saques · ${NOME_DO_FILTRO[filtro].toLowerCase()}\n-# ${total ? `${plural(total, 'saque', 'saques')} · página ${p + 1} de ${paginas}` : 'Nenhum saque aqui.'}`),
			...(saques.length
				? [
						separador(),
						texto(saques.map((s) => `${SITUACOES[s.situacao].emoji} **${valorDo(s)}** · ${quemE(s)}\n-# ${numeroDo(s.id)} · <t:${segundos(s.pedido)}:d> · ${SITUACOES[s.situacao].nome}${s.quer ? ' · esperando o site' : ''}`).join('\n')),
						linha(lista(ID_SAQ.ver, ...saques.map((s) => opcao(s.id, `#${s.id}`, { descricao: `${valorDo(s)} · ${SITUACOES[s.situacao].nome}` }))).setPlaceholder('Ver o histórico de um saque')),
					]
				: []),
		]),
		linha(
			...(paginas > 1 ? [botao(`${ID_SAQ.lista}:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }), botao(`${ID_SAQ.lista}:${filtro}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 })] : []),
			botao(`${ID_SAQ.lista}:${outro}:0`, NOME_DO_FILTRO[outro], { emoji: icone('historico') }),
			voltarPara(ID_SAQ.inicio),
		),
	);
}

function passo(p: PassoDoSaque): string {
	const quem = p.por ? `<@${p.por}>` : p.tipo === 'situacao' ? `no painel do site` : null;
	const nome = p.situacao ? SITUACOES[p.situacao].nome : '';
	const oQue = { recebido: '💸 Saque solicitado', situacao: `${p.situacao && SITUACOES[p.situacao].emoji} ${nome}`, recusa: `${icone('aviso')} O site não aceitou “${nome}”`, alerta: `${icone('aviso')} Atenção` }[p.tipo];
	return `<t:${segundos(p.em)}:f> · **${oQue}**${quem ? ` · ${quem}` : ''}${p.texto ? `\n-# ${escrito(p.texto, 500)}` : ''}`;
}

/** O saque e tudo o que aconteceu com ele. A chave aparece escondida: inteira, só na mensagem do canal. */
function painelSaque(s: Saque): Painel {
	const { emoji, nome } = SITUACOES[s.situacao];
	const dm = dmDo(s, s.situacao);
	const daDm = dm && { enviado: 'enviada', esperando: 'na fila', sem_aviso: 'não foi mandada', falhou: 'não chegou' }[dm.estado];
	const passos = passosDo(s);
	const cabem = caber([...passos].reverse().map(passo), 2400).reverse();
	return painel(
		container([
			texto(
				[
					`## ${icone('dinheiro')} Saque ${numeroDo(s.id)}`,
					`${emoji} **${nome}**${s.quer ? `, esperando o site confirmar: ${SITUACOES[s.quer].nome.toLowerCase()}` : ''}`,
					`**Afiliado:** ${quemE(s)}`,
					`**Valor:** ${valorDo(s)}`,
					`**Chave Pix:** ${s.chaveTipo ? `${TIPOS_DE_CHAVE[s.chaveTipo][0]}, ` : ''}${s.chaveCurta ? emCodigo(s.chaveCurta, 140) : 'não informada'}`,
					...(daDm ? [`**DM ao afiliado:** ${daDm}${dm.erro ? ` (${escrito(dm.erro, 200)})` : ''}`] : []),
					...(s.mensagem && s.canal ? [verMensagem(s.guild, s.canal, s.mensagem)] : []),
				].join('\n'),
			),
			separador(),
			texto([`### Histórico`, ...(cabem.length < passos.length ? ['-# Os mais antigos não couberam.'] : []), ...cabem].join('\n')),
		]),
		linha(voltarPara(`${ID_SAQ.lista}:${emAberto(s.situacao) ? 'abertos' : 'todos'}:0`)),
	);
}

// ---------- Os três botões ----------

const modalPago = (s: Saque) =>
	new ModalBuilder()
		.setCustomId(`${ID_SAQ.pagar}:${s.id}`)
		.setTitle(`Já fez o Pix de ${valorDo(s)}?`.slice(0, 45))
		.addLabelComponents(rotulo('Quanto você transferiu?', 'Só confirme depois de fazer o Pix. O bot não transfere nada.').setTextInputComponent(campo('valor', { obrigatorio: true, max: 20, dica: `Ex.: ${valorDigitavel(s.valor)}` })));
const modalRejeitar = (s: Saque) =>
	new ModalBuilder()
		.setCustomId(`${ID_SAQ.rejeitar}:${s.id}`)
		.setTitle('Rejeitar o saque')
		.addLabelComponents(rotulo('Motivo', 'O afiliado lê este texto na DM e no site. Não rejeite se o Pix já foi feito.').setTextInputComponent(campo('motivo', { longo: true, obrigatorio: true, max: MAX_MOTIVO, dica: 'Ex.: a chave Pix não foi encontrada' })));

const miolo = (t: string) => t.toLowerCase().replace(/[^a-z0-9@]/g, '');

/** Guarda a decisão, conta ao site e só diz que valeu se ele confirmou. */
async function fazer(i: Interacao, s: Saque, para: Decisao, motivo: string | null = null): Promise<void> {
	if (!i.deferred) await segurar(i);
	const impede = decidir(i.guildId, s.id, para, { id: i.user.id, nome: i.member.displayName }, motivo);
	if (impede) {
		await mostrarSaque(i.guild, s.id);
		return void (await responder(i, so(ruim(impede))));
	}
	await contarDecisao(i.guild, s.id);
	await mostrarSaque(i.guild, s.id);
	const agora = verSaque(i.guildId, s.id)!;
	const feito = {
		aprovado: 'Aprovei o saque. O pagamento ainda não está feito: transfira o Pix e toque em **PAGAMENTO REALIZADO**.',
		pago: 'Registrei o pagamento.',
		rejeitado: 'Rejeitei o saque.',
	}[para];
	const naDm = s.pessoa ? ' O afiliado recebe a DM em instantes.' : ' Ele não conectou o Discord no site: avise por outro meio.';
	const aviso =
		agora.situacao === para
			? agora.recusa
				? ruim(agora.recusa)
				: bom(`${feito}${naDm}`)
			: agora.quer
				? `${icone('relogio')} Guardei, mas o site não confirmou ainda. Tento sozinho até dar certo, e o saque só muda quando ele confirmar.${para === 'pago' ? ' **Não pague de novo.**' : ''}`
				: ruim(agora.recusa ?? 'o saque mudou enquanto isso: confira a mensagem dele');
	await responder(i, so(aviso));
	void rodadaDosSaques(i.client);
}

async function decisao(i: Interacao, para: Decisao, id: string): Promise<unknown> {
	const s = verSaque(i.guildId, id);
	if (!s) return responder(i, so(ruim('não achei esse saque')));
	const impede = impedeDecidir(s, para);
	if (impede) {
		await segurar(i);
		// A mensagem que a pessoa vê pode estar atrasada
		await mostrarSaque(i.guild, s.id);
		return responder(i, so(ruim(impede)));
	}
	if (para === 'aprovado') return i.isModalSubmit() ? undefined : fazer(i, s, para);
	if (!i.isModalSubmit()) return i.showModal(para === 'pago' ? modalPago(s) : modalRejeitar(s));
	if (para === 'pago') {
		const valor = lerValor(valorDoCampo(i, 'valor'));
		if (valor === null) return responder(i, so(ruim(`não entendi o valor. Escreva só o número, como ${valorDigitavel(s.valor)}. Nada mudou`)));
		if (valor !== s.valor) return responder(i, so(ruim(`o saque é de ${valorDo(s)}, e você escreveu ${formatarPreco(valor, s.moeda)}. Nada mudou: confira o Pix que você fez`)));
		return fazer(i, s, para);
	}
	const motivo = valorDoCampo(i, 'motivo').trim();
	if (!motivo) return responder(i, so(ruim('escreva o motivo da rejeição. Nada mudou')));
	await segurar(i);
	const chave = await chaveDoSaque(i.guild, s);
	// O motivo vai para a DM, os registros e o histórico: a chave não pode ir junto
	if (chave && miolo(motivo).includes(miolo(chave))) return responder(i, so(ruim('não escreva a chave Pix no motivo: ele fica nos registros. Nada mudou')));
	return fazer(i, s, para, motivo);
}

// ---------- O painel ----------

const registrarAjuste = (i: Interacao, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(i.guild, 'afiliados.ajustes', { por: i.user.id, cor, linhas: [['O que mudou', oQue]] });
const criar = (i: Interacao) => prepararCanalDosSaques(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`));

async function verAgora(i: Interacao) {
	buscarSaquesJa();
	if (!problema()) decisoesJa(i.guildId);
	await rodadaDosSaques(i.client);
}

async function ligar(i: Interacao): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).saquesAtivo) {
		mudarConfig(guild.id, (c) => void (c.saquesAtivo = false));
		registrarAjuste(i, 'saques dos afiliados desligados', COR_DO_LOG.atencao);
		return bom('Desliguei. Os saques novos esperam na fila do site, e os botões param de funcionar.');
	}
	if (problema() && !abrir()) return ruim(`não liguei: ${SEM_BANCO()}`);
	const doCanal = canalDosSaques(guild) ? '' : `\n${await criar(i)}`;
	mudarConfig(guild.id, (c) => void (c.saquesAtivo = true));
	registrarAjuste(i, 'saques dos afiliados ligados', COR_DO_LOG.bom);
	await verAgora(i);
	const site = situacaoDosSaques(guild.id);
	return `${bom('Liguei.')}${doCanal}${site.bom ? '' : `\n${icone('info')} Site: ${site.texto}.`}`;
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('saq:')) return false;
	await tratar(i);
	return true;
}

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = '', y = ''] = i.customId.split(':');
	const inicio = (aviso?: string) => responder(i, painelSaques(member, aviso));
	const DECISAO_DO_BOTAO: Record<string, Decisao> = { [ID_SAQ.aprovar]: 'aprovado', [ID_SAQ.pagar]: 'pago', [ID_SAQ.rejeitar]: 'rejeitado' };
	const para = DECISAO_DO_BOTAO[`saq:${nome}`];
	if (para) {
		if (problema()) return responder(i, so(ruim(SEM_BANCO())));
		if (!lerConfig(guild.id).saquesAtivo) return responder(i, so(ruim('os saques estão desligados. Ligue em Configurações → Afiliados → Saques')));
		return decisao(i, para, x);
	}
	if (i.isModalSubmit()) return inicio();
	switch (`saq:${nome}`) {
		case ID_SAQ.ligar:
			await segurar(i);
			return inicio(await ligar(i));
		case ID_SAQ.canal: {
			if (!i.isChannelSelectMenu()) return inicio();
			await segurar(i);
			const aviso = definirCanalDosSaques(guild, i.values[0] ?? null);
			registrarAjuste(i, i.values[0] ? `canal dos saques: <#${i.values[0]}>` : 'sem canal dos saques');
			await rodadaDosSaques(i.client);
			return inicio(aviso);
		}
		case ID_SAQ.criarCanal:
			await segurar(i);
			{
				const aviso = await criar(i);
				await rodadaDosSaques(i.client);
				return inicio(aviso);
			}
		case ID_SAQ.lista:
			return problema() ? inicio(ruim(SEM_BANCO())) : responder(i, painelLista(guild.id, Object.hasOwn(FILTROS, x) ? (x as Filtro) : 'abertos', Number(y) || 0));
		case ID_SAQ.ver: {
			const s = i.isStringSelectMenu() && !problema() ? verSaque(guild.id, i.values[0]) : null;
			return s ? responder(i, painelSaque(s)) : inicio(ruim('não achei esse saque'));
		}
		case ID_SAQ.repetir: {
			await segurar(i);
			if (problema()) return inicio(ruim(SEM_BANCO()));
			const n = repetirDms(guild.id);
			if (n) registrarAjuste(i, `${plural(n, 'DM de saque pedida', 'DMs de saque pedidas')} de novo`);
			await rodadaDosSaques(i.client);
			return inicio(n ? bom(`Tentei ${plural(n, 'DM', 'DMs')} de novo.`) : `${icone('info')} Não há DM para mandar de novo.`);
		}
		case ID_SAQ.atualizar:
			await segurar(i);
			await verAgora(i);
			return inicio();
		default:
			return inicio();
	}
}
