import { InteractionContextType, SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction } from 'discord.js';
import { registrarNegado } from '../logs/negado';
import { ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, container, painel, texto, trecho } from '../util/ui';
import { bancoDa } from './banco';
import { semBanco } from './cliques';
import { podeEntregar } from './equipe';
import type { Fila } from './fila';
import { NA_PAGINA, listar, pedidoDoCanal, procurar, verPedido } from './pedidos';
import { emUmaLinha, painelFila, painelPedido } from './telas';

/** /nitro, /decoracoes e /impulsos: os entregadores abrem a fila, ou um pedido dela. Confere aqui quem usa: eles não têm a função da fila. */
export const comandoDaFila = (f: Fila) => ({
	data: new SlashCommandBuilder()
		.setName(f.comando.nome)
		.setDescription(f.comando.descricao)
		.setContexts(InteractionContextType.Guild)
		.addStringOption((o) => o.setName('pedido').setDescription('Abrir um pedido pelo ID, ou por um pedaço dele').setAutocomplete(true).setMaxLength(60)),

	funcao: undefined,

	async executar(i: ChatInputCommandInteraction<'cached'>): Promise<void> {
		const responder = (p: ReturnType<typeof painel>) => i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
		if (!podeEntregar(f, i.member, i.memberPermissions)) {
			registrarNegado(i, `\`/${f.comando.nome}\``);
			await responder(painel(container([texto(ruim(`só os ${f.entregadores} e os administradores usam este comando`))])));
			return;
		}
		if (bancoDa(f).problema()) return void (await responder(semBanco(f)));
		const termo = i.options.getString('pedido')?.trim();
		// Sem dizer qual, dentro do canal de um pedido, é o dele
		const daqui = termo ? verPedido(f, i.guildId, termo) : pedidoDoCanal(f, i.guildId, i.channelId);
		if (daqui) return void (await responder(painelPedido(i.member, daqui)));
		const achados = termo ? procurar(f, i.guildId, termo) : undefined;
		if (achados?.length === 1) return void (await responder(painelPedido(i.member, achados[0])));
		const aviso = !termo ? undefined : achados?.length ? (achados.length > NA_PAGINA ? ruim(`achei ${achados.length} pedidos, e mostro ${NA_PAGINA}. Escreva mais do ID`) : undefined) : ruim(`não achei nenhum pedido com “${trecho(termo, 60)}”`);
		await responder(painelFila(f, i.member, 'fila', 0, aviso, achados?.length ? achados : undefined));
	},

	async autocompletar(i: AutocompleteInteraction<'cached'>): Promise<void> {
		if (!podeEntregar(f, i.member, i.memberPermissions) || bancoDa(f).problema()) return i.respond([]);
		const termo = i.options.getFocused().trim();
		const achados = termo ? procurar(f, i.guildId, termo) : listar(f, i.guildId, 'fila', 0, 25).itens;
		return i.respond(achados.slice(0, 25).map((p) => ({ name: emUmaLinha(p), value: p.id })));
	},
});
