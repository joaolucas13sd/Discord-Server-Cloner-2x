import type { Guild, GuildMember } from 'discord.js';
import { apagarPublicacao, registrada } from '../entregues/motor';
import { entregaSalva, registrarEntrega } from '../entregues/registro';
import { problema } from '../entregues/banco';
import { emRobux } from '../robux/campos';
import { ganhadorDo, type Premio } from './banco';
import { numeroDoPremio } from './formatos';

/** Os prêmios pagos por este módulo na Central de entregas, iguais aos dos Pedidos do site. O módulo não sabe o Discord do ganhador, nem mostra o nome dele. */
export async function contarACentral(guild: Guild, p: Premio, quem: GuildMember, nota: string | null): Promise<void> {
	if (problema() || !p.valor) return;
	const categoria = p.tipo === 'pix' ? 'raspadinha' : 'roleta';
	const pedido = numeroDoPremio(p.numero).replace(/^#/, '');
	const ja = entregaSalva(guild.id, categoria, pedido);
	if (p.status !== 'pago') {
		if (ja?.situacao === 'entregue') await apagarPublicacao(guild, ja.chave, quem.id, 'o prêmio deixou de estar pago');
		return;
	}
	const agora = Date.now();
	const { entrega, nova } = registrarEntrega({
		guild: guild.id,
		categoria,
		pedido,
		compra: p.pedidoId,
		origem: categoria === 'roleta' ? 'roleta' : 'site',
		produto: categoria === 'roleta' ? emRobux(p.valor) : 'Raspadinha Pix',
		quantidade: categoria === 'roleta' ? p.valor : null,
		valor: categoria === 'roleta' ? p.pago : p.valor,
		moeda: 'BRL',
		quem: { id: quem.id, nome: quem.displayName },
		em: agora,
		nota,
		dados: {
			compradoEm: p.compradoEm,
			...(categoria === 'roleta' ? { participacao: pedido, roblox: { usuario: ganhadorDo(p).contato, id: null, exibicao: null, avatar: null, rosto: null } } : {}),
		},
	});
	if (nova) registrada(guild, entrega);
}
