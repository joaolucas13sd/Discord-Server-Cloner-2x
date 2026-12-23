import type { Interacao } from '../util/ui';
import { modalDasEntregas, tratarEntregas } from './painel-entregas';
import { modalDoFeedback, tratarFeedback } from './painel-feedback';

/** Os cliques das duas telas (a permissão já foi conferida pelo prefixo). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	const entregas = i.customId.startsWith('pve:');
	if (!entregas && !i.customId.startsWith('pvf:')) return false;
	if (i.isModalSubmit()) await (entregas ? modalDasEntregas(i) : modalDoFeedback(i));
	else await (entregas ? tratarEntregas(i) : tratarFeedback(i));
	return true;
}
