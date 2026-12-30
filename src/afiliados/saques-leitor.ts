import type { Guild } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { emAberto, guardarSaques, verSaque, type AvisoDeSaque } from './saques';
import { mostrarSaque, problemaDoCanalDosSaques } from './saques-canal';
import { ROTA, lerAvisoDeSaque } from './saques-site';

/** A fila dos saques no site. Um aviso só é confirmado depois que a mensagem dele está no canal: até lá, o site guarda. */

/** O problema do canal que já contei nos registros, por servidor. */
const contado = new Map<string, string>();
function contarProblema(guild: Guild, motivo: string | null) {
	if (!motivo) return void contado.delete(guild.id);
	if (contado.get(guild.id) === motivo) return;
	contado.set(guild.id, motivo);
	void registrarEvento(guild, 'afiliados.saque_falha', { titulo: 'Há saques esperando, e não posso postar', cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo], ['Onde mudar', 'Configurações → Afiliados → Saques']] });
}

function publicado(guild: Guild, id: string): boolean {
	const s = verSaque(guild.id, id);
	return !!s && s.mostrada >= s.versao && (!!s.mensagem || !emAberto(s.situacao));
}

/** Guarda, publica e devolve os que não deu para publicar ainda. */
async function publicar(guild: Guild, avisos: AvisoDeSaque[]): Promise<readonly AvisoDeSaque[]> {
	guardarSaques(guild, avisos);
	for (const { id } of avisos) {
		const s = verSaque(guild.id, id);
		if (s && !publicado(guild, id) && s.cartaoProxima <= Date.now()) await mostrarSaque(guild, id);
	}
	const esperam = avisos.filter(({ id }) => !publicado(guild, id));
	contarProblema(guild, esperam.length ? problemaDoCanalDosSaques(guild) : null);
	return esperam;
}

const leitor = criarLeitorDeAvisos<AvisoDeSaque>({
	rota: ROTA,
	caminhos: { pegar: 'pegar', confirmar: 'confirmar', saude: null },
	evento: 'afiliados.integracao',
	linhas: [['Fila', 'saques dos afiliados']],
	nome: '💸 Saques dos afiliados',
	ritmo: { avisos: 30_000 },
	respostaAssinada: true,
	ler: lerAvisoDeSaque,
	guardar: publicar,
});
export const { buscar: lerSaques, estado: estadoDosSaques, buscarJa: buscarSaquesJa } = leitor;
export const situacaoDosSaques = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os saques. Confiro de novo a cada 10 minutos');
