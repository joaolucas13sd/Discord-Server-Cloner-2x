/** customIds do Tema da loja ("tema:"). A origem diz de onde a pessoa veio: do primeiro /painel ou das Configurações. */
export type OrigemDoTema = 'inicio' | 'cfg';

export const ID_TEMA = {
	/** Abre o Tema da loja pelas Configurações. */
	abrir: 'tema:abrir',
	/** + ":<cor>:<origem>" */
	cor: 'tema:cor',
	/** + ":<origem>": mostra de novo (o andamento da troca de cor) */
	ver: 'tema:ver',
	/** + ":<origem>": abre o formulário da chave da loja */
	conectar: 'tema:conectar',
	/** Volta para as Configurações (tirando o banner). */
	voltar: 'tema:voltar',
} as const;

export const MODAL_TEMA = {
	/** + ":<origem>" */
	chave: 'tema:m:chave',
} as const;

export const ehOrigemDoTema = (o: string | undefined): o is OrigemDoTema => o === 'inicio' || o === 'cfg';
