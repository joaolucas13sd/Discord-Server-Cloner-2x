import type { Guild } from 'discord.js';
import { ErroDosPedidos } from '../pedidos/api';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, objeto, pessoaDe, type Objeto } from '../pedidos/site';
import { esperaDaTentativa } from '../util/discord';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { adiarDecisao, decisoesNaHora, ehSituacao, ehTipoDeChave, guardarSaques, siteConfirmou, siteRecusou, verSaque, type AvisoDeSaque } from './saques';
import { DIA, ROTA as DOS_AFILIADOS, centavos, moedaDe, vazio } from './site';

/** O que o site diz dos saques, e o que a equipe decide contado a ele. A mesma conexão assinada dos afiliados; o contrato está em docs/saques-site.md. */

const ROTA = `${DOS_AFILIADOS}/saques`;

const TIPOS: Record<string, AvisoDeSaque['tipo']> = { 'affiliate.withdrawal.requested': 'pedido', 'affiliate.withdrawal.updated': 'mudou' };
type Recusa = 'tipo_invalido' | 'afiliado_invalido' | 'discord_invalido' | 'saque_invalido' | 'valor_invalido' | 'chave_invalida' | 'data_invalida' | 'situacao_invalida';

/** A chave como o afiliado escreveu. null = não serve (e o motivo nunca leva a chave junto). */
function lerChave(v: unknown): AvisoDeSaque['chave'] {
	const { tipo, chave } = objeto(v);
	const t = typeof chave === 'string' ? chave.trim() : '';
	return ehTipoDeChave(tipo) && /^[^\s`][^`\r\n\t]{2,139}$/.test(t) ? { tipo, chave: t } : null;
}

/** Confere cada campo do aviso: o que não serve volta para o site com o motivo. */
export function lerAvisoDeSaque(e: Objeto): AvisoDeSaque | Recusa {
	const tipo = typeof e.tipo === 'string' && Object.hasOwn(TIPOS, e.tipo) ? TIPOS[e.tipo] : null;
	if (!tipo) return 'tipo_invalido';
	const [a, s] = [objeto(e.afiliado), objeto(e.saque)];
	const [afiliado, id] = [idDoSite(a.id), idDoSite(s.id)];
	if (!afiliado) return 'afiliado_invalido';
	if (!vazio(a.discord_id) && !pessoaDe(a.discord_id)) return 'discord_invalido';
	if (!id) return 'saque_invalido';
	const [valor, moeda, devolvido] = [centavos(s.valor_centavos), moedaDe(s.moeda), centavos(s.saldo_devolvido_centavos)];
	if (!valor || !moeda || (!vazio(s.saldo_devolvido_centavos) && devolvido === null)) return 'valor_invalido';
	const chave = lerChave(s.pix);
	// Sem a chave não dá para pagar. Quando o saque já existe, ela não precisa vir de novo
	if (!chave && (tipo === 'pedido' || !vazio(s.pix))) return 'chave_invalida';
	if (tipo === 'mudou' && !ehSituacao(s.situacao)) return 'situacao_invalida';
	const pedido = dataDe(s.solicitado_em);
	const em = tipo === 'pedido' ? pedido : dataDe(s.atualizado_em);
	if (!pedido || !em || Math.max(pedido, em) > Date.now() + DIA) return 'data_invalida';
	const por = objeto(s.responsavel);
	return {
		tipo, id, valor, moeda, chave, pedido, em, devolvido,
		afiliado: { id: afiliado, nome: escrita(80, a.nome), pessoa: pessoaDe(a.discord_id) },
		// Um pedido novo sempre começa esperando: aprovar é da equipe
		situacao: tipo === 'mudou' && ehSituacao(s.situacao) ? s.situacao : 'aguardando',
		motivo: escrita(500, s.motivo),
		por: vazio(s.responsavel) ? null : { id: pessoaDe(por.discord_id), nome: escrita(80, por.nome) },
	};
}

const leitor = criarLeitorDeAvisos<AvisoDeSaque>({ rota: ROTA, evento: 'afiliados.integracao', linhas: [['Fila', 'saques dos afiliados']], nome: '💸 Saques dos afiliados', ritmo: { avisos: 30_000 }, respostaAssinada: true, ler: lerAvisoDeSaque, guardar: guardarSaques });
export const { buscar: lerSaques, estado: estadoDosSaques, buscarJa: buscarSaquesJa } = leitor;
export const situacaoDosSaques = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os saques. Confiro de novo a cada 10 minutos');

// ---------- A decisão da equipe ----------

/**
 * O site entendeu e não aceitou: mandar igual de novo dá no mesmo. Um 404 sem este código é a rota que ainda não existe, e um
 * erro sem código nenhum pode nem ser dele (uma barreira no caminho): aí tento de novo.
 */
const recusou = (e: unknown): e is ErroDosPedidos => e instanceof ErroDosPedidos && (e.codigo === 'saque_nao_encontrado' || ([400, 403, 409, 410, 422].includes(e.status ?? 0) && !e.codigo.startsWith('http_')));

/**
 * Conta ao site o que a equipe decidiu. É ele que confere o ID, o valor e a situação, e que mexe no saldo: só depois do
 * "sim" dele o saque muda aqui. Sem resposta, tento de novo mais tarde com o mesmo ID, e ele não faz duas vezes.
 */
export const contarDecisao = (guild: Guild, id: string): Promise<void> =>
	comTrava(`saque-site:${guild.id}:${id}`, async () => {
		const s = verSaque(guild.id, id);
		if (!s?.quer || !s.querId || s.querProxima > Date.now()) return;
		try {
			if (faltaDoSite(guild.id).length) throw new ErroDosPedidos('os Pedidos do site não estão conectados', 'sem_conexao');
			const r = objeto(
				await chamarRota(
					'POST',
					`${ROTA}/status`,
					{ id: s.querId, saque_id: s.id, situacao: s.quer, anterior: s.situacao, valor_centavos: s.valor, moeda: s.moeda, motivo: s.querMotivo, em: new Date(s.querEm!).toISOString(), responsavel: { discord_id: s.querPor, nome: s.querNome } },
					{ respostaAssinada: true },
				),
			);
			const d = objeto(r.saque);
			// O "sim" só vale se for deste saque, com este valor e nesta situação
			if (d.id !== s.id || d.situacao !== s.quer || d.valor_centavos !== s.valor) throw new ErroDosPedidos('o site respondeu de outro jeito, e não usei nada da resposta', 'resposta');
			siteConfirmou(guild, id, s.querId, centavos(d.saldo_devolvido_centavos));
		} catch (e) {
			if (recusou(e)) return siteRecusou(guild, id, s.querId, explicarErro(e));
			adiarDecisao(guild.id, id, s.querId, Date.now() + esperaDaTentativa(s.querVezes + 1));
			if (!s.querVezes) console.warn(`💸 Saques dos afiliados: o site não confirmou uma decisão: ${explicarErro(e)}. Tento de novo sozinho.`);
		}
	});

export async function contarDecisoes(guild: Guild): Promise<void> {
	for (const { id } of decisoesNaHora(guild.id)) await contarDecisao(guild, id);
}
