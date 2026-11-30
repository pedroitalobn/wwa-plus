import type { Message } from "./types.ts";

/** Catálogo de referência. Toda chave nasce aqui; en e es precisam ter as mesmas. */
export const ptBR = {
  "app.nome": "WWA+",
  "app.marca": "ww*a+*",
  "status.titulo": "Status do *sistema*",
  "status.subtitulo": "Dados vindos da API pelo contrato compartilhado.",
  "status.carregando": "Consultando a API…",
  "status.erroApi": "A API não respondeu. Confira se ela está rodando com pnpm dev.",
  "status.tentarDeNovo": "Tentar de novo",
  "status.versao": "Versão",
  "status.ambiente": "Ambiente",
  "status.verificadoEm": "Verificado em {data}",
  "status.dependencias": { one: "{count} dependência", other: "{count} dependências" },
  "status.geral.ok": "Tudo funcionando",
  "status.geral.degraded": "Funcionando com falhas",
  "status.geral.down": "Fora do ar",
  "dependencia.database": "Banco de dados",
  "dependencia.messaging": "Mensageria",
  "estado.ok": "Disponível",
  "estado.unavailable": "Indisponível",
  "latencia.ms": "{ms} ms",
  "ambiente.development": "Desenvolvimento",
  "ambiente.test": "Teste",
  "ambiente.production": "Produção",
  "preferencias.idioma": "Idioma",
  "preferencias.modo": "Modo",
  "modo.roxo": "Roxo",
  "modo.papel": "Papel",
  "desktop.janela": "WWA+",
  "idioma.pt-BR": "Português",
  "idioma.en": "English",
  "idioma.es": "Español",
  "cli.ajuda":
    "Uso: wwa <comando> [opções]\n\nComandos:\n  status    Mostra o status da API, do banco e da mensageria\n\nOpções:\n  --json          Saída estruturada para scripts\n  --api <url>     Endereço da API (padrão: {api})\n  --lang <idioma> pt-BR, en ou es\n  --help          Mostra esta ajuda",
  "cli.status.cabecalho": "{nome} {versao} · {ambiente}",
  "cli.status.linha": "{dependencia}: {estado}",
  "cli.erro.semApi":
    "Não consegui falar com a API em {url}. Rode pnpm dev (ou pnpm dev --sem-servicos) e tente de novo.",
  "cli.erro.comandoDesconhecido": "Comando desconhecido: {comando}. Use wwa --help.",
  "dev.erro.node":
    "O WWA+ precisa do Node.js {minimo} ou mais novo (encontrado: {atual}). Instale pelo nodejs.org ou pelo seu gerenciador de versões.",
  "dev.erro.docker":
    "O Docker não está rodando. Abra o Docker Desktop (ou inicie o serviço docker) e rode pnpm dev de novo. Para subir só a API e o web, use pnpm dev --sem-servicos.",
  "dev.erro.porta":
    "A porta {porta} ({servico}) já está em uso. Feche o programa que a ocupa ou defina outra porta em {variavel} no arquivo .env.",
  "dev.info.env": "Criei o arquivo .env com os valores padrão de desenvolvimento.",
  "dev.info.servicos": "Subindo o banco de dados e a mensageria…",
  "dev.info.semServicos": "Sem banco e mensageria: o status vai mostrar os dois como indisponíveis.",
  "dev.info.semTela": "Nenhuma interface gráfica encontrada: o app desktop foi pulado. API e web sobem normalmente.",
  "dev.info.pronto": "Pronto: API em {api} e web em {web}.",
  "dev.info.parado": "Ambiente parado. Os dados continuam guardados; para apagar tudo, rode pnpm dev:reset.",
  "dev.info.zerado": "Ambiente zerado: os dados locais do banco e da mensageria foram apagados.",
  "db.migrado": "Migrações aplicadas: {aplicadas}. Já estavam aplicadas: {puladas}.",
  "db.semeado":
    "Semente de desenvolvimento aplicada: Grupo Alfa (Alfa Varejo e Alfa Logística) e Beta, com Ana Alfa e Bruno Beta.",
  "db.loginApp": "Login da aplicação {usuario} pronto (membro de wwa_app, sem acesso que ignore o RLS).",
  "db.erro.conexao":
    "Não consegui conectar ao banco. Confira se ele está rodando (pnpm dev sobe um com Docker) e o DATABASE_URL no .env.",
  "db.erro.producao": "A semente de desenvolvimento não roda em produção.",
  "db.erro.migracaoAlterada":
    "A migração {migracao} já foi aplicada e o arquivo mudou. Crie uma migração nova em vez de editar a antiga.",
  "db.erro.uso": "Uso: node src/db.ts migrate | seed",
} as const satisfies Record<string, Message>;

export type MessageKey = keyof typeof ptBR;
export type Catalog = { readonly [K in MessageKey]: (typeof ptBR)[K] extends string ? string : Message };
