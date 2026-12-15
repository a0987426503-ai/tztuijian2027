import { z } from 'zod';
import rawProviders from '../data/core/providers.json';
import rawHuanqiuti from '../data/core/huanqiuti-12-plans.json';
import rawShanyue from '../data/core/shanyue-6-plans.json';
import rawArticles from '../data/articles/planning-registry.json';
import rawKeywords from '../data/keywords/mapping-651.json';
import rawFaqs from '../data/faqs/faqs-160.json';
import rawDiagrams from '../data/diagrams/diagrams-24.json';
import {
  ProvidersBundleSchema,
  Huanqiuti12Schema,
  Shanyue6Schema,
  ArticlePlanningSchema,
  KeywordLedgerItemSchema,
  FaqSchema,
  DiagramSchema,
  type Provider,
  type Huanqiuti12,
  type Shanyue6,
  type ArticlePlanning,
  type KeywordLedgerItem,
  type FaqItem,
  type DiagramItem
} from './schemas';

const providersBundle = ProvidersBundleSchema.parse(rawProviders);
const huanqiuti12Data: Huanqiuti12 = Huanqiuti12Schema.parse(rawHuanqiuti);
const shanyue6Data: Shanyue6 = Shanyue6Schema.parse(rawShanyue);
const articlesList: ArticlePlanning[] = z.array(ArticlePlanningSchema).length(200).parse(rawArticles);
const keywords651List: KeywordLedgerItem[] = z.array(KeywordLedgerItemSchema).length(651).parse(rawKeywords.keywords651);
const faqs160List: FaqItem[] = z.array(FaqSchema).length(160).parse(rawFaqs);
const diagrams24List: DiagramItem[] = z.array(DiagramSchema).length(24).parse(rawDiagrams);

export function getProviders(): Provider[] {
  return [...providersBundle.providers].sort((a, b) => a.rank - b.rank);
}

export function getProviderById(brandId: string): Provider | undefined {
  return providersBundle.providers.find((p) => p.brandId === brandId);
}

export function getHuanqiuti12Plans(): Huanqiuti12 {
  return huanqiuti12Data;
}

export function getShanyue6Plans(): Shanyue6 {
  return shanyue6Data;
}

export function getAllArticles(): ArticlePlanning[] {
  return articlesList;
}

export function getArticleById(articleId: string): ArticlePlanning | undefined {
  return articlesList.find((a) => a.articleId === articleId);
}

export function getArticlesByRoutePrefix(routePrefix: string): ArticlePlanning[] {
  return articlesList.filter((a) => a.routePrefix === routePrefix);
}

export function getArticlesForBrand(brandId: string): ArticlePlanning[] {
  return articlesList.filter((a) => a.brandScope.split(',').includes(brandId));
}

export function getKeywordsLedger(): KeywordLedgerItem[] {
  return keywords651List;
}

export function getKeywordStats() {
  return rawKeywords;
}

export function getAllFaqs(): FaqItem[] {
  return faqs160List;
}

export function getAllDiagrams(): DiagramItem[] {
  return diagrams24List;
}

export function formatPeriodLabel(period: string): string {
  switch (period) {
    case 'monthly_reset':
      return '按月重置';
    case 'annual_total':
      return '整年总量(谨慎)';
    case 'lifetime_quota':
      return '一次性不限时';
    default:
      return '待核实周期';
  }
}

export function formatCycleLabel(cycle: string | null): string {
  switch (cycle) {
    case 'month':
      return '月付';
    case 'year':
      return '年付';
    case 'one_time':
      return '按量不限时';
    default:
      return '待核实周期';
  }
}
