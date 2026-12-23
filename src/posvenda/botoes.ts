import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { ID_VALIDO } from '../clientes/api';
import { corDoTema, icone } from '../emojis';
import { nomeDoPagamento, situacaoDaEntrega } from '../identificacao/pedido';
import { buscarCompraDetalhada, formatarPreco } from '../loja/ereemby';
import { servidorPronto } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { caber, ruim, segundos } from '../util/texto';
import { botaoLink, container, linha, painel, texto, type Painel, FLAGS_PAINEL } from '../util/ui';
import { dadosDaLojaJa, nomeSeguro } from '../vendas/catalogo';
import { servidorDasEntregas, servidorDoFeedback, verPedido, feedbackAberto } from './dados';
import { pararCiclo } from './feedback';
import { ID_PVDM } from './ids';
import { linkDaAvaliacao } from './mensagens';
import { abrirAtendimento } from './ticket';

/** Os botões das DMs do cliente. Só valem para quem o pedido pertence, e nunca mostram o que foi entregue. */

const so = (t: string): Painel => painel(container([texto(t)], corDoTema()));

async function meuPedido(id: string): Promise<Painel> {
	const c = await buscarCompraDetalhada(id);
	if (!c) return so(ruim('não achei mais esse pedido na loja'));
	const itens = c.itens.map((i) => {
		const s = situacaoDaEntrega(c, i);
		return `• **${nomeSeguro(i.nome, 100)}**${i.quantidade > 1 ? ` (${i.quantidade})` : ''}\n-# ${s.entregueEm ? `Entregue <t:${segundos(s.entregueEm)}:f>` : s.detalhe}`;
	});
	const loja = await dadosDaLojaJa();
	const link = await linkDaAvaliacao(loja.site, id, null, 'compras');
	return painel(
		container(
			[
				texto(`## 📦 Meu pedido\n🧾 **Pedido:** \`${c.id}\`\n📅 **Data:** <t:${segundos(c.criadaEm)}:f>\n${icone('dinheiro')} **Total:** ${formatarPreco(c.total, 'BRL')}\n${icone('info')} **Pagamento:** ${nomeDoPagamento(c.pagamento)}`),
				texto(caber(itens, 2500).join('\n')),
				...(link ? [linha(botaoLink('Ver no site', link))] : []),
			],
			corDoTema(),
		),
	);
}

export async function tratarDm(i: ButtonInteraction): Promise<void> {
	const [prefixo, acao, id = ''] = i.customId.split(':');
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const responder = (p: Painel) => i.editReply({ ...p, flags: FLAGS_PAINEL });
	const p = verPedido(id);
	// A mensagem pode ter sido encaminhada: quem manda é o registro do pedido, e não quem tem o botão
	if (!p || p.pessoa !== i.user.id || !ID_VALIDO.test(i.user.id)) return void (await responder(so(ruim('esse botão é só de quem fez a compra, ou o pedido já saiu dos meus registros'))));
	switch (`${prefixo}:${acao}`) {
		case ID_PVDM.pedido:
			try {
				return void (await responder(await meuPedido(id)));
			} catch {
				return void (await responder(so(ruim('a loja não respondeu agora. Tente de novo daqui a pouco'))));
			}
		case ID_PVDM.ticket: {
			const guild = servidorPronto(i.client, servidorDasEntregas());
			const membro = guild && (await buscarMembro(guild, i.user.id));
			if (!membro) return void (await responder(so(ruim(guild ? 'você precisa estar no nosso servidor para abrir um atendimento' : 'o atendimento não está disponível agora'))));
			const r = await abrirAtendimento(membro, { id, nome: p.itens[0]?.nome ?? 'Compra no site' });
			return void (await responder('erro' in r ? so(ruim(r.erro)) : painel(container([texto(`## 🎫 Atendimento aberto\nNossa equipe já recebeu o seu pedido \`${id}\`.`), linha(botaoLink('Ir para o atendimento', r.link))], corDoTema()))));
		}
		case ID_PVDM.parar:
			if (feedbackAberto(p)) pararCiclo(servidorPronto(i.client, servidorDoFeedback()), p);
			return void (await responder(so(`${icone('sucesso')} Pronto: não mando mais lembretes deste pedido. Se quiser avaliar, o botão da mensagem continua funcionando.`)));
	}
}
