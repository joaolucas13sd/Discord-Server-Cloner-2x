import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { User } from 'discord.js';
import { naPastaDeDados } from '../armazenamento';
import { baixarAvatar } from './avatar';
import { naFilaDeImagens } from './fila-de-imagens';
import type { Pixels } from './tela';
import { explicarErro } from './validacao';

/**
 * As imagens de perfil prontas ficam numa pasta de data/. O nome do arquivo é a conta de tudo o que aparece nela: mudou um
 * número, o cargo ou o avatar, a conta é outra, a antiga é apagada e sai uma nova. Sem mudança, não desenho de novo.
 */

const MAX_GUARDADAS = 20;
const LADO_DO_AVATAR = 224;
const conta = (...partes: unknown[]) => createHash('sha256').update(JSON.stringify(partes)).digest('hex');

export function criarPerfis<D extends { avatar: Pixels | null }>({ pasta: nomeDaPasta, titulo, versao, desenhar }: { pasta: string; titulo: string; /** Aumente quando o desenho mudar: as guardadas deixam de valer. */ versao: number; desenhar: (d: D) => Promise<Buffer> }) {
	const pasta = (...p: string[]) => naPastaDeDados(nomeDaPasta, ...p);

	function guardadas(): string[] {
		try {
			return fs.readdirSync(pasta()).filter((f) => f.endsWith('.png'));
		} catch {
			return [];
		}
	}
	/** Sem espaço ou sem permissão, a imagem só não fica guardada. */
	function guardar(nome: string, bytes: Buffer): void {
		try {
			fs.mkdirSync(pasta(), { recursive: true });
			const dono = nome.split('-')[0];
			const outras = guardadas().filter((f) => f !== nome);
			const maisVelhas = outras.filter((f) => !f.startsWith(`${dono}-`)).map((f) => ({ f, em: fs.statSync(pasta(f)).mtimeMs })).sort((a, b) => b.em - a.em).slice(MAX_GUARDADAS - 1);
			for (const f of [...outras.filter((x) => x.startsWith(`${dono}-`)), ...maisVelhas.map((x) => x.f)]) fs.rmSync(pasta(f), { force: true });
			fs.writeFileSync(pasta(nome), bytes);
		} catch (e) {
			console.warn(`${titulo}: não guardei a imagem: ${explicarErro(e)}`);
		}
	}

	/** A imagem com os números de agora. `aoFalhar` conta o motivo, e aí vem null. */
	return async (dono: string, dados: Omit<D, 'avatar'>, usuario: User, aoFalhar: (motivo: string) => void): Promise<Buffer | null> => {
		const url = usuario.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 });
		const nome = `${conta(dono).slice(0, 24)}-${conta(versao, dados, url).slice(0, 24)}.png`;
		if (guardadas().includes(nome)) {
			try {
				return fs.readFileSync(pasta(nome));
			} catch {
				/* sumiu agora: desenho de novo */
			}
		}
		let motivo = 'há imagens demais na fila';
		const bytes = await naFilaDeImagens(
			`${nomeDaPasta}:${nome}`,
			async () => {
				const avatar = await baixarAvatar(url, LADO_DO_AVATAR);
				const pronta = await desenhar({ ...dados, avatar } as D);
				// Sem o avatar, ela sai assim agora e tenta de novo na próxima vez
				if (avatar) guardar(nome, pronta);
				return pronta;
			},
			(e) => void (motivo = explicarErro(e)),
		);
		if (!bytes) {
			console.warn(`${titulo}: não desenhei a imagem: ${motivo}`);
			aoFalhar(motivo);
		}
		return bytes;
	};
}
