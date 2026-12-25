import type { Guild, GuildMember } from 'discord.js';
import type { Guardado } from '../historico/arquivo';
import { nomeDoRegistro, semMarcacao } from '../historico/exportar';
import { anonimizar } from '../ia/anonimizar';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { formatarDuracao } from '../util/validacao';
import type { FerramentaDeclarada } from './registro';
import { NOME_DO_NIVEL, type Lugar, type Nivel, type Valores } from './tipos';

/**
 * Toda vez que o Kiro usa uma ferramenta (ou é impedido), fica um registro: no canal escolhido e no histórico, que não se
 * apaga. O que a pessoa escreveu passa pela limpeza de dados antes: nada de e-mail, telefone, chave, senha nem código.
 */

export type Desfecho = 'feito' | 'negado' | 'falha' | 'cancelado';

export interface Uso {
	guild: Guild;
	pessoaId: string;
	/** null: a pessoa não está mais no servidor. */
	member: GuildMember | null;
	nivel: Nivel | null;
	/** null: a IA pediu uma ferramenta que não existe. */
	ferramenta: FerramentaDeclarada | null;
	pedida: string;
	valores: Valores;
	lugar: Lugar;
	desfecho: Desfecho;
	/** O nível e os cargos passaram na conferência. false numa falha: nem deu para conferir. */
	autorizada: boolean;
	resultado: string;
	/** Como confirmou; null = consulta, não precisa. */
	confirmacao: string | null;
	durou?: number;
}

const ONDE: Record<Lugar['tipo'], string> = { comando: 'só para quem pediu', canal: 'no canal', ticket: 'no ticket' };
const EVENTO: Record<FerramentaDeclarada['categoria'], string> = { consulta: 'kiro.consulta', alteracao: 'kiro.alteracao', critica: 'kiro.critica' };

/**
 * Os parâmetros sem dados de cliente nem segredos. O ID de alguém daqui vira a menção, para dar para achar a pessoa: num
 * pedido negado, é assim que se vê de quem tentaram ver os dados.
 */
function parametros(guild: Guild, f: FerramentaDeclarada | null, valores: Valores): string {
	const partes = Object.entries(valores).map(([nome, v]) => {
		const p = f?.parametros?.find((x) => x.nome === nome);
		const id = /^(?:<@!?)?(\d{17,20})>?$/.exec(v)?.[1];
		return `${escrito(nome, 40)}: ${id && (p?.tipo === 'pessoa' || guild.members.cache.has(id)) ? `<@${id}>` : p?.tipo === 'numero' ? escrito(v, 20) : escrito(anonimizar(v), 120)}`;
	});
	return partes.length ? partes.join(' · ') : 'nenhum';
}

export function auditar(u: Uso) {
	const evento = u.desfecho === 'negado' ? 'kiro.negado' : u.desfecho === 'falha' ? 'kiro.falha' : u.desfecho === 'cancelado' ? 'kiro.cancelado' : EVENTO[u.ferramenta!.categoria];
	const cargo = u.member?.roles.highest;
	void registrarEvento(u.guild, evento, {
		por: u.pessoaId,
		cor: u.desfecho === 'negado' ? COR_DO_LOG.atencao : u.desfecho === 'falha' ? COR_DO_LOG.ruim : u.desfecho === 'cancelado' || u.ferramenta?.categoria === 'consulta' ? COR_DO_LOG.neutro : COR_DO_LOG.bom,
		linhas: [
			['Discord ID', `\`${u.pessoaId}\``],
			['Nível identificado', u.nivel ? `${u.nivel} · ${NOME_DO_NIVEL[u.nivel]}${cargo && cargo.id !== u.guild.id ? ` (${escrito(cargo.name, 60)})` : ''}` : 'não está no servidor'],
			['Ferramenta', u.ferramenta ? `${u.ferramenta.nome} (\`${u.ferramenta.id}\`)` : escrito(anonimizar(u.pedida), 60) || '(sem nome)'],
			['Parâmetros', parametros(u.guild, u.ferramenta, u.valores)],
			['Onde', `${ONDE[u.lugar.tipo]} · <#${u.lugar.canalId}>`],
			['Autorização', u.desfecho === 'negado' ? 'negada' : u.autorizada ? 'autorizada' : 'não deu para conferir'],
			['Confirmação', u.confirmacao ?? 'não precisa (consulta)'],
			['Resultado', escrito(anonimizar(u.resultado), 600)],
			['Levou', u.durou !== undefined && u.durou >= 1000 ? formatarDuracao(Math.round(u.durou / 1000)) : null],
		],
	});
}

/** "Consulta", "Pedido negado"… */
export const tipoDaAtividade = (g: Pick<Guardado, 'evento'>) => nomeDoRegistro(g.evento).replace(/^.* › /, '');
/** Um registro guardado em duas linhas: o que foi e quando, e quem pediu o quê. */
export const linhaDaAtividade = (g: Guardado) => {
	const partes = semMarcacao(g.texto).split('\n').filter((l) => /(?:Responsável|Ferramenta|Resultado):/.test(l));
	return `**${tipoDaAtividade(g)}** · <t:${segundos(g.em)}:R>\n-# ${trecho(partes.join(' · '), 260)}`;
};
