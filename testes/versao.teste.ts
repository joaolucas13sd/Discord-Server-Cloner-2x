/* Os arquivos desta versão: o build tira o que saiu do bot, e uma pasta antiga que ficou na hospedagem não é lida. */
import fs from 'node:fs';
import path from 'node:path';
import { SRC, conferir, igual, ok } from './apoio/discord';

const { arrumar } = require('../scripts/compilar.js');
const { lerDeCadaPasta } = require(`${SRC}/util/pastas`);

const PASTA = path.join(process.env.DATA_DIR!, 'versao');
const escrever = (raiz: string, arquivos: Record<string, string>) => {
	for (const [nome, conteudo] of Object.entries(arquivos)) {
		fs.mkdirSync(path.dirname(path.join(raiz, nome)), { recursive: true });
		fs.writeFileSync(path.join(raiz, nome), conteudo);
	}
};
/** Tudo o que há numa pasta, com as pastas de dentro. */
const tudo = (raiz: string) => (fs.readdirSync(raiz, { recursive: true }) as string[]).map((x) => x.split(path.sep).join('/')).sort();
const lista = (lib: string) => JSON.parse(fs.readFileSync(path.join(lib, 'arquivos.json'), 'utf8'));

conferir('arquivos da versão', async () => {
	// ---------- O build ----------
	const src = path.join(PASTA, 'src'), lib = path.join(PASTA, 'lib');
	escrever(src, { 'index.ts': '', 'filas/dependencias.ts': '', 'pedidos/modulo.mjs': 'do site' });
	escrever(lib, { 'index.js': 'novo', 'filas/dependencias.js': 'novo', 'filas/saiu.js': '', 'nitro/dependencias.js': '', 'nitro/telas/uma.js': '', 'arquivos.json': '["nitro/dependencias.js"]' });
	const antes = tudo(src);
	igual(arrumar(src, lib).sort(), ['filas/saiu.js', 'nitro/dependencias.js', 'nitro/telas/uma.js'], 'build: tira de lib/ só o que não existe mais em src/');
	igual(tudo(lib), ['arquivos.json', 'filas', 'filas/dependencias.js', 'index.js', 'pedidos', 'pedidos/modulo.mjs'], 'build: as pastas vazias também saem, e o que o TypeScript não compila é copiado');
	igual([fs.readFileSync(path.join(lib, 'filas/dependencias.js'), 'utf8'), fs.readFileSync(path.join(lib, 'pedidos/modulo.mjs'), 'utf8')], ['novo', 'do site'], 'build: os arquivos desta versão ficam como estão');
	igual(lista(lib), ['filas/dependencias.js', 'index.js', 'pedidos/modulo.mjs'], 'build: a lista tem só o desta versão');
	igual(arrumar(src, lib), [], 'build: de novo, não há nada para tirar');
	igual(tudo(src), antes, 'build: src/ não muda');
	const docker = fs.readFileSync(path.join(SRC, '..', 'Dockerfile'), 'utf8');
	ok(/COPY scripts [\s\S]*RUN npm run build/.test(docker), 'build: o Dockerfile leva a pasta scripts/, que o build usa');

	// ---------- O que o bot lê ao ligar ----------
	const lidos: string[] = ((globalThis as any).lidosNoTeste = []);
	/** Monta as pastas de uma hospedagem, em que "nitro" sobrou da versão antiga, e lê os dependencias. */
	const ler = (nome: string, daVersao?: string) => {
		const raiz = path.join(PASTA, nome);
		const conta = "(globalThis as any).lidosNoTeste.push(__filename.split(/[\\\\/]/).slice(-2).join('/'));";
		escrever(raiz, {
			'dependencias.ts': conta,
			'filas/dependencias.ts': conta,
			'filas/dados.ts': conta,
			'nitro/dependencias.ts': conta,
			'quebrada/dependencias.ts': "throw new Error('de propósito');",
			'simples/dados.ts': conta,
			...(daVersao === undefined ? {} : { 'arquivos.json': daVersao }),
		});
		lidos.length = 0;
		const falhas: string[] = [];
		lerDeCadaPasta('dependencias', (pasta: string, e: Error) => falhas.push(`${pasta}: ${e.message}`), raiz);
		return { lidos: [...lidos], falhas };
	};
	const DA_VERSAO = JSON.stringify(['dependencias.ts', 'filas/dados.ts', 'filas/dependencias.ts', 'quebrada/dependencias.ts', 'simples/dados.ts', 'sumiu/dependencias.ts']);
	const falhas = ['quebrada: de propósito'];
	igual(ler('com-lista', DA_VERSAO), { lidos: ['filas/dependencias.ts'], falhas }, 'com a lista, a pasta antiga que ficou na hospedagem não é lida');
	const todas = { lidos: ['filas/dependencias.ts', 'nitro/dependencias.ts'], falhas };
	igual(ler('sem-lista'), todas, 'sem a lista (direto do TypeScript), lê todas as pastas');
	igual(ler('lista-cortada', DA_VERSAO.slice(0, 30)), todas, 'uma lista cortada não deixa o bot sem módulos');
	igual(ler('lista-estranha', '{}'), todas, 'nem uma que não é lista');

	// ---------- O bot de verdade ----------
	const deVerdade = path.join(PASTA, 'lib-de-verdade');
	fs.mkdirSync(deVerdade, { recursive: true });
	igual(arrumar(SRC, deVerdade), [], 'o bot de verdade: nada a tirar de uma pasta nova');
	const daVersao = new Set(lista(deVerdade));
	for (const nome of ['dependencias', 'ferramentas']) {
		const pastas = fs.readdirSync(SRC).filter((p) => fs.existsSync(path.join(SRC, p, `${nome}.ts`)));
		ok(pastas.length > 15, `o bot de verdade: há ${pastas.length} ${nome}`);
		igual(pastas.filter((p) => !daVersao.has(`${p}/${nome}.js`)), [], `o bot de verdade: todos os ${nome} estão na lista da versão`);
	}
	const registro = require(`${SRC}/registro/registro`), kiro = require(`${SRC}/kiro/registro`);
	ok(registro.modulosDeclarados().length > 40 && kiro.ferramentasDeclaradas().length > 50, 'o bot de verdade: os módulos e as ferramentas são achados sozinhos');
	igual([registro.falhasDoRegistro(), kiro.falhasDasFerramentas()], [[], []], 'o bot de verdade: nenhum falha ao carregar');
});
