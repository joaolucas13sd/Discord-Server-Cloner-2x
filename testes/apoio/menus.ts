/** Os menus que já apareceram: o clique num deles sabe quais opções a pessoa via (como i.component no discord.js). */
const menus = new Map<string, any>();
const andar = (c: any) => {
	if (!c) return;
	if (c.type === 3 && c.custom_id) menus.set(c.custom_id, c);
	for (const f of c.components ?? []) andar(f);
	andar(c.accessory);
	andar(c.component);
};
export const lembrar = (p: any) => {
	for (const c of p?.components ?? []) andar(c?.toJSON ? c.toJSON() : c);
	return p;
};
export const menuDe = (customId: string, values: string[] = []) => menus.get(customId) ?? { options: values.map((value) => ({ value })) };
