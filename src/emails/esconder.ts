/** O código como ele aparece numa mensagem, e como tirá-lo de lá (transcript, conversa que a IA lê). */

export const linhaDoCodigo = (codigo: string) => `# \`${codigo}\``;
const LINHA = /^# `[A-Za-z0-9]{4,10}`$/gm;
export const semCodigo = (texto: string) => texto.replace(LINHA, '# `••••••`');
