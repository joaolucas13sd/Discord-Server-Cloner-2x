import type { NomeIcone } from '../emojis';
import type { Anuncio, Formato, Rascunho } from '../tipos';

export const MAX_BOTOES = 5;

/** Todos os customIds do /anúncio começam com "anu:". */
export const ID = {
	voltar: 'anu:voltar',
	novo: 'anu:novo',
	/** Os "...-sim" fazem depois do "tem certeza?" (quando existe um rascunho para perder). */
	novoSim: 'anu:novo-sim',
	continuar: 'anu:continuar',
	descartar: 'anu:descartar',
	descartarSim: 'anu:descartar-sim',
	usarModelo: 'anu:usar-modelo',
	/** + ":<nome do modelo>" */
	usarModeloSim: 'anu:usar-modelo-sim',
	apagarModelo: 'anu:apagar-modelo',
	reaproveitar: 'anu:reaproveitar',
	reaproveitarSim: 'anu:reaproveitar-sim',
	formato: 'anu:formato',
	texto: 'anu:texto',
	imagem: 'anu:imagem',
	video: 'anu:video',
	aparencia: 'anu:aparencia',
	botaoNovo: 'anu:botao-novo',
	/** + ":<posição do botão>" */
	botaoEditar: 'anu:botao-editar',
	envio: 'anu:envio',
	previa: 'anu:previa',
	salvarModelo: 'anu:salvar-modelo',
	enviar: 'anu:enviar',
	/** Depois de confirmar o @everyone ou o @here. */
	enviarSim: 'anu:enviar-sim',
	agendar: 'anu:agendar',
	cancelarEdicao: 'anu:cancelar-edicao',
	icones: 'anu:icones',
	/** Liga ou desliga a linha antes dos botões (no formato Só vídeo e botões). */
	linha: 'anu:linha',
} as const;

export const MODAL = {
	texto: 'anu:m:texto',
	imagem: 'anu:m:imagem',
	video: 'anu:m:video',
	aparencia: 'anu:m:aparencia',
	/** Novo botão; para editar: + ":<posição do botão>" */
	botao: 'anu:m:botao',
	envio: 'anu:m:envio',
	salvarModelo: 'anu:m:salvar-modelo',
	apagarModelo: 'anu:m:apagar-modelo',
	agendar: 'anu:m:agendar',
} as const;

/** A ordem aqui é a ordem do menu de formatos. */
export const FORMATOS: Record<Formato, { nome: string; icone: NomeIcone; descricao: string }> = {
	container: { nome: 'Container', icone: 'container', descricao: 'Estilo novo: caixa com linha divisória e botões dentro' },
	embed: { nome: 'Embed clássico', icone: 'embed', descricao: 'Caixa antiga com borda colorida, sem linha divisória' },
	texto: { nome: 'Texto simples', icone: 'texto', descricao: 'Sem caixa em volta; aceita linha divisória' },
	video: { nome: 'Só vídeo e botões', icone: 'video', descricao: 'Sem texto e sem caixa: só o vídeo com os botões embaixo' },
};

export const CORES = [
	{ id: 'azul', nome: 'Azul', icone: 'cor_azul', valor: 0x5865f2 },
	{ id: 'verde', nome: 'Verde', icone: 'cor_verde', valor: 0x57f287 },
	{ id: 'amarelo', nome: 'Amarelo', icone: 'cor_amarelo', valor: 0xfee75c },
	{ id: 'laranja', nome: 'Laranja', icone: 'cor_laranja', valor: 0xe67e22 },
	{ id: 'vermelho', nome: 'Vermelho', icone: 'cor_vermelho', valor: 0xed4245 },
	{ id: 'rosa', nome: 'Rosa', icone: 'cor_rosa', valor: 0xeb459e },
	{ id: 'roxo', nome: 'Roxo', icone: 'cor_roxo', valor: 0x9b59b6 },
	{ id: 'branco', nome: 'Branco', icone: 'cor_branco', valor: 0xffffff },
	{ id: 'preto', nome: 'Preto', icone: 'cor_preto', valor: 0x23272a },
] as const satisfies readonly { id: string; nome: string; icone: NomeIcone; valor: number }[];

export function rascunhoVazio(): Rascunho {
	return {
		formato: 'container',
		titulo: '',
		descricao: '',
		imagem: null,
		video: null,
		cor: null,
		rodape: '',
		mostrarData: false,
		botoes: [],
		divisoria: true,
		canalId: null,
		mencao: 'ninguem',
		cargoId: null,
		publicar: false,
		atualizadoEm: Date.now(),
	};
}

export const temTexto = (a: Anuncio) => Boolean(a.titulo || a.descricao);

/** Formato "Só vídeo e botões": a mensagem leva só o vídeo e os botões (o texto e a imagem ficam guardados). */
export const soVideo = (a: Anuncio) => a.formato === 'video';

/** O mínimo para dar para ver o anúncio: um título ou uma descrição, ou o vídeo no formato Só vídeo e botões. */
export const temOEssencial = (a: Anuncio) => (soVideo(a) ? Boolean(a.video) : temTexto(a));

/** Como chamar o vídeo do anúncio no painel (o formato Só vídeo e botões não tem título). */
export function nomeDoVideo(a: Anuncio): string {
	const v = a.video;
	if (v?.youtube) return v.youtube.titulo || 'vídeo do YouTube';
	if (v?.arquivo) return v.nome || 'vídeo enviado';
	return 'sem vídeo';
}

export const temConteudo = (a: Anuncio) =>
	Boolean(a.titulo || a.descricao || a.imagem || a.video || a.botoes.length || a.rodape);

/** Só o conteúdo, sem as opções de envio (é o que vai para um modelo). */
export function extrairAnuncio(r: Anuncio): Anuncio {
	return structuredClone({
		formato: r.formato,
		titulo: r.titulo,
		descricao: r.descricao,
		imagem: r.imagem,
		video: r.video ?? null,
		cor: r.cor,
		rodape: r.rodape,
		mostrarData: r.mostrarData,
		botoes: r.botoes,
		divisoria: r.divisoria !== false,
	});
}

/** A linha antes dos botões fica ligada a menos que tenha sido desligada. */
export const temDivisoria = (a: Anuncio) => a.divisoria !== false;
