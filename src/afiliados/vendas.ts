import type { Guild } from 'discord.js';
import { formatarPreco } from '../loja/ereemby';
import { COR_DO_LOG, escrito, registrarEvento, type Registro } from '../logs/registrar';
import { emCodigo } from '../util/ui';
import { rodar, todos, transacao, um } from './banco';

/** As vendas, os afiliados e as DMs guardados. Só lê e grava: quem consulta o site e manda DM é o motor. */

/** Um aviso do site, já conferido (site.ts). */
export interface AvisoDeVenda {
	tipo: 'aprovada' | 'estornada';
	venda: string;
	afiliado: { id: string; nome: string | null; pessoa: string | null };
	/** Quanto a venda somou ao faturamento do afiliado. */
	valor: number | null;
	comissao: number;
	moeda: string;
	produto: string | null;
	em: number;
}
export interface Venda {
	guild: string;
	id: string;
	afiliado: string;
	valor: number | null;
	comissao: number;
	moeda: string;
	produto: string | null;
	aprovada: number;
	recebida: number;
	estornada: number | null;
}
export interface Perfil {
	guild: string;
	afiliado: string;
	pessoa: string | null;
	nome: string | null;
	moeda: string;
	total: number;
	vendas: number;
	maior: number | null;
	rank: number | null;
	rankMes: number | null;
	totalMes: number;
	/** O ID do cargo da última conferência. */
	nivel: string | null;
	/** Quando o site mandou estes números; null = ainda não perguntei. */
	lido: number | null;
	/** Quando perguntar ao site de novo; null = está em dia. */
	conferir: number | null;
	vezes: number;
}
export interface Aviso {
	n: number;
	guild: string;
	chave: string;
	tipo: 'venda' | 'conquista';
	afiliado: string;
	venda: string | null;
	/** Nas conquistas: { metas: [centavos], nivel: nome | null } */
	dados: string | null;
	criado: number;
	estado: 'esperando' | 'enviado' | 'sem_aviso' | 'falhou';
	comecou: number | null;
	enviado: number | null;
	vezes: number;
	proxima: number;
	erro: string | null;
}

/** Uma venda aprovada há mais tempo que isto só é guardada: um acúmulo antigo não enche a DM de ninguém. */
const DIAS_DO_AVISO = 3;
const SEM_DISCORD = 'o afiliado não conectou o Discord no site';

export const verVenda = (guild: string, id: string) => um<Venda>('SELECT * FROM vendas WHERE guild = ? AND id = ?', guild, id);
export const verPerfil = (guild: string, afiliado: string) => um<Perfil>('SELECT * FROM perfis WHERE guild = ? AND afiliado = ?', guild, afiliado);
/** Os últimos números guardados desta pessoa. */
export const perfilDaPessoa = (guild: string, pessoa: string) => um<Perfil>('SELECT * FROM perfis WHERE guild = ? AND pessoa = ? AND lido IS NOT NULL ORDER BY lido DESC', guild, pessoa);

/** Quem é, como aparece nos registros. */
export const quemE = (p: Pick<Perfil, 'pessoa' | 'nome' | 'afiliado'>) => [p.pessoa && `<@${p.pessoa}>`, p.nome && escrito(p.nome, 80), emCodigo(p.afiliado, 60)].filter(Boolean).join(' · ');
export const dinheiro = (v: number | null, moeda: string) => (v === null ? 'não informado' : formatarPreco(v, moeda));

/** Guarda os avisos do site. Um que já chegou não muda nada; uma venda nova vira uma DM na fila, e os números são pedidos de novo. */
export function guardarAvisos(guild: Guild, avisos: readonly AvisoDeVenda[]): void {
	const agora = Date.now();
	const registros: [string, Registro][] = [];
	transacao(() => {
		for (const a of avisos) {
			const { id, nome, pessoa } = a.afiliado;
			const antes = verVenda(guild.id, a.venda);
			const nova = a.tipo === 'aprovada' && !antes;
			const desfeita = a.tipo === 'estornada' && !antes?.estornada;
			if (!nova && !desfeita) continue;
			// Um estorno que chegou sozinho também fica: se a venda aparecer depois, ela não vira DM
			if (!antes) rodar('INSERT INTO vendas (guild, id, afiliado, valor, comissao, moeda, produto, aprovada, recebida, estornada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', guild.id, a.venda, id, a.valor, a.comissao, a.moeda, a.produto, a.em, agora, nova ? null : a.em);
			else rodar('UPDATE vendas SET estornada = ? WHERE guild = ? AND id = ?', a.em, guild.id, a.venda);
			rodar(
				`INSERT INTO perfis (guild, afiliado, pessoa, nome, conferir) VALUES (?, ?, ?, ?, ?)
				ON CONFLICT (guild, afiliado) DO UPDATE SET pessoa = excluded.pessoa, nome = COALESCE(excluded.nome, nome), conferir = excluded.conferir, vezes = 0`,
				guild.id, id, pessoa, nome, agora,
			);
			if (nova) {
				const antiga = a.em < agora - DIAS_DO_AVISO * 86_400_000;
				rodar("INSERT INTO avisos (guild, chave, tipo, afiliado, venda, criado, estado, erro) VALUES (?, ?, 'venda', ?, ?, ?, ?, ?)", guild.id, `venda:${a.venda}`, id, a.venda, agora, antiga || !pessoa ? 'sem_aviso' : 'esperando', pessoa ? (antiga ? 'a venda já era antiga quando chegou' : null) : SEM_DISCORD);
			} else rodar("UPDATE avisos SET estado = 'sem_aviso', erro = 'a venda foi estornada' WHERE guild = ? AND chave = ? AND estado IN ('esperando', 'falhou')", guild.id, `venda:${a.venda}`);
			registros.push([
				nova ? 'afiliados.venda' : 'afiliados.estorno',
				{
					cor: nova ? COR_DO_LOG.bom : COR_DO_LOG.atencao,
					linhas: [
						['Afiliado', quemE({ afiliado: id, nome, pessoa })],
						['Comissão gerada', formatarPreco(a.comissao, a.moeda)],
						['Valor da venda', a.valor === null ? null : formatarPreco(a.valor, a.moeda)],
						['Produto', a.produto && escrito(a.produto, 150)],
						['Venda', emCodigo(a.venda, 60)],
						[nova ? 'Aprovada em' : 'Estornada em', `<t:${Math.floor(a.em / 1000)}:f>`],
						['Discord', pessoa ? null : `${SEM_DISCORD}: ele não recebe a DM`],
					],
				},
			]);
		}
	});
	for (const [evento, r] of registros) void registrarEvento(guild, evento, r);
}

// ---------- As DMs ----------

export const avisosNaHora = (guild: string, max: number) => todos<Aviso>("SELECT * FROM avisos WHERE guild = ? AND estado = 'esperando' AND proxima <= ? ORDER BY n LIMIT ?", guild, Date.now(), max);
export const verAviso = (n: number) => um<Aviso>('SELECT * FROM avisos WHERE n = ?', n);
/** Volta para a fila o que falhou (menos o que não tem para quem mandar). */
export const repetirFalhas = (guild: string) => rodar("UPDATE avisos SET estado = 'esperando', vezes = 0, proxima = 0, erro = NULL WHERE guild = ? AND estado = 'falhou'", guild);

/** Pede ao site os números de todos de novo (a lista de cargos mudou). */
export const conferirTodos = (guild: string) => rodar('UPDATE perfis SET conferir = ?, vezes = 0 WHERE guild = ? AND conferir IS NULL', Date.now(), guild);

// ---------- Os números do painel ----------

export interface Contagem {
	vendas: number;
	afiliados: number;
	comissoes: number;
	esperando: number;
	falhas: number;
}
export const contar = (guild: string): Contagem =>
	um<Contagem>(
		`SELECT
			(SELECT COUNT(*) FROM vendas WHERE guild = ?1 AND estornada IS NULL) AS vendas,
			(SELECT COUNT(*) FROM perfis WHERE guild = ?1) AS afiliados,
			(SELECT COALESCE(SUM(comissao), 0) FROM vendas WHERE guild = ?1 AND estornada IS NULL AND moeda = 'BRL') AS comissoes,
			(SELECT COUNT(*) FROM avisos WHERE guild = ?1 AND estado = 'esperando') AS esperando,
			(SELECT COUNT(*) FROM avisos WHERE guild = ?1 AND estado = 'falhou') AS falhas`,
		guild,
	)!;
export type VendaNaLista = Venda & Pick<Perfil, 'pessoa' | 'nome'> & Pick<Aviso, 'estado' | 'erro'>;
export const listarVendas = (guild: string, pagina: number, porPagina: number) =>
	todos<VendaNaLista>(
		`SELECT v.*, p.pessoa, p.nome, COALESCE(a.estado, 'sem_aviso') AS estado, a.erro
		FROM vendas v LEFT JOIN perfis p ON p.guild = v.guild AND p.afiliado = v.afiliado LEFT JOIN avisos a ON a.guild = v.guild AND a.chave = 'venda:' || v.id
		WHERE v.guild = ? ORDER BY v.aprovada DESC, v.id LIMIT ? OFFSET ?`,
		guild, porPagina, pagina * porPagina,
	);
export const totalDeVendas = (guild: string) => um<{ n: number }>('SELECT COUNT(*) AS n FROM vendas WHERE guild = ?', guild)!.n;
