import { ID_PAINEL } from '../painel/ids';
import { declararModulo } from '../registro/registro';

// O canal e o cargo marcado se escolhem em cada anúncio: não há nada fixo para configurar
declararModulo({
	id: 'anuncios',
	nome: 'Anúncios',
	emoji: 'anuncio',
	ordem: 88,
	funcao: 'anuncios',
	abrir: `${ID_PAINEL.ir}:anuncios`,
	logs: [
		{ id: 'enviado', nome: 'Anúncio enviado', descricao: 'Quem enviou, o canal, quem foi marcado e o link.', emoji: 'anuncio' },
		{ id: 'modelo', nome: 'Modelo salvo ou apagado', descricao: 'Quem mexeu nos modelos de anúncio e em qual.', emoji: 'modelo' },
	],
});
