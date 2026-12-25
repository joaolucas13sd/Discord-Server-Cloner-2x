import type { Client, Guild, GuildMember } from 'discord.js';
import { servidorPronto } from '../util/discord';
import { problemaDoBanco } from './banco';
import { acertarCargos, receberMembro, type Acerto } from './cargos';
import { apagarDadosDaPessoa, desvincularConta, vencerContas } from './contas';
import { credenciais, estaLigado, lerAplicativo, mudarAplicativo, segredoIlegivel } from './dados';
import { anotar } from './eventos';
import { problemaDoSegredo } from './oauth';
import { enderecoDeRetorno, problemaFixoDoWorker } from './site';

/** O que dá para fazer com uma conta verificada, pela própria pessoa ou pela equipe, e o que acontece sozinho. */

/** Quem mais precisa saber que a pessoa se desvinculou (a autorização da migração cai junto). */
const aoSair: ((guild: Guild, pessoa: string, por: string) => void)[] = [];
export const quandoDesvincular = (f: (typeof aoSair)[number]) => void aoSair.push(f);

/** Desfaz a verificação: a pessoa perde os cargos dela e pode se verificar de novo quando quiser. null = não estava vinculada. */
export async function desvincular(guild: Guild, pessoa: string, por: string): Promise<Acerto | null> {
	if (!desvincularConta(guild.id, pessoa, por)) return null;
	for (const f of aoSair) f(guild, pessoa, por);
	anotar(guild, 'desvinculada', { pessoa, por, detalhe: por === pessoa ? 'a própria pessoa desvinculou' : 'a equipe desvinculou' });
	return acertarCargos(guild, pessoa, { por });
}

/** Desvincula e apaga tudo o que o Auth guardou da pessoa neste servidor. */
export async function apagarDados(guild: Guild, pessoa: string, por: string): Promise<{ havia: boolean; falhas: string[] }> {
	const a = await desvincular(guild, pessoa, por);
	const havia = apagarDadosDaPessoa(guild.id, pessoa);
	// O registro diz que houve uma exclusão, sem dizer de quem
	if (havia) anotar(guild, 'admin', { por, detalhe: por === pessoa ? 'uma pessoa pediu para apagar os próprios dados' : 'os dados de uma pessoa foram apagados' });
	return { havia, falhas: a?.falhas ?? [] };
}

/** Alguém entrou (ou aceitou as regras): quem já se verificou recebe os cargos de volta; os outros, o de "não verificado". */
export async function aoEntrarNoAuth(member: GuildMember) {
	const { guild } = member;
	if (member.user.bot || member.pending || problemaDoBanco() || !estaLigado(guild.id)) return;
	await receberMembro(member);
}

/** As verificações que passaram da validade. */
export async function vencer(client: Client<true>, agora = Date.now()): Promise<number> {
	const vencidas = vencerContas(agora);
	for (const c of vencidas) {
		const guild = servidorPronto(client, c.guild);
		if (!guild) continue;
		anotar(guild, 'venceu', { pessoa: c.pessoa, detalhe: 'passou da validade escolhida no painel' });
		await acertarCargos(guild, c.pessoa);
	}
	return vencidas.length;
}

/** O que falta para alguém conseguir se verificar, do bot inteiro (vazio = nada). */
export function faltaNoLogin(idDoBot: string): string[] {
	return [
		...(problemaDoBanco() ? [`o banco de dados do Auth: ${problemaDoBanco()}`] : []),
		...(enderecoDeRetorno() ? [] : ['a conexão com o site (Configurações → Encomendas do site → Conexão com o site)']),
		...(problemaFixoDoWorker() ? [`atualizar o Worker: ${problemaFixoDoWorker()}`] : []),
		...(segredoIlegivel() ? ['colar o Client Secret de novo: não consigo mais abrir o que estava guardado'] : credenciais(idDoBot) ? [] : ['o Client Secret do aplicativo']),
		...(lerAplicativo().conferido?.problema ? [`um Client Secret que funcione: ${lerAplicativo().conferido!.problema}`] : []),
	];
}

/** Confere o Client Secret com o Discord e guarda o resultado. */
export async function conferirSegredo(idDoBot: string): Promise<string | null> {
	const c = credenciais(idDoBot);
	const retorno = enderecoDeRetorno();
	if (!c) return 'falta o Client Secret';
	if (!retorno) return 'o site ainda não está conectado';
	const problema = await problemaDoSegredo(c, retorno);
	// O Discord fora do ar não quer dizer que o segredo está errado
	const deVez = !!problema && /recusou/.test(problema);
	if (!problema || deVez) mudarAplicativo((d) => (d.conferido = { em: Date.now(), problema: deVez ? problema : null }));
	return problema;
}
