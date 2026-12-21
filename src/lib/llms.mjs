/**
 * Arquivos voltados a robôs de IA (ChatGPT, Claude, Perplexity, Gemini etc.):
 *
 * - robots.txt: declara, pelo nome, os robôs de IA que podem ler o site.
 * - llms.txt:   resumo do site em Markdown, no formato proposto em https://llmstxt.org/
 *               (título, citação com o resumo, dados e listas de links por seção).
 *
 * Os dois são gerados pelo build a partir de site.json, produtos.json, faq.json
 * e dos guias, então nunca ficam desatualizados em relação às páginas.
 */

/**
 * Nomes conferidos na documentação oficial de cada empresa (dez/2026):
 * - OpenAI:     https://developers.openai.com/api/docs/bots
 * - Anthropic:  https://support.claude.com/en/articles/8896518
 * - Perplexity: https://docs.perplexity.ai/guides/bots
 * - Google:     https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers
 * - Apple:      https://support.apple.com/en-us/119829
 *
 * Google-Extended e Applebot-Extended não são robôs: são chaves que autorizam o uso
 * do conteúdo já lido pelo Googlebot/Applebot nos modelos de IA dessas empresas.
 */
export const AI_BOTS = [
  'GPTBot', // OpenAI: treinamento dos modelos
  'OAI-SearchBot', // OpenAI: índice da busca do ChatGPT
  'ChatGPT-User', // OpenAI: página aberta a pedido de um usuário
  'ClaudeBot', // Anthropic: treinamento dos modelos
  'Claude-SearchBot', // Anthropic: índice de busca do Claude
  'Claude-User', // Anthropic: página aberta a pedido de um usuário
  'PerplexityBot', // Perplexity: índice de busca
  'Perplexity-User', // Perplexity: página aberta a pedido de um usuário
  'Google-Extended', // Google: uso do conteúdo no Gemini
  'Applebot-Extended', // Apple: uso do conteúdo nos modelos da Apple
];

export function renderRobots({ siteUrl, staging }) {
  const sitemap = `Sitemap: ${siteUrl}/sitemap.xml\n`;
  // Prévia: as páginas levam noindex; o robots continua simples para o noindex poder ser lido.
  if (staging) return `User-agent: *\nAllow: /\n\n${sitemap}`;
  return [
    '# Buscadores e demais robôs: site inteiro liberado',
    'User-agent: *',
    'Allow: /',
    '',
    '# Robôs de IA (busca, respostas e treinamento): site inteiro liberado',
    ...AI_BOTS.map((bot) => `User-agent: ${bot}`),
    'Allow: /',
    '',
    `# Resumo do site para IAs: ${siteUrl}/llms.txt`,
    sitemap,
  ].join('\n');
}

/** Texto em uma linha só, sem marcação que quebre a lista de links do Markdown. */
const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();

function formatAddress(a) {
  const cityState = `${a.city}/${a.state}`;
  return oneLine(`${a.label}: ${[a.street, a.district, cityState].filter(Boolean).join(', ')}${a.postalCode ? `, CEP ${a.postalCode}` : ''}`);
}

/**
 * @returns {{ text: string, links: string[] }} conteúdo do llms.txt e os caminhos internos citados
 *          (o build confere se cada um existe antes de publicar).
 */
export function renderLlmsTxt({ site, produtos, guias, faq }) {
  const links = [];
  const item = (title, url, note) => {
    links.push(url);
    return `- [${oneLine(title)}](${site.siteUrl}${url})${note ? `: ${oneLine(note)}` : ''}`;
  };

  const social = Object.values(site.social || {}).filter(Boolean);
  const facts = [
    `- Razão social: ${site.legalName}`,
    `- CNPJ: ${site.cnpj}`,
    `- Fundação: ${site.foundedYear}`,
    '- Atuação: importação direta e venda no atacado para todo o Brasil',
    `- WhatsApp: ${site.whatsapp.display} (https://wa.me/${site.whatsapp.digits})`,
    `- Telefone: ${site.phone.display}`,
    `- E-mail: ${site.email}`,
    ...site.addresses.filter((a) => a.show).map((a) => `- ${formatAddress(a)}`),
    ...(site.openingHours ? [`- Horário de atendimento: ${oneLine(site.openingHours)}`] : []),
    ...social.map((url) => `- Rede social: ${url}`),
  ];

  const variantes = produtos.reduce((n, c) => n + c.variantCount, 0);

  const blocks = [
    `# ${site.brand}`,
    `> ${oneLine(site.description)}`,
    `Site oficial da ${site.brand}, em português do Brasil. As páginas abaixo trazem medidas, composição, gramatura, códigos e aplicações de cada linha. Preços não são publicados: orçamentos são feitos pelo WhatsApp ou pelo formulário de contato.`,
    `### Dados da empresa\n\n${facts.join('\n')}`,
    ...(faq.length ? [`### Perguntas frequentes\n\n${faq.map((f) => `- **${oneLine(f.q)}** ${oneLine(f.a)}`).join('\n')}`] : []),
    `## Produtos\n\n${produtos.length} linhas e ${variantes} variantes (estampas, cores e medidas), todas com código de referência.\n\n${produtos
      .map((c) => item(c.name, c.url, c.description))
      .join('\n')}\n${item('Todos os produtos', '/produtos/', 'visão geral das linhas')}`,
    `## Guias\n\nArtigos práticos para lojistas, montadores e consumidores.\n\n${guias.map((g) => item(g.title, g.url, g.description)).join('\n')}`,
    `## Empresa e contato\n\n${[
      item(`Sobre a ${site.brand}`, '/sobre/', `história e estrutura da empresa, fundada em ${site.foundedYear}`),
      item('Contato e orçamento', '/contato/', 'WhatsApp, telefone, e-mail, endereços e formulário de orçamento'),
      item(`Catálogo ${site.catalogYear}`, '/catalogo/', 'catálogo completo, com download em PDF'),
      item(`Catálogo ${site.catalogYear} em PDF`, site.catalogFile, 'todas as linhas, códigos e estampas em um arquivo'),
    ].join('\n')}`,
  ];

  return { text: `${blocks.join('\n\n')}\n`, links };
}
