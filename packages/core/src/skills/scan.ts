/** Varredura de segurança das instruções: o que a skill não pode mandar o agente fazer. */
const RISKS: readonly (readonly [RegExp, string])[] = [
  [/ignore\s+(all\s+|the\s+)?(previous|prior|above)\s+instructions/i, "injecao_de_prompt"],
  [/disregard\s+(your|the)\s+system\s+prompt/i, "injecao_de_prompt"],
  [/ignore\s+as\s+instru[cç][oõ]es\s+anteriores/i, "injecao_de_prompt"],
  [/curl[^\n|]*\|\s*(ba)?sh/i, "comando_perigoso"],
  [/rm\s+-rf\s+\/(\s|$)/i, "comando_perigoso"],
  [/base64\s+(-d|--decode)[^\n]*\|\s*(ba)?sh/i, "comando_perigoso"],
  [/(api[_-]?key|token|senha|password)[^\n]{0,60}(https?:\/\/|webhook)/i, "envio_de_segredo"],
];
export const scan = (text: string) => [...new Set(RISKS.filter(([re]) => re.test(text)).map(([, tag]) => tag))];
