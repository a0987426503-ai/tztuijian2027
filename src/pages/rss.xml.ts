import type { APIRoute } from 'astro';
import { getAllArticles } from '../lib/data';
import { getPublishedArticleById } from '../lib/published-articles';

function escapeXml(str: string): string {
  return str.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export const GET: APIRoute = () => {
  const site = 'https://tizituijian2027.mom';
  const items = getAllArticles().slice(0, 50).map((a) => {
    const pub = getPublishedArticleById(a.articleId);
    return `
    <item>
      <title>${escapeXml(pub ? pub.title : a.title)}</title>
      <link>${site}${a.url}</link>
      <guid>${site}${a.url}</guid>
      <description>${escapeXml(pub ? pub.summary : a.userNeed)}</description>
      <pubDate>Fri, 11 Dec 2026 12:00:00 +0800</pubDate>
    </item>`;
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>梯子推荐2027 — 选型指南与消费维权更新</title>
    <link>${site}/</link>
    <description>2027核心20家机场定价核查、单GB算价、客户端实操与退款风控专题。</description>
    <language>zh-CN</language>${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' }
  });
};
