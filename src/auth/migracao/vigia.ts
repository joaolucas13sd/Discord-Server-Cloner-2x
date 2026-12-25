import { DiscordAPIError, RESTJSONErrorCodes, Routes, type Client } from 'discord.js';
import { conectado } from '../../conexao';
import { abertas, anotarProblema, resolver, servidorDaCentral } from '../../olho/dados';
import { servidorPronto } from '../../util/discord';
import { plural, quantoTempo, segundos } from '../../util/texto';
import { trecho } from '../../util/ui';
import { explicarErro } from '../../util/validacao';
import { problemaDoBanco } from '../banco';
import { ESPERA_DO_DONO_NOVO, quemMandava } from './acesso';
import { avisarResponsaveis, nomeDoPrincipal, registrar } from './comum';
import { abrirIncidente, contarAutorizacoes, incidenteAberto, lerReserva, migracaoAberta, migrouDesde, mudarIncidente, mudarReserva, principais, semReserva, type Incidente } from './dados';
import { conferirReserva, iniciarMigracao } from './estrutura';
import { pausarSozinho } from './motor';

/**
 * De olho nos servidores principais que têm um reserva. Uma queda é confirmada antes de virar aviso, fica no histórico e
 * no Olho de Deus, e chega na DM de quem comanda. Nada começa por causa de uma falha de conexão: só a equipe começa uma
 * migração, ou a recuperação automática que ela deixou pronta, e só quando o Discord confirma que o servidor não existe
 * mais para mim.
 */

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
/** Os testes encurtam. `confirmar`: menos que isto é uma piscada do Discord. */
export const ritmoDaVigia = { confirmar: 2 * MINUTO, tentar: 10 * MINUTO, conferir: 24 * HORA };

/** Quando vi cada servidor fora pela primeira vez, antes de virar um incidente. */
const suspeitas = new Map<string, number>();
/** A recuperação automática que não conseguiu começar: quando tentei e por quê. */
const recusas = new Map<string, { em: number; motivo: string }>();
export const _esquecerVigia = () => (suspeitas.clear(), recusas.clear());

/** null = não dá para saber agora: sem conexão, ou o Discord inteiro com problema. */
async function estadoDe(client: Client<true>, id: string): Promise<'no_ar' | Incidente['tipo'] | null> {
	if (!conectado(client)) return null;
	if (servidorPronto(client, id)) return 'no_ar';
	const naLista = client.guilds.cache.has(id);
	try {
		await client.rest.get(Routes.guild(id));
	} catch (e) {
		if (e instanceof DiscordAPIError && (e.code === RESTJSONErrorCodes.UnknownGuild || e.code === RESTJSONErrorCodes.MissingAccess)) return 'removido';
	}
	return naLista ? 'fora' : null;
}

let rodando: Promise<void> | null = null;
/** A cada minuto, e na hora em que o Discord avisa que um servidor saiu ou voltou. */
export const rodadaDaVigia = (client: Client<true>): Promise<void> =>
	(rodando ??= (async () => {
		if (problemaDoBanco()) return;
		const reclamar = (e: unknown) => console.error('Auth: erro ao conferir o servidor principal:', explicarErro(e));
		for (const id of principais()) await olhar(client, id).catch(reclamar);
		for (const id of semReserva()) if (conectado(client) && servidorPronto(client, id)) await verDono(client, id, Date.now()).catch(reclamar);
	})().finally(() => (rodando = null)));

async function olhar(client: Client<true>, principal: string) {
	const agora = Date.now();
	const estado = await estadoDe(client, principal);
	if (!estado) return;
	const aberto = incidenteAberto(principal);
	if (estado === 'no_ar') {
		suspeitas.delete(principal);
		await verDono(client, principal, agora);
		if (aberto) await voltou(client, principal, aberto, agora);
		return conferirDeNovo(client, principal, agora);
	}
	if (aberto) {
		if (aberto.tipo !== estado) {
			mudarIncidente(aberto.id, { tipo: estado, confirmado: estado === 'removido' ? agora : null });
			return caiu(client, principal, incidenteAberto(principal)!);
		}
		return recuperarSozinho(client, principal, aberto, agora);
	}
	const desde = suspeitas.get(principal) ?? agora;
	suspeitas.set(principal, desde);
	if (agora - desde < ritmoDaVigia.confirmar) return;
	suspeitas.delete(principal);
	const novo = abrirIncidente(principal, estado, desde);
	if (estado === 'removido') mudarIncidente(novo.id, { confirmado: agora });
	await caiu(client, principal, incidenteAberto(principal)!);
}

// ---------- O dono ----------

/** Guardo o nome e o dono: depois da queda, não tenho mais a quem perguntar. */
async function verDono(client: Client<true>, principal: string, agora: number) {
	const guild = client.guilds.cache.get(principal)!;
	const { visto } = lerReserva(principal);
	if (visto?.donoId === guild.ownerId) {
		if (visto.nome !== guild.name) mudarReserva(principal, (c) => c.visto && (c.visto.nome = guild.name));
		return;
	}
	const manda = visto ? quemMandava(visto, agora) : guild.ownerId;
	const devolvido = manda === guild.ownerId;
	mudarReserva(principal, (c) => (c.visto = { nome: guild.name, donoId: guild.ownerId, desde: devolvido ? 0 : agora, antes: devolvido ? null : manda }));
	if (!visto) return;
	registrar(client, principal, 'incidente', { titulo: 'O dono do servidor principal mudou', certo: false, detalhe: `de ${visto.donoId} para ${guild.ownerId}`, linhas: [['Antes', `<@${visto.donoId}>`], ['Agora', `<@${guild.ownerId}>`]] });
	await avisarResponsaveis(client, principal, 'O dono do servidor principal mudou', [
		`**${trecho(guild.name, 80)}** era de <@${visto.donoId}> e agora é de <@${guild.ownerId}>.`,
		devolvido
			? 'Quem escolhe o servidor reserva continua sendo a mesma pessoa.'
			: `Por segurança, até <t:${segundos(agora + ESPERA_DO_DONO_NOVO)}:f> quem escolhe o servidor reserva continua sendo <@${manda}>: assim, quem toma um servidor não consegue levar os clientes para outro.`,
	]);
}

// ---------- A queda ----------

const chaveNoOlho = (principal: string) => `servidor:${principal}`;
function resolverNoOlho(principal: string, como: string, em: number) {
	const central = servidorDaCentral();
	const o = central && abertas(central).find((x) => x.chave === chaveNoOlho(principal));
	if (o) resolver(central, o.id, como, { em });
}
/** A equipe deixou de usar o reserva (ou ele virou o principal): sem vigia, o problema do servidor antigo não fica aberto para sempre. */
export function pararDeVigiar(principal: string) {
	const agora = Date.now();
	suspeitas.delete(principal);
	recusas.delete(principal);
	const aberto = incidenteAberto(principal);
	if (aberto) mudarIncidente(aberto.id, { fim: agora });
	resolverNoOlho(principal, 'A equipe deixou de usar o servidor reserva: parei de vigiar este servidor.', agora);
}

async function caiu(client: Client<true>, principal: string, inc: Incidente) {
	const nome = trecho(nomeDoPrincipal(client, principal), 80);
	const removido = inc.tipo === 'removido';
	const { sozinho } = lerReserva(principal);
	const { aceita } = contarAutorizacoes(principal);
	const oQue = removido ? 'não estou mais nele: foi apagado, ou me tiraram' : 'o Discord diz que ele está indisponível';
	registrar(client, principal, 'incidente', { titulo: removido ? 'Não estou mais no servidor principal' : 'O servidor principal está fora do ar', certo: false, detalhe: oQue, linhas: [['Desde', `<t:${segundos(inc.inicio)}:f>`], ['Pessoas que autorizaram o convite', aceita]] });
	const central = servidorDaCentral();
	if (central)
		anotarProblema(
			central,
			{
				chave: chaveNoOlho(principal),
				origem: 'bot',
				area: 'Servidor principal',
				problema: `${nome}: ${oQue}.`,
				gravidade: 'critico',
				evidencias: [removido ? 'O Discord respondeu que o servidor não existe, ou que não tenho mais acesso a ele.' : 'O Discord marcou o servidor como indisponível.', `Desde <t:${segundos(inc.inicio)}:f>.`],
				causas: removido ? ['O servidor foi apagado, ou alguém me expulsou.'] : ['Instabilidade do próprio Discord: costuma voltar sozinho.'],
				solucoes: removido ? ['Se me tiraram por engano, me adicione de novo.', 'Se o servidor se perdeu, comece a migração para o servidor reserva (o botão está na DM de quem comanda).'] : ['Espere: não começo nenhuma migração por uma instabilidade.', 'Veja discordstatus.com.'],
				tipo: 'estado',
				conferidoPor: 'migracao',
				modulo: 'auth',
			},
			{ em: inc.inicio, semLimite: true },
		);
	await avisarResponsaveis(
		client,
		principal,
		removido ? 'Não estou mais no servidor principal' : 'O servidor principal está fora do ar',
		removido
			? [
					`**${nome}** foi apagado, ou me tiraram dele, em <t:${segundos(inc.inicio)}:f>. Se foi engano, é só me adicionar de novo.`,
					`${plural(aceita, 'pessoa autorizou', 'pessoas autorizaram')} receber o convite do servidor reserva.`,
					sozinho !== null && inc.confirmado ? `Se nada mudar, começo a migração sozinho em <t:${segundos(inc.confirmado + sozinho * HORA)}:f>, como vocês deixaram escolhido.` : 'Nenhuma migração começa sem vocês: abra, confira e confirme.',
				]
			: [`**${nome}** está indisponível no Discord desde <t:${segundos(inc.inicio)}:f>.`, 'Isso costuma ser uma instabilidade do próprio Discord, e volta sozinho: não começo nenhuma migração por causa disso.', 'Se for preciso, vocês podem começar por aqui.'],
	);
	mudarIncidente(inc.id, { avisado: Date.now() });
}

async function voltou(client: Client<true>, principal: string, inc: Incidente, agora: number) {
	mudarIncidente(inc.id, { fim: agora });
	recusas.delete(principal);
	const tempo = quantoTempo(agora - inc.inicio);
	const nome = trecho(nomeDoPrincipal(client, principal), 80);
	registrar(client, principal, 'incidente', { titulo: 'O servidor principal voltou', detalhe: `ficou ${tempo} fora do ar`, linhas: [['Fora desde', `<t:${segundos(inc.inicio)}:f>`]] });
	resolverNoOlho(principal, `O servidor voltou depois de ${tempo}.`, agora);
	const m = migracaoAberta(principal);
	// Comecei porque o servidor não existia mais: agora existe, e a equipe é quem diz se a mudança continua
	const parei = !!m && m.situacao === 'andando' && m.por === null;
	if (parei) pausarSozinho(client, m, 'o servidor principal voltou: a equipe decide se a mudança continua');
	await avisarResponsaveis(client, principal, 'O servidor principal voltou', [`**${nome}** ficou ${tempo} fora do ar.`, ...(m && !parei ? ['A migração continua: pause ou cancele se ela não for mais necessária.'] : [])], 0x57f287);
}

// ---------- A recuperação automática ----------

/** Só com o servidor confirmado como perdido, pelo tempo que a equipe escolheu, e se ninguém mexeu nisso desde a queda. */
async function recuperarSozinho(client: Client<true>, principal: string, inc: Incidente, agora: number) {
	const { sozinho } = lerReserva(principal);
	if (inc.tipo !== 'removido' || !inc.confirmado || sozinho === null || inc.sozinho || agora - inc.confirmado < sozinho * HORA) return;
	if (migracaoAberta(principal) || migrouDesde(principal, inc.inicio)) return;
	const antes = recusas.get(principal);
	if (antes && agora - antes.em < ritmoDaVigia.tentar) return;
	const r = await iniciarMigracao(client, principal, { motivo: `o servidor principal não existe mais desde ${new Date(inc.inicio).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, por: null });
	if (!('erro' in r)) {
		recusas.delete(principal);
		mudarIncidente(inc.id, { sozinho: agora });
		await avisarResponsaveis(client, principal, 'Comecei a migração', [`O servidor principal continua fora, e passaram ${plural(sozinho, 'hora', 'horas')}: comecei a mandar os convites do servidor reserva, como vocês deixaram escolhido.`, 'Abra para acompanhar, pausar ou cancelar.'], 0xfee75c);
		return;
	}
	recusas.set(principal, { em: agora, motivo: r.erro });
	if (antes?.motivo === r.erro) return;
	registrar(client, principal, 'migracao', { titulo: 'A recuperação automática não conseguiu começar', certo: false, detalhe: r.erro });
	await avisarResponsaveis(client, principal, 'Não consegui começar a migração sozinho', [`${r.erro}.`, 'Continuo tentando. Se puder, resolva e comece por aqui.']);
}

/** Uma vez por dia, com tudo no ar: um servidor reserva estragado só seria percebido na emergência. */
async function conferirDeNovo(client: Client<true>, principal: string, agora: number) {
	const { conferido, servidorId } = lerReserva(principal);
	if (!conferido || agora - conferido.em < ritmoDaVigia.conferir || (client.guilds.cache.has(servidorId!) && !servidorPronto(client, servidorId))) return;
	const r = await conferirReserva(client, principal);
	if (!r.graves || conferido.graves) return;
	const graves = r.itens.filter((x) => x.nivel === 'grave').map((x) => `**${x.titulo}** · ${x.detalhe}`);
	registrar(client, principal, 'migracao', { titulo: 'O servidor reserva deixou de estar pronto', certo: false, detalhe: 'a conferência diária achou um problema', linhas: [['O que falta', graves.join('\n')]] });
	await avisarResponsaveis(client, principal, 'O servidor reserva deixou de estar pronto', [...graves, 'Se o servidor principal cair agora, a migração não começa: resolva antes.'], 0xfee75c);
}
