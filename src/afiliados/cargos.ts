import type { Guild } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { deixarUmCargo } from '../membros/cargo';
import { lerConfig, mudarConfig, type Nivel } from './dados';

/** O cargo do Discord de cada nível: quem sobe ganha o novo e perde o anterior. Só mexo nos cargos escolhidos no painel. */

/** A equipe fica sabendo uma vez por motivo. */
function anotarErro(guild: Guild, motivo: string | null): void {
	if ((lerConfig(guild.id).erroDoCargo?.motivo ?? null) === motivo) return;
	mudarConfig(guild.id, (c) => void (c.erroDoCargo = motivo ? { em: Date.now(), motivo } : null));
	if (motivo) void registrarEvento(guild, 'afiliados.cargo', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
}

/** Deixa a pessoa só com o cargo do nível dela. Quem não está no servidor fica para a próxima vez. */
export async function acertarCargo(guild: Guild, pessoa: string, nivel: Nivel | null): Promise<void> {
	const escada = lerConfig(guild.id).niveis.flatMap((n) => (n.cargoId ? [n.cargoId] : []));
	if (!escada.length) return;
	const r = await deixarUmCargo(guild, pessoa, { escada, quer: nivel?.cargoId ?? null, aQuem: 'a afiliados', aoDar: `Afiliado: ${nivel?.nome}`, aoTirar: 'Afiliado: mudou de cargo' });
	if (!r.ok) return r.fora ? undefined : anotarErro(guild, r.motivo);
	if (r.dado || r.tirados.length) anotarErro(guild, null);
}
