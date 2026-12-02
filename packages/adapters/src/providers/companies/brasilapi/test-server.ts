import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";

/**
 * Servidor de teste do onboarding (spec 105): um CNPJ no formato da BrasilAPI e a página inicial de uma loja. Sem rede de fora; usado
 * pelos testes e pelo e2e (`node test-server.ts <porta>`).
 */
export const SAMPLE_CNPJ = "11222333000181";

const COMPANY = {
  cnpj: SAMPLE_CNPJ,
  razao_social: "CAFE AURORA COMERCIO DE ALIMENTOS LTDA",
  nome_fantasia: "Café Aurora",
  cnae_fiscal: 4791100,
  cnae_fiscal_descricao: "Comércio varejista de mercadorias em geral, por correspondência ou internet",
  cnaes_secundarios: [{ codigo: 1081302, descricao: "Torrefação e moagem de café" }],
  porte: "EMPRESA DE PEQUENO PORTE",
  municipio: "BELO HORIZONTE",
  uf: "MG",
  descricao_situacao_cadastral: "ATIVA",
};

const SITE = `<!doctype html><html lang="pt-BR"><head>
<title>Café Aurora | Cafés especiais torrados na hora</title>
<meta name="description" content="Cafés especiais de Minas, torrados na hora e entregues em todo o Brasil.">
<script src="https://cdn.shopify.com/s/files/theme.js"></script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TESTE"></script>
</head><body>
<a href="https://wa.me/5531999999999">Fale no WhatsApp</a>
<a href="https://instagram.com/cafeaurora">Instagram</a>
<a href="/pages/trabalhe-conosco">Trabalhe conosco</a>
</body></html>`;

export function startCompanyServer(port = 0): Promise<{ server: Server; url: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = (req.url ?? "/").split("?")[0] ?? "/";
      const cnpj = path.match(/^\/cnpj\/(\d{14})$/)?.[1];
      if (cnpj !== undefined) {
        if (cnpj !== SAMPLE_CNPJ) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ message: "CNPJ não encontrado" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(COMPANY));
        return;
      }
      if (path === "/" || path === "/site") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(SITE);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const actual = typeof address === "object" && address !== null ? address.port : port;
      resolve({ server, url: `http://127.0.0.1:${actual}` });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4334);
  void startCompanyServer(port).then(({ url }) => console.log(`empresas de teste em ${url}`));
}
