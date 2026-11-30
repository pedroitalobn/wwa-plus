import type { Catalog } from "./catalog.pt-BR.ts";

export const es: Catalog = {
  "app.nome": "WWA+",
  "app.marca": "ww*a+*",
  "status.titulo": "Estado del *sistema*",
  "status.subtitulo": "Datos de la API a través del contrato compartido.",
  "status.carregando": "Consultando la API…",
  "status.erroApi": "La API no respondió. Comprueba que esté en marcha con pnpm dev.",
  "status.tentarDeNovo": "Intentar de nuevo",
  "status.versao": "Versión",
  "status.ambiente": "Entorno",
  "status.verificadoEm": "Verificado el {data}",
  "status.dependencias": { one: "{count} dependencia", other: "{count} dependencias" },
  "status.geral.ok": "Todo funciona",
  "status.geral.degraded": "Funciona con fallos",
  "status.geral.down": "Fuera de servicio",
  "dependencia.database": "Base de datos",
  "dependencia.messaging": "Mensajería",
  "estado.ok": "Disponible",
  "estado.unavailable": "No disponible",
  "latencia.ms": "{ms} ms",
  "ambiente.development": "Desarrollo",
  "ambiente.test": "Prueba",
  "ambiente.production": "Producción",
  "preferencias.idioma": "Idioma",
  "preferencias.modo": "Modo",
  "modo.roxo": "Morado",
  "modo.papel": "Papel",
  "desktop.janela": "WWA+",
  "idioma.pt-BR": "Português",
  "idioma.en": "English",
  "idioma.es": "Español",
  "cli.ajuda":
    "Uso: wwa <comando> [opciones]\n\nComandos:\n  status    Muestra el estado de la API, la base de datos y la mensajería\n\nOpciones:\n  --json          Salida estructurada para scripts\n  --api <url>     Dirección de la API (predeterminada: {api})\n  --lang <idioma> pt-BR, en o es\n  --help          Muestra esta ayuda",
  "cli.status.cabecalho": "{nome} {versao} · {ambiente}",
  "cli.status.linha": "{dependencia}: {estado}",
  "cli.erro.semApi":
    "No pude conectar con la API en {url}. Ejecuta pnpm dev (o pnpm dev --sem-servicos) e inténtalo de nuevo.",
  "cli.erro.comandoDesconhecido": "Comando desconocido: {comando}. Usa wwa --help.",
  "dev.erro.node":
    "WWA+ necesita Node.js {minimo} o más reciente (encontrado: {atual}). Instálalo desde nodejs.org o tu gestor de versiones.",
  "dev.erro.docker":
    "Docker no está en marcha. Abre Docker Desktop (o inicia el servicio docker) y ejecuta pnpm dev de nuevo. Para iniciar solo la API y la web, usa pnpm dev --sem-servicos.",
  "dev.erro.porta":
    "El puerto {porta} ({servico}) ya está en uso. Cierra el programa que lo ocupa o define otro puerto en {variavel} en el archivo .env.",
  "dev.info.env": "Creé el archivo .env con los valores predeterminados de desarrollo.",
  "dev.info.servicos": "Iniciando la base de datos y la mensajería…",
  "dev.info.semServicos": "Sin base de datos ni mensajería: el estado mostrará ambas como no disponibles.",
  "dev.info.semTela":
    "No se encontró interfaz gráfica: se omitió la app de escritorio. La API y la web se inician normalmente.",
  "dev.info.pronto": "Listo: API en {api} y web en {web}.",
  "dev.info.parado": "Entorno detenido. Los datos se conservan; para borrar todo, ejecuta pnpm dev:reset.",
  "dev.info.zerado": "Entorno reiniciado: se borraron los datos locales de la base de datos y la mensajería.",
  "db.migrado": "Migraciones aplicadas: {aplicadas}. Ya estaban aplicadas: {puladas}.",
  "db.semeado":
    "Semilla de desarrollo aplicada: Grupo Alfa (Alfa Varejo y Alfa Logística) y Beta, con Ana Alfa y Bruno Beta.",
  "db.loginApp": "Login de la aplicación {usuario} listo (miembro de wwa_app, sin acceso que ignore el RLS).",
  "db.erro.conexao":
    "No pude conectar a la base de datos. Verifica que esté en marcha (pnpm dev levanta una con Docker) y el DATABASE_URL en .env.",
  "db.erro.producao": "La semilla de desarrollo no se ejecuta en producción.",
  "db.erro.migracaoAlterada":
    "La migración {migracao} ya se aplicó y el archivo cambió. Crea una migración nueva en lugar de editar la antigua.",
  "db.erro.uso": "Uso: node src/db.ts migrate | seed",
};
