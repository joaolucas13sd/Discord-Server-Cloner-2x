/** Um pedido por vez de cada pessoa: quem pediu há pouco espera. Só na memória. */
export function criarEspera(ms: number) {
	const pedidos = new Map<string, number>();
	return {
		/** true = pediu há pouco. false = pode, e a espera começa a contar de novo. */
		falta(pessoa: string): boolean {
			const agora = Date.now();
			for (const [quem, em] of pedidos) if (agora - em > ms) pedidos.delete(quem);
			if (pedidos.has(pessoa)) return true;
			pedidos.set(pessoa, agora);
			return false;
		},
		/** Para os testes. */
		esquecer: () => pedidos.clear(),
	};
}
