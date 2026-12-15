import { z } from 'zod';

export const PlanSchema = z.object({
  planId: z.string(),
  planName: z.string(),
  price: z.number().positive(),
  currency: z.literal('CNY'),
  dataGb: z.number().nullable(),
  dataPeriod: z.enum(['monthly_reset', 'annual_total', 'lifetime_quota']),
  billingCycle: z.enum(['month', 'year', 'one_time']),
  isPrimaryMonthly: z.boolean(),
  note: z.string(),
  dataClassification: z.string(),
  sourceStatus: z.string(),
  verifiedAt: z.string().nullable()
});

export const ProviderSchema = z.object({
  rank: z.number().int().min(1).max(20),
  brandId: z.string(),
  slug: z.string(),
  brandName: z.string(),
  englishName: z.string().nullable(),
  englishNameStatus: z.string(),
  isSpecialFeatured: z.boolean(),
  treatmentTier: z.enum(['primary_featured', 'standard']),
  launchedYear: z.number().int().nullable(),
  lineTypeRaw: z.string(),
  lineCategory: z.string(),
  protocols: z.array(z.string()),
  minMonthlyPrice: z.number().positive(),
  officialWebsite: z.string().nullable(),
  officialWebsiteStatus: z.string(),
  affiliateUrl: z.url(),
  affiliateCode: z.string().nullable().optional(),
  affiliateStatus: z.string(),
  couponCode: z.string().nullable(),
  couponBenefit: z.string().nullable(),
  couponVerificationStatus: z.string(),
  couponStatusLabel: z.string().optional(),
  plansCountInCoreSnapshot: z.number().int().positive(),
  plans: z.array(PlanSchema).min(1),
  dataSource: z.string(),
  lastVerifiedAt: z.string(),
  unverifiedInfo: z.array(z.string()),
  conflicts: z.array(z.any()).optional()
});

export const ProvidersBundleSchema = z
  .object({
    schemaVersion: z.string(),
    providers: z.array(ProviderSchema).length(20)
  })
  .superRefine((val, ctx) => {
    const featured = val.providers.filter((p) => p.isSpecialFeatured);
    if (featured.length !== 1 || featured[0].brandId !== 'huanqiuti' || featured[0].rank !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Only huanqiuti at rank 1 may be special featured'
      });
    }
    const sy = val.providers.find((p) => p.brandId === 'shanyue');
    if (!sy || sy.rank !== 7 || sy.treatmentTier !== 'standard' || sy.isSpecialFeatured) {
      ctx.addIssue({
        code: 'custom',
        message: 'shanyue must stay fixed at rank 7 with standard treatment'
      });
    }
    const ranks = val.providers.map((p) => p.rank).sort((a, b) => a - b);
    for (let i = 0; i < 20; i++) {
      if (ranks[i] !== i + 1) {
        ctx.addIssue({ code: 'custom', message: 'Ranks must be continuous 1..20' });
      }
    }
  });

export const HuanqiutiTierSchema = z.object({
  tierIndex: z.number().int().min(1).max(12),
  planName: z.string().nullable(),
  planNameStatus: z.string().optional(),
  price: z.number().positive(),
  currency: z.literal('CNY'),
  dataGb: z.number().nullable(),
  quotaDisplay: z.string().optional(),
  quotaStatus: z.string().optional(),
  billingCycle: z.string().nullable(),
  dataPeriod: z.string().nullable().optional(),
  billingCycleDisplay: z.string().optional(),
  billingCycleStatus: z.string().optional(),
  overallTierStatus: z.string().optional(),
  conflictsAndPending: z.string().optional(),
  auditNote: z.string().optional()
});

export const Huanqiuti12Schema = z
  .object({
    brandId: z.literal('huanqiuti'),
    rank: z.literal(1),
    isSpecialFeatured: z.literal(true),
    couponCode: z.literal('HQ66'),
    affiliateUrl: z.url(),
    tiers: z.array(HuanqiutiTierSchema).length(12)
  })
  .superRefine((val, ctx) => {
    const t15 = val.tiers.find((t) => t.price === 15);
    const t99 = val.tiers.find((t) => t.price === 99);
    if (!t15 || t15.planName !== null || t15.dataGb !== null) {
      ctx.addIssue({ code: 'custom', message: 'Tier 15 must remain unverified/null' });
    }
    if (!t99 || t99.planName !== null || t99.dataGb !== null) {
      ctx.addIssue({ code: 'custom', message: 'Tier 99 must remain unverified/null' });
    }
  });

export const ShanyuePlanSchema = z.object({
  planId: z.string(),
  planName: z.string(),
  price: z.number().positive(),
  currency: z.literal('CNY'),
  dataGb: z.number().positive(),
  dataPeriod: z.string(),
  period: z.string(),
  billingCycleDisplay: z.string(),
  evidenceSources: z.object({
    userProvided: z.string(),
    historicalRecord: z.array(z.string())
  }).optional()
});

export const Shanyue6Schema = z.object({
  brandId: z.literal('shanyue'),
  fixedRank: z.literal(7),
  treatmentTier: z.literal('standard'),
  specialFeaturedAllowed: z.literal(false),
  couponCode: z.literal('shanyue'),
  affiliateUrl: z.literal('https://pps123.flashleapaff.com/#/?code=bXTk7wDp'),
  plans: z.array(ShanyuePlanSchema).length(6)
});

export const ArticlePlanningSchema = z.object({
  articleId: z.string(),
  orderIndex: z.number().int().min(1).max(200),
  categoryId: z.enum(['CAT-01', 'CAT-02', 'CAT-03', 'CAT-04', 'CAT-05', 'CAT-06', 'CAT-07', 'CAT-08']),
  categoryName: z.string(),
  routePrefix: z.string(),
  url: z.string(),
  slug: z.string(),
  title: z.string(),
  primaryKeywordId: z.string(),
  primaryKeyword: z.string(),
  secondaryKeywordIds: z.array(z.string()),
  secondaryKeywords: z.array(z.string()),
  relatedKeywordIds: z.array(z.string()),
  relatedKeywords: z.array(z.string()),
  keywordIds: z.array(z.string()).min(1),
  primarySearchIntent: z.string(),
  targetClusterIds: z.array(z.string()).min(1),
  brandScope: z.string(),
  userNeed: z.string(),
  contentValue: z.string(),
  contentPositioning: z.string(),
  differentiationAngle: z.string(),
  contentStatus: z.string()
});

export const KeywordLedgerItemSchema = z.object({
  keywordId: z.string(),
  keyword: z.string(),
  originPhase: z.string(),
  keywordType: z.string(),
  brandId: z.string().nullable(),
  topicClusterD5: z.string(),
  primaryIntent: z.string(),
  secondaryIntents: z.array(z.string()),
  historicalCoverage: z.string(),
  verificationStatus: z.string(),
  estimatedSearchVolume: z.null(),
  keywordDifficulty: z.null(),
  mappingStatus: z.enum(['assigned', 'unassigned']),
  primaryLandingArticleId: z.string().nullable(),
  roleInPrimaryArticle: z.enum(['primary', 'secondary']).nullable(),
  auxiliaryArticleIds: z.array(z.string()),
  unassignedReason: z.string().nullable()
});

export const FaqSchema = z.object({
  faqId: z.string(),
  topicGroup: z.string(),
  topicGroupLabel: z.string(),
  question: z.string(),
  shortAnswer: z.string(),
  relatedArticleId: z.string()
});

export const DiagramSchema = z.object({
  diagramId: z.string(),
  group: z.enum(['billing_math', 'clients_protocols', 'traffic_devices', 'rights_scenarios']),
  groupLabel: z.string(),
  title: z.string(),
  caption: z.string(),
  altText: z.string(),
  relatedArticleIds: z.array(z.string()).min(1)
});

export type Provider = z.infer<typeof ProviderSchema>;
export type Plan = z.infer<typeof PlanSchema>;
export type Huanqiuti12 = z.infer<typeof Huanqiuti12Schema>;
export type Shanyue6 = z.infer<typeof Shanyue6Schema>;
export type ArticlePlanning = z.infer<typeof ArticlePlanningSchema>;
export type KeywordLedgerItem = z.infer<typeof KeywordLedgerItemSchema>;
export type FaqItem = z.infer<typeof FaqSchema>;
export type DiagramItem = z.infer<typeof DiagramSchema>;

export const PublishedArticleRefSchema = z.object({
  label: z.string().min(1),
  url: z.string().min(1),
  note: z.string().optional()
});

export const PublishedArticleMetaSchema = z.object({
  articleId: z.string().regex(/^TJ-\d{3}$/),
  slug: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(30),
  primaryKeyword: z.string().min(1),
  secondaryKeywords: z.array(z.string()),
  batch: z.string().min(1),
  publishedAt: z.string(),
  updatedAt: z.string(),
  references: z.array(PublishedArticleRefSchema).min(2)
});

export type PublishedArticleRef = z.infer<typeof PublishedArticleRefSchema>;
export type PublishedArticleMeta = z.infer<typeof PublishedArticleMetaSchema>;
