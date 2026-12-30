import { OverwriteType, PermissionFlagsBits, PermissionsBitField, type Client, type Guild, type GuildBasedChannel, type GuildMember, type Role } from 'discord.js';
import { verModulo } from '../armazenamento';
import { verPessoa } from '../clientes/cargo-dados';
import { emailCadastrado } from '../identificacao/dados';
import { FUNCOES, cargosDaFuncao, cargosDeAdmin, cargosDeSuporte, ehAdminDoBot, ehDonoDoBot, podeUsar, type Funcao } from '../permissoes';
import { comprasDoCliente } from '../solicitacoes/caso';
import { ticketDoCanal, verTickets } from '../tickets/dados';
import type { ConfigVendas } from '../vendas/dados';
import { MODULO_VENDAS } from '../vendas/ids';
import { verKiro } from './dados';
import { estaDesligada, type FerramentaDeclarada } from './registro';
import { NOME_DO_NIVEL, type Audiencia, type Lugar, type Nivel, type QuemPede } from './tipos';

/**
 * Quem pode o quê. O nível sai só dos cargos e das permissões que a pessoa tem no Discord agora, e das compras que a loja
 * confirma: nada do que se escreve na conversa conta. Vale a cada execução, e não só na hora de a IA escolher.
 */

/** Quem cuida de uma destas funções é da equipe de atendimento. */
const DO_ATENDIMENTO: readonly Funcao[] = ['tickets', 'pedidos', 'identificacao', 'solicitacoes', 'encomendas', 'posvenda'];

/** Lê uma vez o que a equipe configurou, para conferir vários cargos. */
function regraDosCargos(guild: Guild): (cargo: Role) => Nivel {
	const doDono = new Set(verKiro(guild.id).cargosDoDono);
	const deAdmin = new Set(cargosDeAdmin(guild.id));
	const daEquipe = new Set([
		...cargosDeSuporte(guild.id),
		...DO_ATENDIMENTO.flatMap((f) => cargosDaFuncao(guild.id, f)),
		...(verTickets(guild.id)?.paineis ?? []).flatMap((p) => p.opcoes.flatMap((o) => o.cargos)),
	]);
	const deCliente = verModulo<ConfigVendas>(guild.id, MODULO_VENDAS)?.cargoId;
	return (cargo) => {
		// @everyone é todo mundo: nunca vale mais que um membro
		if (cargo.id === guild.id) return 5;
		if (doDono.has(cargo.id)) return 1;
		if (cargo.permissions.has(PermissionFlagsBits.Administrator) || deAdmin.has(cargo.id)) return 2;
		if (daEquipe.has(cargo.id) || DO_ATENDIMENTO.some((f) => cargo.permissions.has(FUNCOES[f].permissao))) return 3;
		return cargo.id === deCliente ? 4 : 5;
	};
}

/** Os cargos do servidor que valem mais que o de um membro, por nível (os de bots ficam de fora). */
export function cargosPorNivel(guild: Guild): Map<Nivel, Role[]> {
	const nivelDoCargo = regraDosCargos(guild);
	const porNivel = new Map<Nivel, Role[]>();
	for (const cargo of [...guild.roles.cache.values()].sort((a, b) => b.position - a.position)) {
		const nivel = nivelDoCargo(cargo);
		if (nivel < 5 && !cargo.managed) porNivel.set(nivel, [...(porNivel.get(nivel) ?? []), cargo]);
	}
	return porNivel;
}

/** A loja já confirmou uma compra desta pessoa (sem perguntar de novo). */
const ehCliente = (guildId: string, id: string): boolean => {
	const p = verPessoa(guildId, id);
	return (!!p && p.situacao !== 'sem_direito') || !!emailCadastrado(guildId, id);
};

export async function nivelDe(client: Client<true>, member: GuildMember): Promise<Nivel> {
	const { guild } = member;
	if (member.id === guild.ownerId || (await ehDonoDoBot(client, member.id))) return 1;
	const doCargo = Math.min(5, ...member.roles.cache.map(regraDosCargos(guild))) as Nivel;
	if (doCargo > 2 && ehAdminDoBot(member)) return 2;
	return doCargo === 5 && ehCliente(guild.id, member.id) ? 4 : doCargo;
}

/**
 * Como as regras dos módulos veem a pessoa. O nível 1 vale como o dono do servidor, mesmo que o cargo dele não tenha a
 * permissão Administrador no Discord. Os cargos dele, e os canais que ele vê, continuam os de verdade.
 */
export const comoOsModulosVeem = (member: GuildMember, nivel: Nivel): GuildMember =>
	nivel === 1 ? (Object.create(member, { permissions: { value: new PermissionsBitField(PermissionsBitField.All) } }) as GuildMember) : member;

// ---------- A compra que ainda não conheço ----------

const VALE_POR = 10 * 60_000;
const conferidos = new Map<string, { em: number; sim: boolean }>();

/** Pergunta à loja se há uma compra ligada a este Discord. A resposta vale por alguns minutos. */
async function temCompra(guild: Guild, id: string): Promise<boolean> {
	const chave = `${guild.id}:${id}`;
	const visto = conferidos.get(chave);
	if (visto && Date.now() - visto.em < VALE_POR) return visto.sim;
	const r = await comprasDoCliente(guild, null, id);
	const sim = 'compras' in r && r.compras.length > 0;
	if (conferidos.size >= 500) conferidos.clear();
	// A loja fora do ar não quer dizer que a compra não existe
	if (!('falha' in r) || r.nenhuma) conferidos.set(chave, { em: Date.now(), sim });
	return sim;
}

// ---------- A decisão ----------

export type Decisao = { pode: true; nivel: Nivel } | { pode: false; nivel: Nivel; motivo: string };

/** A conferência completa, menos a regra do módulo (`recusa`), que precisa dos parâmetros. */
export async function autorizar(f: FerramentaDeclarada, quem: Pick<QuemPede, 'guild' | 'member' | 'nivel'>): Promise<Decisao> {
	const { guild, member } = quem;
	let { nivel } = quem;
	const nao = (motivo: string): Decisao => ({ pode: false, nivel, motivo });
	if (!verKiro(guild.id).ativo) return nao('as ferramentas estão desligadas neste servidor');
	if (estaDesligada(guild.id, f.id)) return nao(`a equipe desligou **${f.nome}**`);
	if (f.pessoal && f.nivel === 4 && nivel === 5) {
		if (!(await temCompra(guild, member.id))) return nao('não achei nenhuma compra ligada ao seu Discord. Se você já comprou, abra um ticket para a equipe conferir');
		nivel = 4;
	}
	if (nivel > f.nivel) return nao(`**${f.nome}** não está disponível para o seu nível de acesso (${NOME_DO_NIVEL[nivel].toLowerCase()})`);
	if (f.funcao && !podeUsar(comoOsModulosVeem(member, nivel), f.funcao)) return nao(`**${f.nome}** precisa da permissão para ${FUNCOES[f.funcao].nome}, que você não tem`);
	return { pode: true, nivel };
}

// ---------- Onde o resultado aparece ----------

/** O nível de quem pode menos entre todos os que veem o canal. `menos` = cargos que não contam (os liberados para aquilo); `liberada` = a pessoa que entrou pelo nome também é. */
export function audienciaDe(canal: GuildBasedChannel, menos: readonly string[] = [], liberada: (pessoa: string) => boolean = () => false): Nivel {
	const base = canal.isThread() ? canal.parent : canal;
	if (!base) return 5;
	const { guild } = base;
	const nivelDoCargo = regraDosCargos(guild);
	let audiencia: Nivel = 1;
	for (const cargo of guild.roles.cache.values()) {
		// O cargo de um bot é só dele
		if (cargo.tags?.botId || menos.includes(cargo.id) || !base.permissionsFor(cargo)?.has(PermissionFlagsBits.ViewChannel)) continue;
		audiencia = Math.max(audiencia, nivelDoCargo(cargo)) as Nivel;
	}
	// Alguém que entrou pelo nome, e não por um cargo
	const convidado = [...base.permissionOverwrites.cache.values()].some((o) => o.type === OverwriteType.Member && o.allow.has(PermissionFlagsBits.ViewChannel) && !guild.members.cache.get(o.id)?.user.bot && o.id !== guild.client.user.id && !liberada(o.id));
	return convidado ? 5 : audiencia;
}

export function lugarDoCanal(canal: GuildBasedChannel): Lugar {
	const t = ticketDoCanal(canal.guild.id, canal.id);
	if (!t) return { tipo: 'canal', canalId: canal.id, audiencia: audienciaDe(canal) };
	return { tipo: 'ticket', canalId: canal.id, audiencia: 5, ...(t.adicionados.length ? {} : { donoDoTicket: t.donoId }) };
}

/** O resultado desta ferramenta pode aparecer aqui? Se não, só quem pediu vê, num botão. */
export function apareceAqui(f: Pick<FerramentaDeclarada, 'nivel' | 'pessoal' | 'reservada'>, lugar: Lugar, pessoaId: string): boolean {
	if (lugar.audiencia === 0) return true;
	if (f.reservada) return false;
	if (f.pessoal) return lugar.tipo === 'ticket' && lugar.donoDoTicket === pessoaId;
	return lugar.audiencia <= f.nivel;
}

/** Quem viu uma resposta minha. A conversa de um ticket é do cliente dele, e conta como só dele. */
export const quemViu = (lugar: Lugar, privada: boolean): Audiencia => (privada || lugar.tipo === 'ticket' ? 0 : lugar.audiencia);

export function _esquecerCompras() {
	conferidos.clear();
}
