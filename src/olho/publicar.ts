import type { Guild } from 'discord.js';
import { falhaPassageira, sumiu } from '../util/discord';
import { FLAGS_PAINEL, canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerConfig, mudarDados, mudarOcorrencia, ocorrenciaDe, verDados, type Destino, type MensagemNoCanal, type Publicacao } from './dados';
import { comMencao, mandarUmaVez, noCanal, type CanalDoOlho } from './destinos';
import { marcaDoAviso, pioraDoSite, problemaDoSite, relatorioDoSite, voltaDoSite } from './mensagens-do-site';

/**
 * Publica os avisos do site, na ordem em que chegaram. Quem decide o que é problema, a gravidade e quando avisar é o site.
 * Cada passo feito fica anotado no disco: depois de um reinício, continuo de onde parei, sem repetir.
 */

const acharPublicacao = (guildId: string, id: string) => verDados(guildId).publicar.find((p) => p.id === id);
const mudarPublicacao = (guildId: string, id: string, mudar: (p: Publicacao, d: Parameters<Parameters<typeof mudarDados>[1]>[0]) => void) =>
	mudarDados(
		guildId,
		(d) => {
			const p = d.publicar.find((x) => x.id === id);
			if (p) mudar(p, d);
		},
		{ logo: true },
	);

/** Devolve false se a mensagem foi apagada. Uma falha passageira sobe, para tentar de novo. */
async function editarMensagem(guild: Guild, m: MensagemNoCanal, components: unknown): Promise<boolean> {
	const canal = canalDeTexto(guild, m.canalId);
	if (!canal) return false;
	try {
		await canal.messages.edit(m.id, { components: components as never, flags: FLAGS_PAINEL, allowedMentions: { parse: [] } });
		return true;
	} catch (e) {
		if (falhaPassageira(e)) throw e;
		if (!sumiu(e)) console.warn(`🛡️ Olho de Deus: não consegui atualizar um aviso do site: ${explicarErro(e)}`);
		return false;
	}
}

/** `livres` = quantas chamadas ainda posso fazer nesta volta. */
export async function publicarDoSite(guild: Guild, livres: { n: number }): Promise<void> {
	const g = guild.id;
	/** Um canal com problema segura só o que vai para ele, para a ordem não mudar. */
	const travados = new Set<Destino>();

	for (const { id } of [...verDados(g).publicar]) {
		const pub = acharPublicacao(g, id);
		if (!pub) continue;
		let completo = true;
		const marca = marcaDoAviso(id);
		const passo = async (nome: string, d: Destino, fazer: (canal: CanalDoOlho) => Promise<void>) => {
			const chave = `${nome}:${d}`;
			if (acharPublicacao(g, id)?.feitos.includes(chave)) return;
			if (livres.n <= 0 || travados.has(d)) completo = false;
			else {
				livres.n--;
				if (await noCanal(guild, d, fazer)) return mudarPublicacao(g, id, (p) => void p.feitos.push(chave));
				completo = false;
			}
			travados.add(d);
		};
		const postar = (d: Destino, montar: () => Parameters<typeof mandarUmaVez>[2], aoMandar: (m: MensagemNoCanal) => void = () => {}) =>
			passo('postar', d, async (canal) => {
				const jaComecei = !!acharPublicacao(g, id)?.comecados.includes(d);
				if (!jaComecei) mudarPublicacao(g, id, (p) => void p.comecados.push(d));
				aoMandar({ canalId: canal.id, id: await mandarUmaVez(canal, d, montar(), marca, jaComecei) });
			});

		if (pub.auditoria) {
			const a = pub.auditoria;
			await passo('postar', 'central', async (canal) => {
				const antes = verDados(g).relatorioDoSite;
				const calmo = a.situacao === 'ok' && a.completa && !a.bloqueado && a.problemas.total === 0;
				const m = relatorioDoSite(a, marca);
				// Nada de novo desde o último: atualizo a mesma mensagem, para o canal não encher
				let onde = calmo && antes?.calmo && antes.canalId === canal.id && (await editarMensagem(guild, antes, m.components)) ? antes : null;
				if (!onde) {
					const jaComecei = !!acharPublicacao(g, id)?.comecados.includes('central');
					if (!jaComecei) mudarPublicacao(g, id, (p) => void p.comecados.push('central'));
					onde = { canalId: canal.id, id: await mandarUmaVez(canal, 'central', m, marca, jaComecei), calmo };
				}
				mudarDados(g, (d) => void (d.relatorioDoSite = { canalId: onde.canalId, id: onde.id, calmo }), { logo: true });
			});
		} else if (pub.problema) {
			const p = pub.problema;
			const c = { marca, ocorrencia: pub.ocorrencia };
			const minhas = () => verDados(g).mensagensDoSite[p.id] ?? {};
			const guardar = (d: Destino) => (m: MensagemNoCanal) => {
				mudarDados(g, (x) => void ((x.mensagensDoSite[p.id] ??= {})[d] = m), { logo: true });
				if (pub.ocorrencia) mudarOcorrencia(g, pub.ocorrencia, (o) => void (o.mensagens[d] = m));
			};
			/** A mensagem original. Se o problema já passou enquanto esperava, não chamo ninguém. */
			const original = (d: Destino) =>
				postar(
					d,
					() => {
						const m = problemaDoSite(p, c);
						return pub.ocorrencia && ocorrenciaDe(g, pub.ocorrencia)?.resolvida ? m : comMencao(guild, m, p.gravidade, d);
					},
					guardar(d),
				);
			const editar = async (d: Destino) => {
				const m = minhas()[d];
				// A original ainda espera a vez neste canal: esta também espera
				if (travados.has(d)) completo = false;
				// Sem a marca do aviso novo: ela é só da mensagem que ele publica
				else if (m) await passo('editar', d, async () => void (await editarMensagem(guild, m, problemaDoSite(p, { ...c, marca: 'atualizado' }).components)));
			};
			if (pub.tipo === 'problema') {
				await original('site');
				if (p.gravidade === 'critico') await original('criticos');
			} else if (pub.tipo === 'atualizado') {
				await editar('site');
				await editar('criticos');
				// Sem a original (perdi ou nunca vi), a mensagem completa vale mais que o aviso curto
				if (minhas().site) await postar('site', () => comMencao(guild, pioraDoSite(p, c), p.gravidade, 'site'));
				else await original('site');
				if (p.gravidade === 'critico' && (!minhas().criticos || acharPublicacao(g, id)?.comecados.includes('criticos'))) await original('criticos');
			} else {
				await editar('site');
				await editar('criticos');
				await postar('restaurados', () => voltaDoSite(p, c, pub.por ?? null), (m) => pub.ocorrencia && mudarOcorrencia(g, pub.ocorrencia, (o) => void (o.mensagens.restaurados = m)));
			}
		}
		if (completo)
			mudarPublicacao(g, id, (p, d) => {
				d.publicar = d.publicar.filter((x) => x !== p);
				if (p.tipo === 'resolvido' && p.problema) delete d.mensagensDoSite[p.problema.id];
			});
		if (!lerConfig(g).ativo) return;
	}
}
