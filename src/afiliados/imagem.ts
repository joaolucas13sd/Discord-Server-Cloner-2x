import type { Guild, User } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { criarPerfis } from '../util/imagens-de-perfil';
import { desenharPerfil } from './arte';
import { alturaDo, lerConfig, metasDe, nivelPorId } from './dados';
import { quemE, type Perfil } from './vendas';

const perfis = criarPerfis({ pasta: 'afiliados-imagens', titulo: '🤝 Afiliados', versao: 3, desenhar: desenharPerfil });

export type NumerosDaImagem = Pick<Perfil, 'afiliado' | 'nome' | 'moeda' | 'total' | 'vendas' | 'maior' | 'rank' | 'rankMes' | 'totalMes' | 'nivel'>;

/** A imagem do perfil, com os números de agora. null = não deu para desenhar (já está nos registros). */
export const imagemDoPerfil = (guild: Guild, p: NumerosDaImagem, usuario: User): Promise<Buffer | null> =>
	perfis(
		`${guild.id}:${p.afiliado}`,
		{
			nome: p.nome ?? usuario.displayName,
			cargo: nivelPorId(guild.id, p.nivel)?.nome ?? null,
			altura: alturaDo(lerConfig(guild.id).niveis, p.nivel),
			moeda: p.moeda,
			total: p.total,
			vendas: p.vendas,
			maior: p.maior,
			rank: p.rank,
			rankMes: p.rankMes,
			totalMes: p.totalMes,
			metas: metasDe(guild.id),
		},
		usuario,
		(motivo) => void registrarEvento(guild, 'afiliados.imagem', { cor: COR_DO_LOG.ruim, linhas: [['Afiliado', quemE({ afiliado: p.afiliado, nome: p.nome, pessoa: usuario.id })], ['Motivo', motivo]] }),
	);
