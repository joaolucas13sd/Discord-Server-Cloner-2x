import { mudarModulo, verModulo } from '../armazenamento';
import { verIa } from '../ia/dados';
import { iaConfigurada } from '../ia/provedor';

/** O que a equipe escolheu para o Kiro neste servidor. O nome, o jeito de falar e o que ele sabe da loja ficam na IA de atendimento. */

export const MODULO_KIRO = 'kiro';

export interface ConfigKiro {
	/** Desligado, a IA de atendimento continua como era: sem ferramentas e só nos tickets e nas dúvidas. */
	ativo: boolean;
	/** Responder quem marca o bot nos outros canais. */
	marcado: boolean;
	/** Ferramentas desligadas pela equipe. */
	desligadas: string[];
	/** Cargos que valem como o do proprietário. Só o dono do servidor escolhe. */
	cargosDoDono: string[];
	/** Os cupons que ele divulga para quem perguntar. A loja não diz quais são públicos: quem escolhe é a equipe. */
	cupons: string[];
	/** Já preparei o canal de registros uma vez: se o apagarem, não crio outro sozinho. */
	canalCriado: boolean;
}

const padrao = (): ConfigKiro => ({ ativo: true, marcado: true, desligadas: [], cargosDoDono: [], cupons: [], canalCriado: false });

/** Não mude o objeto: use mudarKiro. */
export const verKiro = (guildId: string): Readonly<ConfigKiro> => ({ ...padrao(), ...verModulo<ConfigKiro>(guildId, MODULO_KIRO) });
export const mudarKiro = (guildId: string, mudar: (c: ConfigKiro) => void, opcoes: { logo?: boolean } = {}) => mudarModulo(guildId, MODULO_KIRO, padrao, mudar, opcoes);

/** O Kiro atende neste servidor agora? (ligado, com a IA de atendimento ligada e com chave) */
export const kiroLigado = (guildId: string): boolean => verKiro(guildId).ativo && verIa(guildId).ligada && iaConfigurada();

/** Quem marca o bot fala com o Kiro? */
export const atendeQuemMarca = (guildId: string): boolean => verKiro(guildId).marcado && kiroLigado(guildId);

/** O nome que a equipe deu à IA; enquanto ela não deu nenhum, Kiro. */
export function nomeDoKiro(guildId: string): string {
	const { nome } = verIa(guildId);
	return nome.trim() && nome !== 'Assistente' ? nome.trim() : 'Kiro';
}
