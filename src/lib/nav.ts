export interface NavDropdownItem {
  label: string;
  href: string;
  desc?: string;
}

export interface PrimaryNavItem {
  label: string;
  href: string;
  children?: NavDropdownItem[];
}

export interface PillarMeta {
  categoryId: string;
  name: string;
  shortName: string;
  path: string;
  description: string;
}

/** 绝对禁止在导航、URL或页脚出现 C1-C6、KB-8 等编号标签 */
export const PRIMARY_NAV: PrimaryNavItem[] = [
  {
    label: '选型榜单',
    href: '/rankings/'
  },
  {
    label: '服务商库',
    href: '/providers/',
    children: [
      { label: '核心20家服务商名录', href: '/providers/', desc: '按第1至20位权威顺位查阅全部公开档案' },
      { label: '环球梯（#1 首席主推专栏）', href: '/huanqiuti/', desc: '12档动态价位核对、HQ66与待核实边界声明' },
      { label: '套餐对比工作台', href: '/compare/', desc: '10组同价位/同计费方式并排比选' }
    ]
  },
  {
    label: '算价与优惠',
    href: '/calculator/',
    children: [
      { label: '单GB真实成本算价器', href: '/calculator/', desc: '纳入节点倍率、浪费损耗与月年付回本周期' },
      { label: '优惠码与无码直购账本', href: '/deals/', desc: '2027核销规则与透明无码品牌排查' },
      { label: '买前选型与计费机制指南', href: '/decisions/', desc: '整年总量防坑、重置日及1+1容灾攻略' }
    ]
  },
  {
    label: '专题百科',
    href: '/topics/',
    children: [
      { label: '八大专栏与17聚类全景图', href: '/topics/', desc: '200篇全站指南一站式索引' },
      { label: '活跃客户端部署手册', href: '/clients/', desc: 'Clash Verge Rev / v2rayN / Shadowrocket / sing-box' },
      { label: '协议与3分钟症状排障', href: '/diagnostics/', desc: 'IEPL/VLESS解析与常见报错救急卡片' },
      { label: '流量偷跑审计与并发IP', href: '/audits/', desc: '桌面vs移动审计拆篇及多端并发控制' },
      { label: '退款维权与消费者风控', href: '/rights/', desc: 'TOS边界、脱敏工单模板与通用避坑自检' },
      { label: '六大垂直人群专项架构', href: '/scenarios/', desc: '跨境电商/外贸、校园留学、远程开发、客厅主机' }
    ]
  },
  {
    label: '问答与图解',
    href: '/faq/',
    children: [
      { label: '160问高频实操精解', href: '/faq/', desc: '按选型、计费、排障与售后维权直答' },
      { label: '24张买方机制原理解析图', href: '/diagrams/', desc: '计费模型、多端拦截与分流架构图解' },
      { label: '评测口径与中立披露', href: '/methodology/', desc: '第1名主推与第7名平权标准说明书' }
    ]
  }
];

export const PILLAR_METADATA: PillarMeta[] = [
  {
    categoryId: 'CAT-01',
    name: '选型决策与计费机制',
    shortName: '选型与算价',
    path: '/decisions/',
    description: '总榜分级口径、单GB真实成本公式、按月重置与整年总量防坑、1主1备容灾配置。'
  },
  {
    categoryId: 'CAT-02',
    name: '环球梯（#1 主推）动态档案',
    shortName: '环球梯专栏',
    path: '/huanqiuti/',
    description: '全站唯一主推服务商专题：覆盖12档官网价位、HQ66优惠及公开待核实口径说明。'
  },
  {
    categoryId: 'CAT-03',
    name: '闪跃与其余19家评测横评',
    shortName: '服务商评测',
    path: '/providers/guides/',
    description: '含第7名闪跃6档平等评测、其余18家定价与售后剖析、6家不限时按量包及10组PK。'
  },
  {
    categoryId: 'CAT-04',
    name: '活跃客户端与实战配置',
    shortName: '客户端部署',
    path: '/clients/',
    description: '聚焦2027持续维护端，淘汰停更旧软件，落地MRS、Rule Actions与防订阅泄露转换。'
  },
  {
    categoryId: 'CAT-05',
    name: '传输协议与症状排障卡片',
    shortName: '协议与排障',
    path: '/diagnostics/',
    description: 'IEPL/BGP/Reality机制剖析与19张“报错表象 → 3步定位 → 根因恢复”应急卡片。'
  },
  {
    categoryId: 'CAT-06',
    name: '流量审计与多设备并发',
    shortName: '审计与并发',
    path: '/audits/',
    description: '拆篇解决桌面更新/网盘 vs 手机iCloud偷跑、面板虚高核对及局域网/5G并发IP管理。'
  },
  {
    categoryId: 'CAT-07',
    name: '退款维权与消费者风控',
    shortName: '退款与风控',
    path: '/rights/',
    description: 'TOS边界、3天/5%阈值、脱敏工单模板与非点名式通用运营高危自检指南。'
  },
  {
    categoryId: 'CAT-08',
    name: '六大垂直人群场景指南',
    shortName: '垂直场景',
    path: '/scenarios/',
    description: '严格拆开跨境电商防关联与外贸ERP共存、校园802.1X、远程开发、客厅主机与AI创作。'
  }
];

export const FOOTER_NAV_LINKS = [
  { label: '2027选型总榜', href: '/rankings/' },
  { label: '20家服务商档案', href: '/providers/' },
  { label: '单GB算价器', href: '/calculator/' },
  { label: '优惠码总表', href: '/deals/' },
  { label: '八大专题目录', href: '/topics/' },
  { label: '160问高频精解', href: '/faq/' },
  { label: '24张机制图解', href: '/diagrams/' }
];

export const FOOTER_GOVERNANCE_LINKS = [
  { label: '评测口径与商业披露', href: '/methodology/' },
  { label: '数据修订与待核实台账', href: '/changelog/' },
  { label: '使用条款与免责声明', href: '/disclaimer/' },
  { label: '全站检索工具', href: '/search/' }
];
