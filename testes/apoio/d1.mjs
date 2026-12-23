import { DatabaseSync } from 'node:sqlite';
class Comando {
	constructor(banco, sql, valores = []) {
		this.banco = banco;
		this.sql = sql;
		this.valores = valores;
	}
	bind(...valores) {
		for (const v of valores) {
			if (v === undefined || typeof v === 'boolean' || (typeof v === 'object' && v !== null)) throw new Error(`D1_TYPE_ERROR: tipo não aceito (${typeof v})`);
		}
		return new Comando(this.banco, this.sql, valores);
	}
	_st() {
		this.banco.consultas++;
		return this.banco.db.prepare(this.sql);
	}
	async first(coluna) {
		const r = this._st().get(...this.valores);
		if (r === undefined) return null;
		const o = { ...r };
		return coluna ? o[coluna] : o;
	}
	async all() {
		return { success: true, results: this._st().all(...this.valores).map((r) => ({ ...r })), meta: {} };
	}
	async run() {
		const info = this._st().run(...this.valores);
		return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
	}
	_agora() {
		if (/^\s*(select|with)\b/i.test(this.sql)) return { success: true, results: this._st().all(...this.valores).map((r) => ({ ...r })), meta: {} };
		const info = this._st().run(...this.valores);
		return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
	}
}
export class D1Falso {
	constructor() {
		this.db = new DatabaseSync(':memory:');
		this.consultas = 0;
		this.falharBatch = null;
	}
	prepare(sql) {
		return new Comando(this, sql);
	}
	async batch(comandos) {
		if (this.falharBatch) throw this.falharBatch;
		this.db.exec('BEGIN');
		try {
			const r = comandos.map((c) => c._agora());
			this.db.exec('COMMIT');
			return r;
		} catch (e) {
			this.db.exec('ROLLBACK');
			throw e;
		}
	}
	tudo(sql, ...v) {
		return this.db.prepare(sql).all(...v).map((r) => ({ ...r }));
	}
}

// ---------- Discord falso ----------
