import { ChannelType, InviteTargetUsersJobStatus, PermissionFlagsBits, PermissionsBitField, type Client, type Guild } from 'discord.js';
import { casarEstruturas, familiaDe } from '../../backup/comparar';
import { lerBackup, type CanalSalvo, type Estrutura } from '../../backup/dados';
import type { RelatorioDaRestauracao } from '../../backup/diario';
import { atualizarDoDiscord, fazerBackup, perdaDesdeOUltimo, retratar } from '../../backup/fazer';
import { estaRestaurando, restaurarBackup, type Progresso } from '../../backup/restaurar';
import { escrito } from '../../logs/registrar';
import { verTickets } from '../../tickets/dados';
import { mensagemExiste, servidorPronto } from '../../util/discord';
import { buscarMembro } from '../../util/membros';
import { listaCurta, plural } from '../../util/texto';
import { canalDeTexto } from '../../util/ui';
import { explicarErro } from '../../util/validacao';
import { estaLigado } from '../dados';
import { paineisNoAr } from '../paineis';
import { responsaveisDe } from './acesso';
import { conferirBanidas } from './banidos';
import { canalDoConvite } from './comum';
import { criarConvite, falhaDoConvite } from './correio';
import { lerReserva, mudarReserva, type Migracao } from './dados';
import { comecar } from './motor';

/**
 * O servidor reserva está pronto para receber as pessoas? Comparo com o principal (ou com o último backup dele, se ele
 * caiu). O que for grave impede uma migração de verdade: mandar os clientes para um servidor sem atendimento, ou com os
 * canais da equipe abertos, seria pior que esperar.
 */

export interface Item {
	nivel: 'ok' | 'aviso' | 'grave';
	titulo: string;
	detalhe: string;
}
export interface Conferencia {
	itens: Item[];
	graves: number;
	avisos: number;
	/** De onde veio a comparação (null = não há com o que comparar). */
	base: 'agora' | 'backup' | null;
}

const ehCategoria = (c: CanalSalvo) => c.tipo === ChannelType.GuildCategory;
/** O nome para mostrar: quem o escreveu foi alguém do servidor. */
const nomeDo = (x: CanalSalvo | { nome: string }) => ('tipo' in x ? `${ehCategoria(x) ? '' : '#'}${escrito(x.nome, 50)}` : `@${escrito(x.nome, 50)}`);
const { ViewChannel, SendMessages, Administrator } = PermissionFlagsBits;
/** O que @everyone pode neste canal, só com as permissões dele e as do servidor. */
function everyonePode(e: Estrutura, c: CanalSalvo, bit: bigint): boolean {
	const p = c.permissoes.find((x) => x.id === e.guildId);
	if (p && (BigInt(p.permitir) & bit) !== 0n) return true;
	return !(p && (BigInt(p.negar) & bit) !== 0n) && (BigInt(e.everyone) & (bit | Administrator)) !== 0n;
}
const PODEROSAS = PermissionsBitField.resolve(['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'BanMembers', 'KickMembers', 'ManageWebhooks', 'MentionEveryone']);
/** As permissões com que alguém estraga um servidor que este cargo tem a mais no reserva. */
const aMais = (la: string, aqui: string) => new PermissionsBitField(BigInt(la) & ~BigInt(aqui) & PODEROSAS);

/** Do principal como ele está agora ou, se ele caiu (ou perdeu metade dos canais num ataque), como estava no último backup. */
export function estruturaDoPrincipal(client: Client, principal: string): { e: Estrutura; base: 'agora' | 'backup' } | null {
	const guild = servidorPronto(client, principal);
	if (guild && !perdaDesdeOUltimo(guild)) return { e: retratar(guild), base: 'agora' };
	const b = lerBackup(principal);
	return b && { e: b, base: 'backup' };
}

/** Até onde pode faltar algo sem impedir a migração. */
const TOLERANCIA = 0.2;
function quanto(titulo: string, total: number, faltam: string[], nome: [um: string, varios: string]): Item {
	if (!total) return { nivel: 'ok', titulo, detalhe: `o principal não tem ${nome[1]}` };
	if (!faltam.length) return { nivel: 'ok', titulo, detalhe: `${plural(total, nome[0], nome[1])}, tudo lá` };
	return { nivel: faltam.length / total > TOLERANCIA ? 'grave' : 'aviso', titulo, detalhe: `faltam ${faltam.length} de ${total}: ${listaCurta(faltam, 5)}` };
}

/** Cria um convite de verdade e apaga: é a única forma de saber que, na hora, ele vai sair. */
async function testarConvite(reserva: Guild, canalId: string): Promise<{ item: Item; restrito: boolean }> {
	const titulo = 'Convites';
	try {
		const { codigo, restrito } = await criarConvite(reserva, canalId, reserva.ownerId, { restrito: true, motivo: 'Teste do servidor reserva: apagado em seguida' });
		let serve = false;
		try {
			for (let k = 0; restrito && k < 8 && !serve; k++) {
				const { status } = await reserva.invites.fetchTargetUsersJobStatus(codigo);
				if (status === InviteTargetUsersJobStatus.Failed) break;
				serve = status === InviteTargetUsersJobStatus.Completed;
				if (!serve) await new Promise((r) => setTimeout(r, _ritmoDoTeste.espera));
			}
		} catch {
			// Sem saber se ficou pronto, uso o convite comum, que serve uma vez só
		}
		await reserva.invites.delete(codigo, 'Teste do servidor reserva').catch(() => {});
		return { item: { nivel: 'ok', titulo, detalhe: `criei um e apaguei em <#${canalId}>: cada um ${serve ? 'serve para uma pessoa só, a que autorizou' : 'serve para uma entrada só'}` }, restrito: serve };
	} catch (e) {
		return { item: { nivel: 'grave', titulo, detalhe: `não consegui criar um convite de teste: ${falhaDoConvite(e).motivo}` }, restrito: false };
	}
}
export const _ritmoDoTeste = { espera: 500 };

async function conferirAtendimento(principal: string, reserva: Guild): Promise<Item> {
	const titulo = 'Atendimento';
	const publicados = (guildId: string) => (verTickets(guildId)?.paineis ?? []).filter((p) => p.canalId && p.mensagemId && p.opcoes.length);
	for (const p of publicados(reserva.id)) {
		const canal = canalDeTexto(reserva, p.canalId);
		if (canal && (await mensagemExiste(canal, p.mensagemId!))) return { nivel: 'ok', titulo, detalhe: `painel de tickets em ${canal}` };
	}
	return publicados(principal).length ? { nivel: 'grave', titulo, detalhe: 'não há painel de tickets publicado: quem chegar não tem como falar com a equipe' } : { nivel: 'aviso', titulo, detalhe: 'o principal não usa os tickets: diga no aviso como as pessoas são atendidas' };
}

/** Sem nenhum servidor em comum, o Discord não deixa eu mandar DM: quem comanda precisa estar no reserva antes da emergência. */
async function conferirQuemComanda(client: Client, principal: string, reserva: Guild): Promise<Item> {
	const titulo = 'Quem comanda';
	const longe: string[] = [];
	for (const id of responsaveisDe(client, principal)) if (!(await buscarMembro(reserva, id).catch(() => true))) longe.push(`<@${id}>`);
	return longe.length
		? { nivel: 'aviso', titulo, detalhe: `${longe.join(' ')} ainda não ${longe.length === 1 ? 'entrou' : 'entraram'} neste servidor: se o principal sumir, o Discord não deixa eu avisar na DM` }
		: { nivel: 'ok', titulo, detalhe: 'todos estão neste servidor, e recebem os avisos mesmo sem o principal' };
}

/** Compara tudo. `aFundo`: também pergunta ao Discord como o reserva está agora e testa um convite. */
export async function conferirReserva(client: Client<true>, principal: string, { aFundo = true } = {}): Promise<Conferencia> {
	const c = lerReserva(principal);
	const reserva = servidorPronto(client, c.servidorId);
	const itens: Item[] = [];
	let restrito = !!c.conferido?.restrito;
	let base: Conferencia['base'] = null;
	if (!c.servidorId) itens.push({ nivel: 'grave', titulo: 'Servidor reserva', detalhe: 'ainda não foi escolhido' });
	else if (!reserva) itens.push({ nivel: 'grave', titulo: 'Servidor reserva', detalhe: client.guilds.cache.has(c.servidorId) ? 'está fora do ar no Discord agora' : 'eu não estou mais nele' });
	else {
		if (aFundo)
			try {
				await atualizarDoDiscord(reserva);
			} catch (e) {
				itens.push({ nivel: 'grave', titulo: 'Servidor reserva', detalhe: explicarErro(e) });
			}
		const canal = canalDoConvite(reserva, c.canalId);
		if (!canal) itens.push({ nivel: 'grave', titulo: 'Convites', detalhe: 'não há canal em que eu possa criar convites: me dê a permissão Criar convite' });
		else if (aFundo) {
			const t = await testarConvite(reserva, canal.id);
			restrito = t.restrito;
			itens.push(t.item);
		} else itens.push({ nivel: 'ok', titulo: 'Convites', detalhe: `levam para ${canal}` });
		const de = estruturaDoPrincipal(client, principal);
		const la = retratar(reserva);
		if (!de) itens.push({ nivel: 'aviso', titulo: 'Comparação', detalhe: 'não há como comparar com o principal: ele está fora, e não há backup dele' });
		else {
			base = de.base;
			itens.push(...compararComReserva(de.e, la, reserva));
		}
		itens.push(await conferirAtendimento(principal, reserva), await conferirQuemComanda(client, principal, reserva));
		const temLog = la.logs?.some((l) => l.ligado && l.canalId && reserva.channels.cache.has(l.canalId));
		itens.push(temLog ? { nivel: 'ok', titulo: 'Registros', detalhe: 'têm canal' } : { nivel: 'aviso', titulo: 'Registros', detalhe: 'nenhum registro tem canal: escolha em Configurações → Canais' });
		if (estaLigado(principal)) itens.push(!estaLigado(reserva.id) ? { nivel: 'aviso', titulo: 'Verificação', detalhe: 'está desligada lá: quem chegar não ganha o cargo de verificado' } : paineisNoAr(reserva).length ? { nivel: 'ok', titulo: 'Verificação', detalhe: 'ligada, com painel no canal' } : { nivel: 'aviso', titulo: 'Verificação', detalhe: 'ligada, mas sem painel em nenhum canal' });
		const falta = (['ManageRoles', 'ManageChannels'] as const).filter((p) => !reserva.members.me?.permissions.has(p));
		if (falta.length) itens.push({ nivel: 'aviso', titulo: 'As minhas permissões', detalhe: `falta ${falta.map((p) => (p === 'ManageRoles' ? 'Gerenciar cargos' : 'Gerenciar canais')).join(' e ')}: não consigo dar cargos nem completar o servidor` });
	}
	if (c.servidorId) {
		const { certo, detalhe } = await conferirBanidas(client, principal, aFundo);
		itens.push({ nivel: certo ? 'ok' : 'aviso', titulo: 'Banidos do principal', detalhe });
	}
	const r: Conferencia = { itens, graves: itens.filter((x) => x.nivel === 'grave').length, avisos: itens.filter((x) => x.nivel === 'aviso').length, base };
	// Só se ele ainda for o reserva: a conferência demora, e alguém pode ter deixado de usar no meio
	if (aFundo && c.servidorId && lerReserva(principal).servidorId === c.servidorId) mudarReserva(principal, (x) => (x.conferido = { em: Date.now(), graves: r.graves, avisos: r.avisos, restrito }));
	return r;
}

/** Os canais, os cargos, as permissões e as mensagens fixas da loja. */
function compararComReserva(de: Estrutura, para: Estrutura, reserva: Guild): Item[] {
	const p = casarEstruturas(de, para);
	const canais = de.canais.filter((c) => !c.ticket);
	const nomes = (l: CanalSalvo[]) => l.filter((c) => !p.canais.has(c.id)).map(nomeDo);
	const [categorias, outros] = [canais.filter(ehCategoria), canais.filter((c) => !ehCategoria(c))];
	const juntos = [...p.canais].map(([id, la]) => ({ aqui: canais.find((c) => c.id === id)!, la }));

	const abertos = juntos.filter(({ aqui, la }) => !everyonePode(de, aqui, ViewChannel) && everyonePode(para, la, ViewChannel));
	const deMais = [
		...(aMais(para.everyone, de.everyone).bitfield ? ['@everyone'] : []),
		...de.cargos.flatMap((c) => {
			const la = p.cargos.get(c.id);
			return la && aMais(la.permissoes, c.permissoes).bitfield ? [nomeDo(la)] : [];
		}),
	];
	const casados = new Set([...p.cargos.values()].map((c) => c.id));
	const soLa = para.cargos.filter((c) => !casados.has(c.id) && (BigInt(c.permissoes) & Administrator) !== 0n).map(nomeDo);
	const outras = juntos.filter(({ aqui, la }) => {
		const deLa = new Map(la.permissoes.map((x) => [x.id, `${x.permitir}/${x.negar}`]));
		return aqui.permissoes.some((x) => x.tipo === 0 && p.ids.has(x.id) && (x.permitir !== '0' || x.negar !== '0') && deLa.get(p.ids.get(x.id)!) !== `${x.permitir}/${x.negar}`);
	});
	const permissoes: Item = abertos.length
		? { nivel: 'grave', titulo: 'Permissões', detalhe: `${abertos.length === 1 ? 'este canal é' : 'estes canais são'} só da equipe no principal, e no reserva todos veem: ${listaCurta(abertos.map(({ la }) => nomeDo(la)), 5)}` }
		: deMais.length
			? { nivel: 'grave', titulo: 'Permissões', detalhe: `${listaCurta(deMais, 5)}: ${deMais.length === 1 ? 'pode' : 'podem'} mais no reserva do que no principal` }
			: outras.length || soLa.length
				? { nivel: 'aviso', titulo: 'Permissões', detalhe: [...(outras.length ? [`diferentes em ${listaCurta(outras.map(({ la }) => nomeDo(la)), 5)}`] : []), ...(soLa.length ? [`só existe lá, com Administrador: ${listaCurta(soLa, 3)}`] : [])].join('; ') }
				: { nivel: 'ok', titulo: 'Permissões', detalhe: 'iguais às do principal' };

	// Regras, avisos, como comprar: canais que todos leem e só a equipe escreve
	const daLoja = juntos.filter(({ aqui }) => familiaDe(aqui) === 'texto' && aqui.tipo !== ChannelType.GuildForum && aqui.tipo !== ChannelType.GuildMedia && everyonePode(de, aqui, ViewChannel) && !everyonePode(de, aqui, SendMessages));
	const vazios = daLoja.filter(({ la }) => {
		const c = reserva.channels.cache.get(la.id);
		return !!c && 'lastMessageId' in c && !c.lastMessageId;
	});
	return [
		quanto('Categorias', categorias.length, nomes(categorias), ['categoria', 'categorias']),
		quanto('Canais', outros.length, nomes(outros), ['canal', 'canais']),
		quanto('Cargos', de.cargos.length, de.cargos.filter((c) => !p.cargos.has(c.id)).map(nomeDo), ['cargo', 'cargos']),
		permissoes,
		vazios.length ? { nivel: 'aviso', titulo: 'Mensagens da loja', detalhe: `ainda sem nenhuma mensagem: ${listaCurta(vazios.map(({ la }) => nomeDo(la)), 5)}` } : { nivel: 'ok', titulo: 'Mensagens da loja', detalhe: daLoja.length ? 'os canais de leitura têm mensagens' : 'o principal não tem canais só de leitura' },
	];
}

/**
 * O único jeito de começar uma migração de verdade, pela equipe ou pela recuperação automática: a estrutura é conferida
 * de novo agora, e o que for grave impede.
 */
export async function iniciarMigracao(client: Client<true>, principal: string, o: { motivo: string; por: string | null }): Promise<Migracao | { erro: string }> {
	const r = await conferirReserva(client, principal);
	const grave = r.itens.find((x) => x.nivel === 'grave');
	return grave ? { erro: `o servidor reserva não está pronto (${grave.titulo}: ${grave.detalhe})` } : comecar(client, principal, o);
}

/**
 * Completa o servidor reserva com o que existe no principal: os canais e os cargos que faltam, e os painéis para atender
 * quem chegar. Nada é apagado. Com `igualar`, o que já existia lá também fica com as permissões e opções do principal.
 */
export async function prepararReserva(client: Client<true>, principal: string, { igualar = false, por }: { igualar?: boolean; por: string }, progresso?: Progresso): Promise<RelatorioDaRestauracao | { erro: string }> {
	const reserva = servidorPronto(client, lerReserva(principal).servidorId);
	if (!reserva) return { erro: 'não consigo ver o servidor reserva agora' };
	if (estaRestaurando(reserva.id)) return { erro: 'já estou arrumando esse servidor: espere terminar' };
	const guild = servidorPronto(client, principal);
	// Com o principal no ar, copio como ele está hoje. Se ele perdeu muita coisa de uma vez (um ataque), vale o backup de antes
	if (guild) await fazerBackup(guild, por, { automatico: true }).catch(() => {});
	const b = lerBackup(principal);
	if (!b) return { erro: 'ainda não há um backup do servidor principal' };
	// No servidor reserva, a restauração sempre completa: usa o que já existe, e não apaga nada
	return restaurarBackup(reserva, b, { feedbacks: false, config: false, servidor: false, limparPadrao: false, ...(igualar ? { alterados: true } : {}) }, progresso);
}
