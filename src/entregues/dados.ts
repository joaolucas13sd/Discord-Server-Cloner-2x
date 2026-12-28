import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';
import { PRODUTOS, type Categoria } from './produtos';

/** Os ajustes da Central de entregas. As entregas ficam no banco (banco.ts). */

export const MODULO_ENTREGUES = 'central_de_entregas';

export interface ConfigEntregues {
	/** Publica as entregas e manda as DMs? Desligada, elas continuam sendo registradas. */
	ativo: boolean;
	/** Quando foi ligada, da última vez: o que foi entregue antes não é publicado sozinho. */
	desde: number | null;
	/** O canal (ou fórum) onde ficam os tópicos. */
	canalId: string | null;
	/** O tópico (ou canal) de cada produto. */
	destinos: Partial<Record<Categoria, string>>;
	/** Os links do botão de comprar que a equipe trocou. */
	links: Partial<Record<Categoria, string>>;
	/** Os cargos dos entregadores: entregam qualquer produto. */
	entregadores: string[];
	/** As DMs que a equipe ligou ou desligou. */
	dm: Partial<Record<Categoria, boolean>>;
	/** Os entregadores veem a chave Pix da Raspadinha? Corrigir, nunca. */
	verPix: boolean;
}
const padrao = (): ConfigEntregues => ({ ativo: false, desde: null, canalId: null, destinos: {}, links: {}, entregadores: [], dm: {}, verPix: false });
export const lerConfig = (guildId: string) => lerModulo(guildId, MODULO_ENTREGUES, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigEntregues) => void) => mudarModulo(guildId, MODULO_ENTREGUES, padrao, mudar);
export const servidoresDaCentral = () => servidoresComModulo(MODULO_ENTREGUES);

export const linkDe = (guildId: string, c: Categoria) => lerConfig(guildId).links[c] ?? PRODUTOS[c].comprar.link;
export const dmLigada = (guildId: string, c: Categoria) => lerConfig(guildId).dm[c] ?? PRODUTOS[c].dm;
