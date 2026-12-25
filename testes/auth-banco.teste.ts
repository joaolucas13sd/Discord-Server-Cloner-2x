/* O banco do Auth: nada repetido, nada pela metade, cópia todo dia, e o que acontece quando o arquivo estraga. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { conferir, criarServidor, errosNoConsole, igual, ok } from './apoio/discord';
import { DIA, andar, bancoDoAuth as b, contas, eventos, g, mod, montar, sessoes } from './apoio/auth-mundo';

const pasta = process.env.DATA_DIR!;
const arquivo = path.join(pasta, 'auth.db');
const copias = path.join(pasta, 'backups-auth');
const nomes = () => (fs.existsSync(copias) ? fs.readdirSync(copias).sort() : []);
const estragados = () => fs.readdirSync(pasta).filter((n) => n.startsWith('auth.db.corrompido-'));
const erroDe = (f: () => unknown): string => {
	try {
		f();
		return '';
	} catch (e) {
		return String(e);
	}
};
const pessoa = (n: number) => ({ id: `6400000000000${String(n).padStart(5, '0')}`, nome: `pessoa${n}`, apelido: `Pessoa ${n}` });
const avisos: string[] = [];
const avisoOriginal = console.warn;
console.warn = (...a: unknown[]) => void avisos.push(a.map(String).join(' '));

conferir('o banco do Auth', async () => {
	await montar();

	// ---------- Nada repetido, nada pela metade ----------
	{
		contas.registrarConta(g.id, pessoa(1), null);
		contas.registrarConta(g.id, pessoa(1), null);
		igual([b.todos('SELECT * FROM contas').length, contas.contaDe(g.id, pessoa(1).id).vezes], [1, 2], 'a mesma pessoa no mesmo servidor é uma conta só');
		const abrir = () => b.rodar("INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate) VALUES (?, ?, ?, 'aberta', 1, 2)", String(Math.random()), g.id, 'x');
		abrir();
		ok(/UNIQUE/.test(erroDe(abrir)), 'o banco não aceita dois logins abertos da mesma pessoa, nem se o código errar');
		ok(/CHECK/.test(erroDe(() => b.rodar("UPDATE contas SET situacao = 'inventada'"))), 'nem uma situação inventada');
		ok(/cannot store|datatype|NOT NULL/i.test(erroDe(() => b.rodar("UPDATE contas SET ultima = 'ontem'"))), 'nem uma data que não é data');
		b.rodar("DELETE FROM sessoes WHERE pessoa = 'x'");
		const antes = b.um('SELECT COUNT(*) AS n FROM contas').n;
		ok(/de propósito/.test(erroDe(() => b.transacao(() => {
			contas.registrarConta(g.id, pessoa(2), null);
			b.transacao(() => contas.registrarConta(g.id, pessoa(3), null));
			throw new Error('de propósito');
		}))) && b.um('SELECT COUNT(*) AS n FROM contas').n === antes, 'um erro no meio desfaz tudo o que veio antes');
		igual(b.transacao(() => 7), 7, 'e a próxima gravação funciona');
	}

	// ---------- A cópia do dia ----------
	{
		igual(nomes().length, 1, 'ao abrir, sai a cópia do dia');
		const primeira = fs.statSync(path.join(copias, nomes()[0])).mtimeMs;
		b.copiarDoDia();
		igual([nomes().length, fs.statSync(path.join(copias, nomes()[0])).mtimeMs], [1, primeira], 'uma por dia');
		for (let k = 1; k <= 20; k++) {
			const d = new Date(Date.UTC(2020, 0, k)).toISOString().slice(0, 10);
			fs.writeFileSync(path.join(copias, `auth-${d}.db`), 'velha');
		}
		fs.writeFileSync(path.join(copias, 'nao-e-minha.txt'), 'x');
		fs.rmSync(path.join(copias, nomes().find((n) => n.startsWith('auth-2') && !n.startsWith('auth-2020'))!));
		contas.registrarConta(g.id, pessoa(4), null);
		b.copiarDoDia();
		igual([nomes().filter((n) => n.startsWith('auth-')).length, nomes().includes('auth-2020-01-01.db'), nomes().includes('nao-e-minha.txt')], [14, false, true], 'guardo as 14 mais novas, e não mexo no que não é meu');
		ok(!nomes().some((n) => n.endsWith('.parte')), 'sem restos');

		// A cópia que não termina não fica com o nome de uma cópia boa
		const hoje = nomes().find((n) => n.startsWith('auth-2') && !n.startsWith('auth-2020'))!;
		fs.rmSync(path.join(copias, hoje));
		const renomear = fs.renameSync;
		fs.renameSync = () => {
			throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
		};
		b.copiarDoDia();
		fs.renameSync = renomear;
		igual([nomes().includes(hoje), nomes().some((n) => n.endsWith('.parte')), avisos.some((a) => /cópia de hoje/.test(a))], [false, false, true], 'com o disco cheio, nada fica pela metade, e o aviso sai');
		ok(contas.contaDe(g.id, pessoa(4).id), 'e o Auth continua');
		b.copiarDoDia();
		ok(nomes().includes(hoje), 'a próxima tentativa faz a cópia');
	}

	// ---------- Como o banco grava ----------
	{
		igual(b.um('PRAGMA journal_mode').journal_mode, 'truncate', 'copiar a pasta data/ com o bot ligado leva um banco inteiro');
		igual(b.um('PRAGMA foreign_keys').foreign_keys, 1, 'apagar uma migração leva junto as pessoas dela');
	}

	// ---------- O arquivo estraga ----------
	{
		const total = contas.contagem(g.id).ativa;
		b.fecharBanco();
		fs.writeFileSync(arquivo, 'isto não é um banco');
		ok(b.abrirBanco() && contas.contagem(g.id).ativa === total, 'com o arquivo estragado, volto para a cópia mais nova', [b.problemaDoBanco(), total]);
		ok(b.bancoRecuperado().de.startsWith('auth-') && estragados().length === 1 && avisos.some((a) => /estragou/.test(a)), 'com aviso, e o estragado fica guardado ao lado');
		ok(mod('auth/painel').painelAuth(g.members.cache.get(g.ownerId)).components.length > 0, 'e o painel conta');

		// Um pedaço do meio do arquivo trocado (o começo continua certo)
		for (let k = 10; k < 400; k++) contas.registrarConta(g.id, pessoa(k), null);
		const hoje = nomes().find((n) => n.startsWith('auth-2') && !n.startsWith('auth-2020'))!;
		fs.rmSync(path.join(copias, hoje));
		b.copiarDoDia();
		b.fecharBanco();
		const dados = fs.readFileSync(arquivo);
		dados.fill(0xaa, 4096 * 3, 4096 * 9);
		fs.writeFileSync(arquivo, dados);
		ok(b.abrirBanco() && contas.contagem(g.id).ativa === total + 390, 'um estrago no meio também é percebido', [b.problemaDoBanco(), contas.contagem(g.id)]);

		// A cópia mais nova também estragada: a de antes serve
		fs.copyFileSync(path.join(copias, hoje), path.join(copias, 'auth-2020-01-20.db'));
		fs.writeFileSync(path.join(copias, hoje), 'estragada também');
		b.fecharBanco();
		fs.writeFileSync(arquivo, 'estragado');
		ok(b.abrirBanco() && b.bancoRecuperado().de === 'auth-2020-01-20.db' && contas.contagem(g.id).ativa === total + 390, 'uma cópia ruim é pulada');

		// Um estrago que não impede de ler: só a conferência do arquivo percebe
		b.fecharBanco();
		const livres = fs.readFileSync(arquivo);
		livres.writeUInt32BE(7, 36);
		fs.writeFileSync(arquivo, livres);
		fs.writeFileSync(`${arquivo}-journal`, 'o diário do arquivo que estragou');
		const eram = estragados().length;
		ok(b.abrirBanco() && estragados().length === eram + 1 && contas.contagem(g.id).ativa === total + 390, 'um estrago que ainda deixa ler também é percebido', [b.problemaDoBanco(), estragados().length - eram]);
		ok(!(fs.existsSync(`${arquivo}-journal`) && fs.readFileSync(`${arquivo}-journal`, 'latin1').includes('estragou')), 'o diário do arquivo velho não passa para o novo');

		// Só cópias ruins
		b.fecharBanco();
		const guardadas = nomes().map((n) => [n, fs.readFileSync(path.join(copias, n))] as const);
		for (const [n] of guardadas) fs.writeFileSync(path.join(copias, n), 'estragada');
		fs.writeFileSync(arquivo, 'estragado');
		ok(b.abrirBanco() && b.bancoRecuperado().de === null && contas.contagem(g.id).ativa === 0, 'se nenhuma cópia abrir, começo outro', b.problemaDoBanco());
		b.fecharBanco();
		for (const [n, bytes] of guardadas) fs.writeFileSync(path.join(copias, n), bytes);

		// Sem nenhuma cópia
		for (const n of nomes()) fs.rmSync(path.join(copias, n));
		fs.writeFileSync(arquivo, 'estragado');
		ok(b.abrirBanco() && b.bancoRecuperado().de === null && contas.contagem(g.id).ativa === 0, 'sem cópia nenhuma, começo outro e aviso');
		ok(estragados().length >= 3, 'os arquivos estragados nunca são apagados');
		contas.registrarConta(g.id, pessoa(1), null);
	}

	// ---------- O que não é estrago ----------
	{
		// O bot foi derrubado no meio de uma gravação (a hospedagem reiniciou): o que estava pela metade é desfeito ao abrir
		const antes = b.um('SELECT COUNT(*) AS n FROM contas').n;
		const inteiros = estragados().length;
		b.fecharBanco();
		const { status, signal, stderr } = spawnSync(process.execPath, ['--no-warnings', '-e', `
			const b = new (require('node:sqlite').DatabaseSync)(${JSON.stringify(arquivo)});
			b.exec("PRAGMA journal_mode = TRUNCATE; PRAGMA cache_size = 5; BEGIN IMMEDIATE; UPDATE contas SET nome = 'pela metade'");
			const s = b.prepare("INSERT INTO contas (guild, pessoa, nome, busca, situacao, primeira, ultima) VALUES ('x', ?, ?, 'b', 'ativa', 1, 1)");
			for (let k = 0; k < 2000; k++) s.run(String(k), 'n'.repeat(200));
			process.kill(process.pid, 'SIGKILL');
		`]);
		ok(signal === 'SIGKILL' && fs.statSync(`${arquivo}-journal`).size > 0, 'o bot foi derrubado no meio de uma gravação', [status, signal, String(stderr)]);
		ok(b.abrirBanco() && estragados().length === inteiros, 'ao voltar, o banco abre sem precisar da cópia', b.problemaDoBanco());
		igual([b.um('SELECT COUNT(*) AS n FROM contas').n, contas.contaDe(g.id, pessoa(1).id).nome], [antes, 'pessoa1'], 'o que estava pela metade é desfeito, e o que já valia continua');

		b.rodar('PRAGMA user_version = 99');
		b.fecharBanco();
		const guardados = estragados().length;
		ok(!b.abrirBanco() && /versão mais nova/.test(b.problemaDoBanco()) && estragados().length === guardados, 'um banco de uma versão mais nova do bot não é mexido');
		ok(/fechado/.test(erroDe(() => contas.contaDe(g.id, pessoa(1).id))), 'e quem tenta usar recebe o motivo');
		// O dono volta a versão certa
		const { DatabaseSync } = require('node:sqlite');
		const x = new DatabaseSync(arquivo);
		const { n } = x.prepare('SELECT COUNT(*) AS n FROM contas').get();
		x.exec(`PRAGMA user_version = ${mod('auth/banco')._VERSAO_ATUAL}`);
		x.close();
		ok(b.abrirBanco() && n === 1, 'com a versão certa, abre com tudo no lugar');

		// Um Node sem SQLite: só o Auth para
		const original = process.getBuiltinModule;
		b.fecharBanco();
		(process as any).getBuiltinModule = () => undefined;
		ok(!b.abrirBanco() && /22\.13/.test(b.problemaDoBanco()), 'num Node sem SQLite, digo qual versão usar');
		mod('auth/iniciar').iniciarAuth(g.client);
		ok(errosNoConsole.some((e) => /O resto do bot funciona|o resto do bot funciona/.test(e)), 'e o bot liga do mesmo jeito');
		mod('auth/iniciar').pararAuth();
		process.getBuiltinModule = original;
		ok(b.abrirBanco(), 'voltando o SQLite, abre');
	}

	// ---------- Um banco de antes da migração (versão 1, a que já está em uso) ----------
	{
		const { DatabaseSync } = require('node:sqlite');
		const ANTIGAS = ['contas', 'eventos', 'sessoes'];
		const tabelas = (x: any): string[] => x.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((l: any) => l.name);
		const conteudo = (x: any) => ANTIGAS.map((n) => x.prepare(`SELECT * FROM ${n}`).all().map((l: any) => ({ ...l })));
		const versaoDe = (x: any) => x.prepare('PRAGMA user_version').get().user_version;
		const olhar = <T>(f: (x: any) => T, onde = arquivo): T => {
			const x = new DatabaseSync(onde);
			try {
				return f(x);
			} finally {
				x.close();
			}
		};
		contas.registrarConta(g.id, pessoa(60), 90);
		contas.registrarConta(g.id, pessoa(61), null);
		contas.desvincularConta(g.id, pessoa(61).id, pessoa(61).id);
		eventos.anotar(g, 'concluida', { pessoa: pessoa(60).id, detalhe: 'antes da atualização' });
		b.rodar("INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate) VALUES ('de-antes', ?, 'w', 'aberta', 1, 2)", g.id);
		b.fecharBanco();
		const novas = olhar((x) => tabelas(x).filter((n) => !ANTIGAS.includes(n)));
		igual(novas, ['autorizacoes', 'banidos', 'convites_soltos', 'incidentes', 'migracao_pessoas', 'migracoes'], 'as tabelas que a migração trouxe');
		const voltarParaAUm = (x: any) => x.exec(`PRAGMA foreign_keys = OFF; ${novas.map((n) => `DROP TABLE ${n};`).join(' ')} PRAGMA user_version = 1`);
		const antes = olhar((x) => {
			voltarParaAUm(x);
			return conteudo(x);
		});
		ok(antes.every((l) => l.length > 0), 'com contas, histórico e logins de antes', antes.map((l) => l.length));

		// Uma atualização que para no meio não deixa nada pela metade nem troca o arquivo
		olhar((x) => x.exec('CREATE TABLE incidentes (x)'));
		const guardados = estragados().length;
		ok(!b.abrirBanco() && /incidentes/.test(b.problemaDoBanco()), 'se a atualização falha, o banco não abre e diz por quê', b.problemaDoBanco());
		igual([olhar(versaoDe), olhar(tabelas), estragados().length], [1, [...ANTIGAS, 'incidentes'].sort(), guardados], 'nada fica pela metade, e o arquivo não é trocado');
		igual(olhar(conteudo), antes, 'com tudo no lugar');
		olhar((x) => x.exec('DROP TABLE incidentes'));

		ok(b.abrirBanco() && b.um('PRAGMA user_version').user_version === mod('auth/banco')._VERSAO_ATUAL, 'a atualização acontece ao abrir');
		b.fecharBanco();
		igual([olhar(conteudo), olhar((x) => tabelas(x).filter((n) => !ANTIGAS.includes(n)))], [antes, novas], 'nenhuma linha de antes muda, e as tabelas novas aparecem');
		b.abrirBanco();
		const mig = mod('auth/migracao/dados');
		const { aceita, recusada, revogada, semResposta } = mig.contarAutorizacoes(g.id);
		igual([aceita, recusada, revogada, semResposta === contas.contagem(g.id).ativa], [0, 0, 0, true], 'quem já era verificado aparece sem resposta: ninguém é dado como autorizado');

		// A cópia do dia ainda é da versão antiga quando o arquivo estraga
		b.fecharBanco();
		for (const n of nomes()) if (n.startsWith('auth-')) fs.rmSync(path.join(copias, n));
		fs.copyFileSync(arquivo, path.join(copias, 'auth-2020-02-01.db'));
		olhar(voltarParaAUm, path.join(copias, 'auth-2020-02-01.db'));
		fs.writeFileSync(arquivo, 'estragado');
		ok(b.abrirBanco() && b.bancoRecuperado().de === 'auth-2020-02-01.db' && mig.contarAutorizacoes(g.id).semResposta === semResposta, 'uma cópia da versão antiga também serve, e é atualizada', b.problemaDoBanco());
		b.fecharBanco();
		igual(olhar(conteudo), antes, 'com as mesmas linhas');
		b.abrirBanco();
		b.rodar("DELETE FROM sessoes WHERE id = 'de-antes'");
		b.rodar('DELETE FROM contas WHERE pessoa = ?', pessoa(61).id);
	}

	// ---------- As limpezas ----------
	{
		const guardaId = pessoa(50).id, sumirId = pessoa(51).id;
		for (const id of [50, 51]) contas.registrarConta(g.id, pessoa(id), null);
		eventos.anotar(g, 'concluida', { pessoa: guardaId });
		contas.desvincularConta(g.id, sumirId, sumirId);
		andar(91 * DIA);
		igual(contas.limparDesvinculadas(), 1, 'a conta desvinculada some depois de 90 dias');
		ok(contas.contaDe(g.id, guardaId) && !contas.contaDe(g.id, sumirId), 'e as outras ficam');
		igual(eventos.limparEventos(), 0, 'o histórico fica por um ano');
		andar(280 * DIA);
		ok(eventos.limparEventos() >= 1 && eventos.listarEventos(g.id).total === 0, 'e depois sai');
		b.rodar("INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate) VALUES ('velha', ?, 'y', 'concluida', 1, 2), ('aberta', ?, 'z', 'aberta', 1, 2)", g.id, g.id);
		igual([sessoes.limparSessoes(), b.todos('SELECT id FROM sessoes').map((x: any) => x.id)], [1, ['aberta']], 'as sessões terminadas saem depois de um mês');
	}

	// ---------- Muita gente ----------
	{
		const grande = criarServidor('900000000000000009', 'Grande', g.ownerId);
		const t0 = performance.now();
		b.transacao(() => {
			for (let k = 0; k < 20_000; k++) contas.registrarConta(grande.id, pessoa(k), k % 3 ? 90 : null);
		});
		const t1 = performance.now();
		const p = contas.listarContas(grande.id, { filtro: 'ativa', pagina: 1500 });
		const c = contas.listarContas(grande.id, { texto: 'pessoa 1999' });
		contas.contagem(grande.id);
		const t2 = performance.now();
		igual([p.total, p.contas.length, c.total], [20_000, 10, 11], 'vinte mil contas: a página 1500 e a busca');
		ok(t2 - t1 < 1000, `em ${Math.round(t2 - t1)} ms (gravar levou ${Math.round(t1 - t0)} ms)`);
		igual([...contas.todasAsContas(grande.id)].length, 20_000, 'e a exportação passa por todas');
		ok(contas.contagem(g.id).ativa < 10, 'sem misturar com as do outro servidor');
	}
	console.warn = avisoOriginal;
}, { errosEsperados: /não consegui abrir o banco/ });
