import type { APIRoute } from 'astro';
import { getAllArticles, getProviders, getAllFaqs, getAllDiagrams } from '../lib/data';
import { getPublishedArticleById } from '../lib/published-articles';

export const GET: APIRoute = () => {
  const articles = getAllArticles().map((a) => {
    const pub = getPublishedArticleById(a.articleId);
    return {
      type: 'article',
      id: a.articleId,
      title: pub ? pub.title : a.title,
      url: a.url,
      categoryLabel: a.categoryName,
      keywords: [a.primaryKeyword, ...a.secondaryKeywords],
      summary: pub ? pub.summary : a.userNeed
    };
  });

  const providers = getProviders().map((p) => ({
    type: 'provider',
    id: `PRV-${String(p.rank).padStart(2, '0')}`,
    title: `#${p.rank} ${p.brandName}${p.englishName ? ` (${p.englishName})` : ''}`,
    url: `/providers/${p.brandId}/`,
    categoryLabel: '核心20家服务商档案',
    keywords: [p.brandName, p.couponCode ?? '', p.lineTypeRaw, ...p.protocols].filter(Boolean),
    summary: `月付 ¥${p.minMonthlyPrice} 起 · 收录 ${p.plansCountInCoreSnapshot} 档快照套餐`
  }));

  const faqs = getAllFaqs().map((f) => ({
    type: 'faq',
    id: f.faqId,
    title: f.question,
    url: '/faq/',
    categoryLabel: `160问 · ${f.topicGroupLabel}`,
    keywords: [f.topicGroupLabel],
    summary: f.shortAnswer
  }));

  const diagrams = getAllDiagrams().map((d) => ({
    type: 'diagram',
    id: d.diagramId,
    title: d.title,
    url: '/diagrams/',
    categoryLabel: `原理图解 · ${d.groupLabel}`,
    keywords: [d.groupLabel],
    summary: d.caption
  }));

  return new Response(
    JSON.stringify({
      generatedAt: '2026-12-11',
      total: articles.length + providers.length + faqs.length + diagrams.length,
      items: [...providers, ...articles, ...faqs, ...diagrams]
    }),
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      }
    }
  );
};
