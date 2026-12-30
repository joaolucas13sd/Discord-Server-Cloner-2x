import type { Guild } from 'discord.js';
import { ErroDosPedidos } from '../pedidos/api';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, objeto, pessoaDe, type Objeto } from '../pedidos/site';
import { esconderPix } from '../premios/formatos';
import { esperaDaTentativa } from '../util/discord';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { adiarDecisao, chaveNaMemoria, decisoesNaHora, ehTipoDeChave, guardarSaques, lembrarChave, siteConfirmou, siteRecusou, verSaque, type AvisoDeSaque, type Saque, type SituacaoDoSaque } from './saques';
import { DIA, ROTA as DOS_AFILIADOS, centavos, moedaDe, vazio } from './site';

/** O que o site diz de um saque, e o que a equipe decide contado a ele. A mesma conexão assinada dos afiliados; o contrato está em docs/saques-site.md. */

export const ROTA = `${DOS_AFILIADOS}/saques`;
const chamar = (metodo: 'GET' | 'POST', rota: string, dados: Record<string, unknown>) => chamarRota(metodo, `${ROTA}/${rota}`, dados, { respostaAssinada: true });

const TIPOS: readonly unknown[] = ['affiliate.withdrawal.requested', 'affiliate.withdrawal.updated'];
/** As situações, como o site escreve. */
const SITUACOES_DO_SITE: Record<string, SituacaoDoSaque> = { aguardando_aprovacao: 'aguardando', aprovado: 'aprovado', pago: 'pago', rejeitado: 'rejeitado' };
type Recusa = 'tipo_invalido' | 'afiliado_invalido' | 'discord_invalido' | 'saque_invalido' | 'valor_invalido' | 'data_invalida' | 'situacao_invalida';

/** A chave como o afiliado escreveu. Uma que não dá para mostrar com segurança não segura o pedido: a mensagem manda ver no site. */
function lerPix(v: unknown): AvisoDeSaque['pix'] {
	const p = objeto(v);
	const t = typeof p.chave === 'string' ? p.chave.trim() : '';
	const chave = /^[^\s`][^`\r\n\t]{2,139}$/.test(t) ? t : null;
	const escondida = escrita(140, p.escondida);
	return { tipo: ehTipoDeChave(p.tipo) ? p.tipo : null, chave, escondida: chave && (!escondida || escondida.includes(chave)) ? esconderPix(chave) : escondida };
}

/** O afiliado e o saque, como vêm nos avisos e na consulta. O que não serve volta para o site com o motivo. */
function lerSaque(e: Objeto): AvisoDeSaque | Recusa {
	const [a, s] = [objeto(e.afiliado), objeto(e.saque)];
	const [afiliado, id] = [idDoSite(a.id), idDoSite(s.id)];
	if (!afiliado) return 'afiliado_invalido';
	if (!vazio(a.discord_id) && !pessoaDe(a.discord_id)) return 'discord_invalido';
	if (!id) return 'saque_invalido';
	const [valor, moeda] = [centavos(s.valor_centavos), moedaDe(s.moeda)];
	if (!valor || !moeda) return 'valor_invalido';
	const situacao = typeof s.situacao === 'string' && Object.hasOwn(SITUACOES_DO_SITE, s.situacao) ? SITUACOES_DO_SITE[s.situacao] : null;
	if (!situacao) return 'situacao_invalida';
	const pedido = dataDe(s.solicitado_em);
	const aprovado = dataDe(s.aprovado_em);
	const em = dataDe({ aguardando: pedido, aprovado, pago: s.pago_em, rejeitado: s.rejeitado_em }[situacao]) ?? Date.now();
	if (!pedido || Math.max(pedido, em) > Date.now() + DIA) return 'data_invalida';
	return { id, valor, moeda, situacao, pedido, aprovado, em, pix: lerPix(s.pix), motivo: situacao === 'rejeitado' ? escrita(300, s.motivo) : null, afiliado: { id: afiliado, nome: escrita(80, a.nome), pessoa: pessoaDe(a.discord_id) } };
}
export const lerAvisoDeSaque = (e: Objeto): AvisoDeSaque | Recusa => (TIPOS.includes(e.tipo) ? lerSaque(e) : 'tipo_invalido');

// ---------- Perguntar de um saque ----------

/** O saque como está no site agora. Se mudou por lá, muda aqui também. */
async function consultar(guild: Guild, id: string): Promise<AvisoDeSaque> {
	const lido = lerSaque(objeto(await chamar('GET', 'ver', { id })));
	if (typeof lido === 'string' || lido.id !== id) throw new ErroDosPedidos('o site respondeu de outro jeito, e não usei nada da resposta', 'resposta');
	guardarSaques(guild, [lido]);
	return lido;
}

/** A chave Pix inteira de um saque em aberto. null = o site não tem uma que eu possa mostrar; undefined = ele não respondeu. */
export async function chaveDoSaque(guild: Guild, s: Saque): Promise<string | null | undefined> {
	if (chaveNaMemoria(s) === undefined && !faltaDoSite(guild.id).length) {
		try {
			const { pix } = await consultar(guild, s.id);
			// Se os dados não batem com os que eu tinha, ela já ficou de fora
			if (!pix.chave) lembrarChave(s, null);
		} catch (e) {
			if (e instanceof ErroDosPedidos && e.codigo === 'saque_nao_encontrado') lembrarChave(s, null);
		}
	}
	return chaveNaMemoria(s);
}

// ---------- A decisão da equipe ----------

/**
 * O site entendeu e não aceitou: mandar igual de novo dá no mesmo. Um 404 sem este código é a rota que ainda não existe, um
 * erro sem código nenhum pode nem ser dele (uma barreira no caminho), e "ocupado" passa: nesses, tento de novo.
 */
const recusou = (e: unknown): e is ErroDosPedidos => e instanceof ErroDosPedidos && e.codigo !== 'ocupado' && (e.codigo === 'saque_nao_encontrado' || ([400, 403, 409, 410, 422].includes(e.status ?? 0) && !e.codigo.startsWith('http_')));

/**
 * Conta ao site o que a equipe decidiu. É ele que confere a situação e o saldo: só depois do "sim" dele o saque muda aqui.
 * Sem resposta, tento de novo mais tarde: repetir a mesma mudança não faz nada de novo lá.
 */
export const contarDecisao = (guild: Guild, id: string): Promise<void> =>
	comTrava(`saque-site:${guild.id}:${id}`, async () => {
		const s = verSaque(guild.id, id);
		if (!s?.quer || !s.querId || s.querProxima > Date.now()) return;
		const depois = (e: unknown) => {
			adiarDecisao(guild.id, id, s.querId!, Date.now() + esperaDaTentativa(s.querVezes + 1));
			if (!s.querVezes) console.warn(`💸 Saques dos afiliados: o site não confirmou uma decisão: ${explicarErro(e)}. Tento de novo sozinho.`);
		};
		try {
			if (faltaDoSite(guild.id).length) throw new ErroDosPedidos('os Pedidos do site não estão conectados', 'sem_conexao');
			const r = objeto(await chamar('POST', 'status', { saque_id: s.id, situacao: s.quer, motivo: s.querMotivo ?? '', atendente: { id: s.querPor, nome: s.querNome } }));
			const d = objeto(r.saque);
			// O "sim" só vale se for deste saque, com este valor e nesta situação
			if (r.ok !== true || d.id !== s.id || d.situacao !== s.quer || d.valor_centavos !== s.valor) throw new ErroDosPedidos('o site respondeu de outro jeito, e não usei nada da resposta', 'resposta');
			// Na primeira vez que conto, "não mudou" quer dizer que alguém fez antes. Nas outras, pode ter sido eu
			siteConfirmou(guild, id, s.querId, r.mudou === false && !s.querVezes);
		} catch (e) {
			if (!recusou(e)) return depois(e);
			if (e.codigo === 'situacao') {
				// Alguém mudou antes de mim: vejo como ficou. Se mudou mesmo, a decisão sai daqui junto
				try {
					await consultar(guild, id);
				} catch (outro) {
					return depois(outro);
				}
			}
			siteRecusou(guild, id, s.querId, explicarErro(e), e.codigo === 'saldo');
		}
	});

export async function contarDecisoes(guild: Guild): Promise<void> {
	for (const { id } of decisoesNaHora(guild.id)) await contarDecisao(guild, id);
}
