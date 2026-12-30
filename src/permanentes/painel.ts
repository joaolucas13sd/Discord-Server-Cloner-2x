import { ButtonStyle, ModalBuilder, type Guild, type Message } from 'discord.js';
import { ID_BACKUP } from '../backup/ids';
import { icone } from '../emojis';
import { sumiu } from '../util/discord';
import { bom, caber, emPartes, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL, botao, botaoLink, campo, canalDeTexto, container, encurtar, linha, lista, mostrar, opcao, painel, rotulo, separador, texto, trecho, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { apagarLinha, linhaDaMensagem, linhaPorId, linhasDe, problema, voltasDe, type ArquivoGuardado, type Linha, type Situacao } from './banco';
import { interativos } from './copia';
import { cuidarDasMensagens, porQueNaoGuardar, registrarPermanente, semVolta, situacaoAgora, sincronizar } from './registro';
import { oQueFalta, restaurarMensagens, type ResultadoDasMensagens } from './restaurar';

/** Proteção → Backup → Mensagens: o que está guardado, o que falta nos canais, e trazer de volta. */

const POR_PAGINA = 25;
const quando = (em: number) => `<t:${segundos(em)}:R>`;
const NA_LISTA: Record<Situacao, { icone: Parameters<typeof icone>[0]; nome: string }> = {
	no_ar: { icone: 'cor_verde', nome: 'no canal' },
	apagada: { icone: 'cor_vermelho', nome: 'apagada' },
	perdida: { icone: 'cor_vermelho', nome: 'foi embora com o canal' },
};
const tipoDe = (l: Linha) => (l.tipo === 'painel' ? 'Painel' : 'Anúncio');

/** O que falta vem primeiro; depois, do mais novo para o mais antigo. */
const emOrdem = (guild: Guild): Linha[] => linhasDe(guild.id).filter((l) => !semVolta(l)).sort((a, b) => Number(situacaoAgora(guild, a) === 'no_ar') - Number(situacaoAgora(guild, b) === 'no_ar') || b.criada - a.criada);

export function telaMensagens(guild: Guild, { aviso, pagina = 0 }: { aviso?: string; pagina?: number } = {}): Painel {
	sincronizar(guild);
	const linhas = emOrdem(guild);
	const { paineis, perdidos, apagados } = oQueFalta(guild);
	const anuncios = perdidos.length + apagados.length;
	const paginas = emPartes(linhas, POR_PAGINA);
	const p = Math.min(Math.max(pagina, 0), Math.max(paginas.length - 1, 0));
	const daPagina = paginas[p] ?? [];
	const noAr = linhas.filter((l) => situacaoAgora(guild, l) === 'no_ar');
	const dizer = (ls: Linha[]) => `${plural(ls.filter((l) => l.tipo === 'painel').length, 'painel', 'painéis')} e ${plural(ls.filter((l) => l.tipo === 'anuncio').length, 'anúncio', 'anúncios')}`;
	const falha = problema();
	const topo = [`## ${icone('chat')} Mensagens permanentes`, '-# Os painéis, os anúncios e os posts que eu mantenho nos canais. Guardo uma cópia de cada um, e numa restauração eles voltam com os botões funcionando.', ...(aviso ? [aviso] : []), ...(falha ? [ruim(`não consigo abrir o registro das mensagens: ${falha}`)] : [])];
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(`**Nos canais:** ${dizer(noAr)}\n**Faltando:** ${linhas.length > noAr.length ? dizer(linhas.filter((l) => !noAr.includes(l))) : 'nada'}`),
			...(daPagina.length ? [separador(), texto(caber(daPagina.map((l) => `- ${icone(NA_LISTA[situacaoAgora(guild, l)].icone)} **${trecho(l.nome, 60)}** em ${guild.channels.cache.has(l.canal) ? `<#${l.canal}>` : `#${trecho(l.canalNome ?? 'canal apagado', 40)}`}${situacaoAgora(guild, l) === 'no_ar' ? '' : ` · ${NA_LISTA[situacaoAgora(guild, l)].nome}`}`), 3000).join('\n'))] : []),
			...(paginas.length > 1 ? [texto(`-# Página ${p + 1} de ${paginas.length}`)] : []),
		]),
		...(daPagina.length ? [linha(lista(ID_BACKUP.msgVer, ...daPagina.map((l) => opcao(String(l.id), encurtar(l.nome, 90), { emoji: icone(NA_LISTA[situacaoAgora(guild, l)].icone), descricao: encurtar(`${tipoDe(l)} · #${guild.channels.cache.get(l.canal)?.name ?? l.canalNome ?? 'canal apagado'}`, 90) }))).setPlaceholder('Ver uma mensagem'))] : []),
		linha(
			botao(ID_BACKUP.msgPaineis, `Reconstruir painéis${paineis.length ? ` (${paineis.length})` : ''}`, { estilo: ButtonStyle.Success, emoji: icone('restaurar'), desativado: !paineis.length }),
			botao(ID_BACKUP.msgTudo, `Painéis e anúncios${paineis.length + anuncios ? ` (${paineis.length + anuncios})` : ''}`, { emoji: icone('anuncio'), desativado: !(paineis.length + anuncios) }),
			botao(ID_BACKUP.msgConferir, 'Conferir agora', { emoji: icone('verificado'), desativado: !!falha }),
		),
		linha(
			botao(ID_BACKUP.msgGuardar, 'Guardar uma mensagem', { emoji: icone('fixar'), desativado: !!falha }),
			...(paginas.length > 1 ? [botao(`${ID_BACKUP.mensagens}:${(p + 1) % paginas.length}`, 'Próxima página', { emoji: icone('seta_direita') })] : []),
			voltarPara(ID_BACKUP.inicio),
		),
	);
}

function telaDaMensagem(guild: Guild, l: Linha, aviso?: string): Painel {
	const s = situacaoAgora(guild, l);
	const arquivos = JSON.parse(l.arquivos) as ArquivoGuardado[];
	const voltas = voltasDe(guild.id).filter((v) => v.modulo === l.modulo && (v.nova === l.mensagem || v.antiga === l.mensagem || v.chave === l.chave)).slice(0, 4);
	const temCanal = guild.channels.cache.has(l.canal);
	return painel(
		container([
			texto([`## ${icone('chat')} ${trecho(l.nome, 100)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`**Situação:** ${icone(NA_LISTA[s].icone)} ${NA_LISTA[s].nome}${s === 'no_ar' ? '' : ` ${quando(l.desde)}`}`,
					`**Tipo:** ${tipoDe(l)}${l.livre ? '' : ' que o bot mantém atualizado'}`,
					`**Canal:** ${temCanal ? `<#${l.canal}>` : `#${trecho(l.canalNome ?? 'canal apagado', 60)} (não existe mais)`}`,
					`**Criada:** ${quando(l.criada)}`,
					`**Cópia:** ${l.copiada ? `feita ${quando(l.copiada)}` : l.conteudo ? 'guardada' : 'ainda não fiz'}`,
					`**Botões e menus:** ${l.componentes || 'nenhum'}`,
					...(arquivos.length ? [`**Arquivos:** ${arquivos.filter((a) => a.guardado).length} de ${arquivos.length} no disco`] : []),
					`**ID da mensagem:** \`${l.mensagem}\`${l.original === l.mensagem ? '' : ` (a primeira era \`${l.original}\`)`}`,
				].join('\n'),
			),
			...(l.erro ? [texto(ruim(l.erro))] : []),
			...(voltas.length ? [separador(), texto(`**Restaurações**\n${voltas.map((v) => `- ${quando(v.em)}, por ${v.por ? `<@${v.por}>` : 'mim'}: ${v.nova ? 'publicada de novo' : `não voltou (${v.motivo})`}`).join('\n')}`)] : []),
		]),
		linha(
			...(s === 'no_ar' ? [botaoLink('Abrir no canal', `https://discord.com/channels/${guild.id}/${l.canal}/${l.mensagem}`)] : [botao(`${ID_BACKUP.msgPublicar}:${l.id}`, 'Publicar de novo', { estilo: ButtonStyle.Success, emoji: icone('restaurar'), desativado: !temCanal })]),
			...(l.livre || s !== 'no_ar' ? [botao(`${ID_BACKUP.msgTirar}:${l.id}`, 'Tirar do registro', { emoji: icone('lixeira') })] : []),
			voltarPara(ID_BACKUP.mensagens),
		),
	);
}

const modalGuardar = () =>
	new ModalBuilder()
		.setCustomId(ID_BACKUP.msgGuardarModal)
		.setTitle('Guardar uma mensagem')
		.addTextDisplayComponents(texto('Para um regulamento, um aviso ou um anúncio que eu enviei e que ainda não está na lista. No Discord, segure (ou clique com o botão direito) na mensagem e toque em **Copiar link da mensagem**.'))
		.addLabelComponents(
			rotulo('Link da mensagem').setTextInputComponent(campo('link', { dica: 'https://discord.com/channels/...', max: 200 })),
			rotulo('Nome', 'Como ela aparece nesta lista.').setTextInputComponent(campo('nome', { dica: 'Regras do servidor', max: 60, obrigatorio: false })),
		);

/** Põe no registro uma mensagem escolhida pela equipe. Devolve o que mostrar. */
async function guardar(guild: Guild, link: string, nome: string): Promise<string> {
	const [, servidor, canalId, mensagemId] = /channels\/(\d{15,25})\/(\d{15,25})\/(\d{15,25})/.exec(link) ?? [];
	if (servidor !== guild.id) return ruim('esse não é o link de uma mensagem deste servidor');
	const canal = canalDeTexto(guild, canalId);
	if (!canal) return ruim('só guardo mensagens de canais de texto e de anúncios que eu vejo');
	if (linhaDaMensagem(mensagemId, guild.id)) return ruim('essa mensagem já está guardada');
	const nao = porQueNaoGuardar(guild, canalId);
	if (nao) return ruim(nao);
	let m: Message;
	try {
		m = await canal.messages.fetch({ message: mensagemId, cache: false });
	} catch (e) {
		return ruim(sumiu(e) ? 'essa mensagem não existe mais' : `não consegui ler a mensagem: ${explicarErro(e)}`);
	}
	if (m.author.id !== guild.client.user.id) return ruim('só guardo as mensagens que eu enviei: a de outra pessoa ou de outro bot voltaria com o meu nome');
	if (interativos(m.components.map((c) => c.toJSON())).length) return ruim('essa mensagem tem botões de um sistema do bot. Os painéis entram sozinhos; as outras (pedidos, atendimentos) não podem ser repetidas');
	registrarPermanente(guild, { canalId, mensagemId, nome });
	return bom(`Guardada. Se ela sumir, volta em ${canal}.`);
}

const resultado = (r: ResultadoDasMensagens): string => {
	const n = r.mensagens + r.paineis;
	const falhas = r.falhas.slice(0, 5).map((f) => `- **#${trecho(f.canal, 40)}**, ${trecho(f.mensagem, 60)}: ${f.motivo}`);
	const feito = n ? bom(`Publiquei ${plural(r.paineis, 'painel', 'painéis')} e ${plural(r.mensagens, 'anúncio', 'anúncios')}. ${plural(r.componentes, 'botão ou menu responde', 'botões e menus respondem')}.`) : falhas.length ? ruim('nada foi publicado') : bom('Não falta nada: tudo o que deveria estar nos canais está lá.');
	return [feito, ...(falhas.length ? [`${icone('aviso')} **Não deu certo:**`, ...falhas, ...(r.falhas.length > 5 ? [`-# e mais ${r.falhas.length - 5}`] : [])] : [])].join('\n');
};

/** Os botões da tela Mensagens (src/backup/painel.ts já conferiu que é um botão do backup). */
export async function tratarMensagens(i: Interacao, id: string, resto: string): Promise<boolean> {
	const { guild } = i;
	const abrir = (aviso?: string) => mostrar(i, telaMensagens(guild, { aviso }));
	const trabalhando = async (oQue: string, fazer: () => Promise<string>) => {
		await abrir(`${icone('ampulheta')} ${oQue}`);
		const aviso = await fazer().catch((e: unknown) => ruim(`parei no meio: ${explicarErro(e)}`));
		await i.editReply({ ...telaMensagens(guild, { aviso }), flags: FLAGS_PAINEL }).catch(() => {});
	};
	if (id === ID_BACKUP.mensagens) await mostrar(i, telaMensagens(guild, { pagina: Number(resto) || 0 }));
	else if (id === ID_BACKUP.msgVer && i.isStringSelectMenu()) {
		const l = linhaPorId(guild.id, Number(i.values[0]));
		await (l ? mostrar(i, telaDaMensagem(guild, l)) : abrir(ruim('essa mensagem saiu do registro')));
	} else if (id === ID_BACKUP.msgPaineis || id === ID_BACKUP.msgTudo) await trabalhando('Publicando o que falta...', async () => resultado(await restaurarMensagens(guild, { por: i.user.id, apagados: id === ID_BACKUP.msgTudo })));
	else if (id === ID_BACKUP.msgConferir)
		await trabalhando('Conferindo cada mensagem no canal dela...', async () => {
			await cuidarDasMensagens(guild, { tudo: true });
			return bom('Conferi todas e atualizei as cópias.');
		});
	else if (id === ID_BACKUP.msgPublicar) await trabalhando('Publicando...', async () => (linhaPorId(guild.id, Number(resto)) ? resultado(await restaurarMensagens(guild, { por: i.user.id, so: Number(resto) })) : ruim('essa mensagem saiu do registro')));
	else if (id === ID_BACKUP.msgTirar) {
		apagarLinha(Number(linhaPorId(guild.id, Number(resto))?.id ?? 0));
		await abrir(bom('Tirei do registro. A mensagem do canal não foi mexida.'));
	} else if (id === ID_BACKUP.msgGuardar && !i.isModalSubmit()) await i.showModal(modalGuardar());
	else if (id === ID_BACKUP.msgGuardarModal && i.isModalSubmit()) {
		if (i.isFromMessage()) await i.deferUpdate();
		await abrir(await guardar(guild, valorDoCampo(i, 'link'), valorDoCampo(i, 'nome')));
	} else return false;
	return true;
}
