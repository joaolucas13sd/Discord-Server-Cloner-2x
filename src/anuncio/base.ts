import type { Anuncio, Formato, Rascunho } from '../tipos';

export const MAX_BOTOES = 5;

/** Todos os customIds do /anúncio começam com "anu:". */
export const ID = {
	voltar: 'anu:voltar',
	novo: 'anu:novo',
	continuar: 'anu:continuar',
	descartar: 'anu:descartar',
	usarModelo: 'anu:usar-modelo',
	apagarModelo: 'anu:apagar-modelo',
	reaproveitar: 'anu:reaproveitar',
	formato: 'anu:formato',
	texto: 'anu:texto',
	imagem: 'anu:imagem',
	aparencia: 'anu:aparencia',
	botaoNovo: 'anu:botao-novo',
	/** + ":<posição do botão>" */
	botaoEditar: 'anu:botao-editar',
	envio: 'anu:envio',
	previa: 'anu:previa',
	salvarModelo: 'anu:salvar-modelo',
	enviar: 'anu:enviar',
} as const;

export const MODAL = {
	texto: 'anu:m:texto',
	imagem: 'anu:m:imagem',
	aparencia: 'anu:m:aparencia',
	/** Novo botão; para editar: + ":<posição do botão>" */
	botao: 'anu:m:botao',
	envio: 'anu:m:envio',
	salvarModelo: 'anu:m:salvar-modelo',
	apagarModelo: 'anu:m:apagar-modelo',
} as const;

export const FORMATOS: Record<Formato, { nome: string; emoji: string; descricao: string }> = {
	embed: { nome: 'Embed', emoji: '🔲', descricao: 'Caixa clássica com borda colorida' },
	container: { nome: 'Container', emoji: '📦', descricao: 'Visual novo do Discord, com os botões dentro da caixa' },
	texto: { nome: 'Texto simples', emoji: '💬', descricao: 'Mensagem normal, sem caixa em volta' },
};

export const CORES = [
	{ id: 'azul', nome: 'Azul', emoji: '🔵', valor: 0x5865f2 },
	{ id: 'verde', nome: 'Verde', emoji: '🟢', valor: 0x57f287 },
	{ id: 'amarelo', nome: 'Amarelo', emoji: '🟡', valor: 0xfee75c },
	{ id: 'laranja', nome: 'Laranja', emoji: '🟠', valor: 0xe67e22 },
	{ id: 'vermelho', nome: 'Vermelho', emoji: '🔴', valor: 0xed4245 },
	{ id: 'rosa', nome: 'Rosa', emoji: '🌸', valor: 0xeb459e },
	{ id: 'roxo', nome: 'Roxo', emoji: '🟣', valor: 0x9b59b6 },
	{ id: 'branco', nome: 'Branco', emoji: '⚪', valor: 0xffffff },
	{ id: 'preto', nome: 'Preto', emoji: '⚫', valor: 0x23272a },
] as const;

export function rascunhoVazio(): Rascunho {
	return {
		formato: 'embed',
		titulo: '',
		descricao: '',
		imagem: null,
		cor: null,
		rodape: '',
		mostrarData: false,
		botoes: [],
		canalId: null,
		mencao: 'ninguem',
		cargoId: null,
		publicar: false,
		atualizadoEm: Date.now(),
	};
}

export const temTexto = (a: Anuncio) => Boolean(a.titulo || a.descricao);

export const temConteudo = (a: Anuncio) =>
	Boolean(a.titulo || a.descricao || a.imagem || a.botoes.length || a.rodape);

/** Só o conteúdo, sem as opções de envio (é o que vai para um modelo). */
export function extrairAnuncio(r: Anuncio): Anuncio {
	return structuredClone({
		formato: r.formato,
		titulo: r.titulo,
		descricao: r.descricao,
		imagem: r.imagem,
		cor: r.cor,
		rodape: r.rodape,
		mostrarData: r.mostrarData,
		botoes: r.botoes,
	});
}
