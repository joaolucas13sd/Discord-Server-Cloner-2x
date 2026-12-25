/**
 * O que existe no bot para vigiar e o que dá para religar. Quem sabe conta aqui (comandos.ts, servicos.ts e index.ts),
 * e o Olho de Deus só lê: um comando ou serviço novo entra no monitoramento sozinho.
 */
interface Inventario {
	/** Os nomes dos comandos de barra que este código tem. */
	comandos(): string[];
	/** O começo do customId de cada família de botões e menus. */
	botoes(): string[];
	servicos(): { nome: string; modulo?: string }[];
	/** Os eventos do Discord que o bot escuta. */
	eventos: Set<string>;
	/** Desliga e liga de novo um serviço. Lança se ele não ligar. */
	religarServico(nome: string): Promise<void>;
	registrarComandos(): Promise<unknown>;
	/** Salva tudo e recomeça o bot. */
	reiniciar(): Promise<unknown>;
}
const naoDaqui = async () => {
	throw new Error('isso só funciona com o bot ligado de verdade');
};
export const inventario: Inventario = { comandos: () => [], botoes: () => [], servicos: () => [], eventos: new Set(), religarServico: naoDaqui, registrarComandos: naoDaqui, reiniciar: naoDaqui };
export const declararInventario = (o: Partial<Inventario>) => void Object.assign(inventario, o);
