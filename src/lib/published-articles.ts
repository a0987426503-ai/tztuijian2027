import { getArticleById } from './data';
import { PublishedArticleMetaSchema, type PublishedArticleMeta } from './schemas';
import { renderMarkdown, splitJsonFrontmatter, type TocItem } from './markdown';

export interface PublishedArticle extends PublishedArticleMeta {
  bodyMarkdown: string;
  bodyHtml: string;
  toc: TocItem[];
  plainText: string;
  charCount: number;
  readingMinutes: number;
}

const rawModules = import.meta.glob('../data/articles/published/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

const publishedMap = new Map<string, PublishedArticle>();

for (const [filePath, rawContent] of Object.entries(rawModules)) {
  const { meta: rawMeta, body } = splitJsonFrontmatter(rawContent);
  const meta = PublishedArticleMetaSchema.parse(rawMeta);
  const plan = getArticleById(meta.articleId);
  if (!plan) {
    throw new Error(`Published article ${meta.articleId} (${filePath}) does not exist in planning-registry.json`);
  }
  if (plan.slug !== meta.slug) {
    throw new Error(`Published article ${meta.articleId} slug mismatch: expected "${plan.slug}", got "${meta.slug}"`);
  }
  if (plan.primaryKeyword !== meta.primaryKeyword) {
    throw new Error(
      `Published article ${meta.articleId} primaryKeyword mismatch: expected "${plan.primaryKeyword}", got "${meta.primaryKeyword}"`
    );
  }

  const rendered = renderMarkdown(body);
  if (rendered.charCount < 1000) {
    throw new Error(
      `Published article ${meta.articleId} body too thin (${rendered.charCount} chars). Minimum depth requirement not met.`
    );
  }

  publishedMap.set(meta.articleId, {
    ...meta,
    bodyMarkdown: body,
    bodyHtml: rendered.html,
    toc: rendered.toc,
    plainText: rendered.plainText,
    charCount: rendered.charCount,
    readingMinutes: rendered.readingMinutes
  });
}

export function getPublishedArticleById(articleId: string): PublishedArticle | undefined {
  return publishedMap.get(articleId);
}

export function getAllPublishedArticles(): PublishedArticle[] {
  return [...publishedMap.values()].sort((a, b) => a.articleId.localeCompare(b.articleId));
}
