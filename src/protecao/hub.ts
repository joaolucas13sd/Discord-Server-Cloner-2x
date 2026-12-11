import type { Guild } from 'discord.js';
import { painelBackup, resumoDoBackupNoPainel } from '../backup/painel';
import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import { botao, container, linha, lista, mostrar, opcao, painel, separador, texto, type Interacao, type Painel } from '../util/ui';
import { painelAntiRaid, resumoAntiRaid } from './antiraid';
import { ID_PROTECAO } from './ids';
import { painelModeracao, resumoModeracao } from './moderacao';

/** Menu de proteção: Moderação, Sistema Anti-Raid e Backup. Só o dono e quem tem Administrador entram aqui. */

export function painelProtecao(guild: Guild, aviso?: string): Painel {
	const topo = [`## ${icone('escudo')} Proteção`, '-# Proteja seu servidor contra spam, golpes e ataques.'];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('moderacao')} **Moderação** · ${resumoModeracao(guild.id)}`,
		'-# Self-bot imagem + link, anti-invite do Discord e canal armadilha.',
		`${icone('raid')} **Sistema Anti-Raid** · ${resumoAntiRaid(guild.id)}`,
		'-# Segura staff comprometido que apaga cargos e canais, bane em massa ou adiciona bots.',
		`${icone('backup')} **Backup** · ${resumoDoBackupNoPainel(guild.id)}`,
		'-# Guarda cargos, canais, permissões, configurações e feedbacks; recria tudo se o servidor cair.',
	];
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n')), texto(`-# ${icone('cadeado')} Só o dono do servidor e quem tem a permissão **Administrador** mexem aqui.`)]),
		linha(
			lista(
				ID_PROTECAO.escolher,
				opcao('moderacao', 'Moderação', { emoji: icone('moderacao'), descricao: 'Self-bot, anti-invite e canal armadilha' }),
				opcao('antiraid', 'Sistema Anti-Raid', { emoji: icone('raid'), descricao: 'Limites contra ações em massa e proteção de URL' }),
				opcao('backup', 'Backup', { emoji: icone('backup'), descricao: 'Salva o servidor e recria tudo se ele cair' }),
			).setPlaceholder('Selecione uma proteção'),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('prot:')) return false;
	if (i.customId === ID_PROTECAO.inicio) await mostrar(i, painelProtecao(i.guild));
	else if (i.customId === ID_PROTECAO.escolher && i.isStringSelectMenu()) {
		const qual = i.values[0];
		await mostrar(i, qual === 'antiraid' ? painelAntiRaid(i.guild) : qual === 'backup' ? painelBackup(i.guild) : painelModeracao(i.guild));
	}
	return true;
}
