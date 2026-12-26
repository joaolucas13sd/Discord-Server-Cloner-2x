import { InteractionContextType, SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction } from 'discord.js';
import { registrarNegado } from '../logs/negado';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, container, painel, texto, trecho } from '../util/ui';
import { problemaDoBanco } from './banco';
import { semBanco } from './cliques';
import { podeEntregar } from './equipe';
import { NA_PAGINA, listar, pedidoDoCanal, procurar, verPedido } from './pedidos';
import { emUmaLinha, painelFila, painelPedido } from './telas';

/** /nitro: os entregadores abrem a fila, ou um pedido dela. Confere aqui quem usa: os entregadores não têm a função "nitro". */

export const data = new SlashCommandBuilder()
	.setName('nitro')
	.setDescription('A fila de entregas do Discord Nitro (só a equipe)')
	.setContexts(InteractionContextType.Guild)
	.addStringOption((o) => o.setName('pedido').setDescription('Abrir um pedido pelo ID, ou por um pedaço dele').setAutocomplete(true).setMaxLength(60));

export const funcao = undefined;

export async function executar(i: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const responder = (p: ReturnType<typeof painel>) => i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
	if (!podeEntregar(i.member, i.memberPermissions)) {
		registrarNegado(i, '`/nitro`');
		await responder(painel(container([texto(ruim('só os entregadores do Nitro e os administradores usam este comando'))])));
		return;
	}
	if (problemaDoBanco()) return void (await responder(semBanco()));
	const termo = i.options.getString('pedido')?.trim();
	// Sem dizer qual, dentro do canal de um pedido, é o dele
	const daqui = termo ? verPedido(i.guildId, termo) : pedidoDoCanal(i.guildId, i.channelId);
	if (daqui) return void (await responder(painelPedido(i.member, daqui)));
	const achados = termo ? procurar(i.guildId, termo) : undefined;
	if (achados?.length === 1) return void (await responder(painelPedido(i.member, achados[0])));
	const aviso = !termo ? undefined : achados?.length ? (achados.length > NA_PAGINA ? ruim(`achei ${achados.length} pedidos, e mostro ${NA_PAGINA}. Escreva mais do ID`) : undefined) : ruim(`não achei nenhum pedido com “${trecho(termo, 60)}”`);
	await responder(painelFila(i.member, 'fila', 0, aviso, achados?.length ? achados : undefined));
}

export async function autocompletar(i: AutocompleteInteraction<'cached'>): Promise<void> {
	if (!podeEntregar(i.member, i.memberPermissions) || problemaDoBanco()) return i.respond([]);
	const termo = i.options.getFocused().trim();
	const achados = termo ? procurar(i.guildId, termo) : listar(i.guildId, 'fila', 0, 25).itens;
	return i.respond(achados.slice(0, 25).map((p) => ({ name: emUmaLinha(p), value: p.id })));
}
