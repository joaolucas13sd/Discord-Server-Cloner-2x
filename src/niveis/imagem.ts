import type { Guild, User } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { criarPerfis } from '../util/imagens-de-perfil';
import { desenharPerfil } from './arte';
import { posicoesDe, quemE, type Cliente } from './clientes';
import { alturaDo, lerConfig, nivelDe } from './dados';
import { mesDe } from './site';

const perfis = criarPerfis({ pasta: 'niveis-imagens', titulo: '💎 Níveis de clientes', versao: 1, desenhar: desenharPerfil });

export type NumerosDaImagem = Pick<Cliente, 'guild' | 'pessoa' | 'nome' | 'moeda' | 'total' | 'compras' | 'maior' | 'rank' | 'rankMes' | 'totalMes' | 'mes' | 'origem'>;

/** O total do mês guardado num mês que já passou não vale para este. */
export const doMes = (c: NumerosDaImagem): NumerosDaImagem => (c.mes === mesDe(Date.now()) ? c : { ...c, totalMes: 0, rankMes: null });

/** A imagem do perfil, com os números de agora. null = não deu para desenhar (já está nos registros). */
export function imagemDoPerfil(guild: Guild, cliente: NumerosDaImagem, usuario: User): Promise<Buffer | null> {
	const c = doMes(cliente);
	const { niveis } = lerConfig(guild.id);
	return perfis(
		`${guild.id}:${c.pessoa}`,
		{
			// O nome do Discord, e não o do cadastro: a imagem pode ser mostrada num canal
			nome: usuario.displayName,
			altura: alturaDo(niveis, nivelDe(niveis, c.total)?.id ?? null),
			moeda: c.moeda,
			total: c.total,
			compras: c.compras,
			maior: c.maior,
			...posicoesDe(c),
			totalMes: c.totalMes,
			niveis: niveis.map(({ nome, minimo }) => ({ nome, minimo })),
		},
		usuario,
		(motivo) => void registrarEvento(guild, 'niveis.imagem', { cor: COR_DO_LOG.ruim, linhas: [['Cliente', quemE(c)], ['Motivo', motivo]] }),
	);
}
