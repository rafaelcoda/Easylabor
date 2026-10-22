/** @type {import('next').NextConfig} */
const nextConfig = {
  // Site 100% estático: as páginas são montadas na publicação (com os serviços e regras da API) e atualizadas no navegador.
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // Permite importar o cliente compartilhado e o núcleo de regras de ../../packages.
  experimental: { externalDir: true },
};
export default nextConfig;
