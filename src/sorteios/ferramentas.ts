import { listarSorteios } from '../armazenamento';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { brl, linkDoLeilao, proximoMinimo, valorAtual } from '../leilao/dados';
import { leiloesAcontecendo } from '../leilao/leiloeiro';
import { visivelParaTodos } from '../painel/canais-automaticos';
import { escreverData } from '../util/tempo';
import { listaCurta, plural, segundos } from '../util/texto';
import { botaoLink, encurtar, trecho } from '../util/ui';
import { linkDoSorteio, totalDeParticipantes } from './mensagem';

/** Os sorteios e leilões abertos nos canais que todos veem. O conteúdo do prêmio nunca aparece aqui: ele vai só na DM de quem ganha. */

declararFerramentas('Sorteios e leilões', {
	id: 'sorteios_e_leiloes',
	nome: 'Sorteios e leilões',
	paraQue: 'os sorteios e leilões que estão acontecendo agora, com o link para participar',
	emoji: 'sorteio',
	categoria: 'consulta',
	nivel: 5,
	pistas: /\bsorteios?\b|\bleil(?:ao|oes)\b/,
	executar({ guild }) {
		const aberto = (canalId: string | null) => {
			const canal = canalId ? guild.channels.cache.get(canalId) : undefined;
			return !!canal && visivelParaTodos(guild, canal);
		};
		const sorteios = listarSorteios(guild.id).filter((s) => s.status === 'ativo' && aberto(s.canalId));
		const leiloes = leiloesAcontecendo(guild.id).filter((l) => aberto(l.canalId));
		if (!sorteios.length && !leiloes.length) return { resposta: 'Não há nenhum sorteio nem leilão aberto agora.' };
		const resposta = `Agora há ${listaCurta([...(sorteios.length ? [plural(sorteios.length, 'sorteio', 'sorteios')] : []), ...(leiloes.length ? [plural(leiloes.length, 'leilão', 'leilões')] : [])], 2)} para participar.`;
		const ate = (em: number | null, marca: boolean) => (em ? (marca ? ` · termina <t:${segundos(em)}:R>` : `, termina em ${escreverData(em, 'dataEHora')}`) : '');
		const itens = [
			...sorteios.map((s) => ({ link: linkDoSorteio(s), titulo: s.titulo, texto: `Sorteio "${encurtar(s.titulo, 80)}": ${plural(totalDeParticipantes(s), 'participante', 'participantes')}, ${plural(s.vencedores, 'ganhador', 'ganhadores')}${ate(s.terminaEm, false)}`, bloco: `${icone('sorteio')} **${trecho(s.titulo, 80)}** · ${plural(totalDeParticipantes(s), 'participante', 'participantes')}${ate(s.terminaEm, true)}` })),
			...leiloes.map((l) => ({ link: linkDoLeilao(guild.id, l), titulo: l.titulo, texto: `Leilão "${encurtar(l.titulo, 80)}": lance atual ${brl(valorAtual(l))}, próximo lance a partir de ${brl(proximoMinimo(l))}${ate(l.terminaEm, false)}`, bloco: `${icone('martelo')} **${trecho(l.titulo, 80)}** · ${l.lances.length ? `lance atual ${brl(valorAtual(l))}` : `começa em ${brl(l.inicial)}`}${ate(l.terminaEm, true)}` })),
		].slice(0, 10);
		return { resposta, dados: [resposta, ...itens.map((x) => x.texto)].join('\n'), blocos: [itens.map((x) => x.bloco).join('\n')], botoes: itens.flatMap((x) => (x.link ? [botaoLink(encurtar(x.titulo, 60), x.link)] : [])).slice(0, 5) };
	},
});
