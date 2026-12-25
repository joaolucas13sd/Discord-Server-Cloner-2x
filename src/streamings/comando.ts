import { InteractionContextType, SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction, type SlashCommandIntegerOption, type SlashCommandStringOption } from 'discord.js';
import { icone } from '../emojis';
import { idDoSite } from '../pedidos/site';
import { podeUsar, type Funcao } from '../permissoes';
import { FUSO_BRASILIA, dataValida, instanteLocal } from '../util/tempo';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, container, painel, texto, trecho, type Painel } from '../util/ui';
import { adicionar, cancelar, mudarVencimento, procurar, renovar } from './assinaturas';
import { DIA, DIAS_PADRAO, LIMITES, OPCOES, PRODUTOS, codigoDa, emData, lerCodigo, listar, situacaoDa, verAssinatura } from './dados';
import { agir } from './painel';
import { FILTROS, emUmaLinha, painelAssinatura, painelLista } from './telas';

/** /streaming: a equipe procura, lista, adiciona, renova, cancela e muda o vencimento das assinaturas. Tudo aparece só para quem usou. */

const qual = (o: SlashCommandStringOption) => o.setName('assinatura').setDescription('O código (ST-0001) ou o nome do cliente').setRequired(true).setAutocomplete(true).setMaxLength(100);
const duracao = (o: SlashCommandIntegerOption) => o.setName('dias').setDescription(`Quantos dias (sem isto, ${DIAS_PADRAO})`).setMinValue(LIMITES.dias[0]).setMaxValue(LIMITES.dias[1]);

export const data = new SlashCommandBuilder()
	.setName('streaming')
	.setDescription('Administra as assinaturas de streaming (só a equipe)')
	.setContexts(InteractionContextType.Guild)
	.addSubcommand((s) => s.setName('buscar').setDescription('Procura uma assinatura').addStringOption((o) => o.setName('texto').setDescription('Código, pedido, produto, nome, e-mail ou ID do Discord').setRequired(true).setMaxLength(120)))
	.addSubcommand((s) =>
		s
			.setName('listar')
			.setDescription('Lista as assinaturas')
			.addStringOption((o) => o.setName('mostrar').setDescription('Quais (sem isto, as que estão em andamento)').addChoices(Object.entries(FILTROS).map(([value, f]) => ({ name: f.nome, value })))),
	)
	.addSubcommand((s) =>
		s
			.setName('adicionar')
			.setDescription('Registra uma assinatura à mão')
			.addUserOption((o) => o.setName('cliente').setDescription('De quem é').setRequired(true))
			.addStringOption((o) => o.setName('streaming').setDescription('Qual streaming').setRequired(true).addChoices(PRODUTOS.map((p) => ({ name: p.nome, value: p.id }))))
			.addStringOption((o) => o.setName('plano').setDescription('Conta completa ou perfil').addChoices(OPCOES.map((x) => ({ name: x, value: x }))))
			.addStringOption((o) => o.setName('inicio').setDescription('Quando começou, como 25/12/2026 (sem isto, hoje)').setMaxLength(10))
			.addIntegerOption(duracao)
			.addStringOption((o) => o.setName('pedido').setDescription('O ID do pedido na loja (ord_…)').setMaxLength(60))
			.addStringOption((o) => o.setName('email').setDescription('O e-mail da compra').setMaxLength(120)),
	)
	.addSubcommand((s) => s.setName('renovar').setDescription('Soma mais dias a uma assinatura').addStringOption(qual).addIntegerOption(duracao))
	.addSubcommand((s) => s.setName('cancelar').setDescription('Cancela uma assinatura e para os avisos').addStringOption(qual).addStringOption((o) => o.setName('motivo').setDescription('Fica no registro da equipe').setMaxLength(200)))
	.addSubcommand((s) => s.setName('vencimento').setDescription('Muda a data de vencimento').addStringOption(qual).addStringOption((o) => o.setName('data').setDescription('Como 25/12/2026').setRequired(true).setMaxLength(10)))
	.addSubcommand((s) => s.setName('cliente').setDescription('As assinaturas de um cliente, com o histórico de cada uma').addUserOption((o) => o.setName('usuario').setDescription('O cliente').setRequired(true)));

export const funcao: Funcao = 'streamings';

/** "25/12/2026" ou "25/12/26", no minuto escolhido do dia, em Brasília. */
export function lerData(t: string, minutos: number): number | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t.trim());
	const d = m && dataValida(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
	return d ? instanteLocal(d, minutos, FUSO_BRASILIA) : null;
}
const FIM_DO_DIA = 23 * 60 + 59;

const so = (t: string): Painel => painel(container([texto(t)]));

function responder(i: ChatInputCommandInteraction<'cached'>): Painel {
	const { guild, guildId } = i;
	const por = i.user.id;
	const escrito = (nome: string) => i.options.getString(nome)?.trim() || null;
	const sub = i.options.getSubcommand();
	if (sub === 'listar') return painelLista(guild, escrito('mostrar') ?? 'vigentes');
	if (sub === 'cliente') return painelLista(guild, `p${i.options.getUser('usuario', true).id}`);
	if (sub === 'buscar') {
		const termo = escrito('texto') ?? '';
		const achadas = termo ? procurar(guildId, termo) : [];
		if (achadas.length === 1) return painelAssinatura(achadas[0]);
		return achadas.length ? painelLista(guild, 'todas', 0, undefined, achadas) : so(`${icone('info')} Não achei nenhuma assinatura com “${trecho(termo, 80)}”.`);
	}
	if (sub === 'adicionar') {
		const cliente = i.options.getUser('cliente', true);
		const produto = PRODUTOS.find((p) => p.id === escrito('streaming'));
		const [inicio, pedido, email] = [escrito('inicio'), escrito('pedido'), escrito('email')];
		const em = inicio ? lerData(inicio, 12 * 60) : Date.now();
		if (!produto) return so(ruim('escolha o streaming na lista'));
		if (cliente.bot) return so(ruim('um bot não pode ser o cliente'));
		if (em === null || em > Date.now() + DIA || em < Date.now() - LIMITES.dias[1] * DIA) return so(ruim('não entendi o início. Escreva uma data que já passou, como 25/12/2026'));
		if (pedido && !idDoSite(pedido)) return so(ruim('o pedido tem só letras, números, “_” e “-”, como ord_AbC123'));
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return so(ruim('esse e-mail não parece certo'));
		const r = adicionar(guildId, por, { produtoId: produto.id, produto: produto.nome, opcao: escrito('plano'), pessoa: cliente.id, dias: i.options.getInteger('dias') ?? DIAS_PADRAO, em, pedido, email });
		if ('erro' in r) return so(ruim(r.erro));
		return painelAssinatura(r, agir(guild, por, r.n, 'adicionou', null, `Registrei a **${codigoDa(r.n)}**.`));
	}
	// As outras mudam uma assinatura que já existe
	const n = lerCodigo(escrito('assinatura') ?? '');
	const antes = n === null ? undefined : verAssinatura(guildId, n);
	if (!antes) return so(ruim('não achei essa assinatura. Escolha uma da lista ou escreva o código, como ST-0001'));
	const ver = (oQue: string, erro: string | null, certo: () => string) => painelAssinatura(verAssinatura(guildId, antes.n)!, agir(guild, por, antes.n, oQue, erro, certo()));
	const agora = () => emData(verAssinatura(guildId, antes.n)!.venc);
	if (sub === 'renovar') {
		const dias = i.options.getInteger('dias') ?? DIAS_PADRAO;
		return ver(`renovou por ${dias} dias`, renovar(guildId, antes.n, dias, por), () => `Renovei. O novo vencimento é ${agora()}.`);
	}
	if (sub === 'cancelar') return ver('cancelou', cancelar(guildId, antes.n, escrito('motivo') ?? 'cancelada pela equipe', por), () => 'Cancelei a assinatura. O botão **Reativar** desfaz.');
	const venc = lerData(escrito('data') ?? '', FIM_DO_DIA);
	if (venc === null || Math.abs(venc - Date.now()) > 2 * LIMITES.dias[1] * DIA) return so(ruim('não entendi a data. Escreva como 25/12/2026'));
	return ver(`mudou o vencimento para ${emData(venc)}`, mudarVencimento(guildId, antes.n, venc, por), () => `O vencimento agora é ${agora()}.`);
}

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	await i.reply({ ...responder(i), flags: FLAGS_PAINEL_NOVO });
}

/** A lista que aparece enquanto a pessoa escreve a assinatura. */
export async function autocompletar(i: AutocompleteInteraction<'cached'>): Promise<void> {
	if (!podeUsar(i.member, funcao, i.memberPermissions)) return i.respond([]);
	const t = i.options.getFocused().trim();
	const achadas = t ? procurar(i.guildId, t) : [...listar(i.guildId)].filter((a) => !a.cancelada).sort((x, y) => x.venc - y.venc);
	const n = t ? lerCodigo(t) : null;
	const exata = n === null ? undefined : verAssinatura(i.guildId, n);
	const lista = [...(exata ? [exata] : []), ...achadas.filter((a) => a !== exata)].filter((a) => i.options.getSubcommand() !== 'cancelar' || situacaoDa(a) !== 'cancelada');
	return i.respond(lista.slice(0, 25).map((a) => ({ name: emUmaLinha(i.guild, a), value: codigoDa(a.n) })));
}
