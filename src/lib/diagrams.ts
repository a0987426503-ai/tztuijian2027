import type { DiagramItem } from './schemas';

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderDiagramSvg(item: DiagramItem): string {
  const safeTitle = escapeXml(item.title);
  const safeGroup = escapeXml(item.groupLabel);
  const id = escapeXml(item.diagramId);

  const palettes: Record<DiagramItem['group'], { accent: string; soft: string; step1: string; step2: string; step3: string; eq: string }> = {
    billing_math: {
      accent: '#0E5A6F',
      soft: '#E6F2F5',
      step1: '套餐实付价格与周期',
      step2: '扣除月末清零 + 节点倍率修正',
      step3: '真实可用单GB与回本月份',
      eq: '真实单GB = 实付 ÷ (标称GB ÷ 倍率 × 实际利用率)'
    },
    clients_protocols: {
      accent: '#156F4B',
      soft: '#EBF7F2',
      step1: '本地客户端 / TUN 接管层',
      step2: 'MRS / Rule Actions 分流引擎',
      step3: '1主 + 1备 Fallback 线路出口',
      eq: '国内直连(DIRECT) | 海外应用走主力 | 超时秒切备用'
    },
    traffic_devices: {
      accent: '#8A4F09',
      soft: '#FEF6E7',
      step1: '客户端实时连接进程仪表',
      step2: '隔离 Update / iCloud / 网盘大户',
      step3: '统一家庭出口与并发IP保护',
      eq: '桌面审计 ≠ 移动审计 · 面板并发IP与设备数独立核验'
    },
    rights_scenarios: {
      accent: '#C25E1A',
      soft: '#FDF1E8',
      step1: '购买凭证与节点运行日志抓取',
      step2: '订阅 URL ?token 脱敏隔离',
      step3: '对照 TOS 边界协商 / 热备止损',
      eq: '凭证留存 + 日志脱敏(REDACTED) + 场景网络隔离'
    }
  };

  const p = palettes[item.group];

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 250" width="760" height="250" role="img" aria-label="${escapeXml(item.altText)}">
  <title>${id} ${safeTitle}</title>
  <rect x="1" y="1" width="758" height="248" rx="12" fill="#FFFFFF" stroke="#E2DFD7" stroke-width="1.5"/>
  <rect x="1" y="1" width="758" height="44" rx="12" fill="${p.soft}"/>
  <text x="20" y="29" font-family="HarmonyOS Sans SC, PingFang SC, Microsoft YaHei, sans-serif" font-size="14" font-weight="700" fill="${p.accent}">[${id}] ${safeGroup}</text>
  <text x="740" y="29" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="12" fill="#5C6370">tizituijian2027.mom</text>

  <rect x="24" y="68" width="212" height="78" rx="8" fill="#F8F7F4" stroke="#C8C3B8" stroke-width="1.2"/>
  <text x="130" y="96" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#1B1D21">01 关键输入面</text>
  <text x="130" y="122" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#434852">${escapeXml(p.step1)}</text>

  <path d="M242 107 H266" stroke="${p.accent}" stroke-width="2.2" marker-end="none"/>
  <polygon points="266,102 276,107 266,112" fill="${p.accent}"/>

  <rect x="278" y="68" width="214" height="78" rx="8" fill="${p.soft}" stroke="${p.accent}" stroke-width="1.4"/>
  <text x="385" y="96" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="${p.accent}">02 核心判定与机制</text>
  <text x="385" y="122" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#1B1D21">${escapeXml(p.step2)}</text>

  <path d="M498 107 H522" stroke="${p.accent}" stroke-width="2.2"/>
  <polygon points="522,102 532,107 522,112" fill="${p.accent}"/>

  <rect x="534" y="68" width="202" height="78" rx="8" fill="#F8F7F4" stroke="#C8C3B8" stroke-width="1.2"/>
  <text x="635" y="96" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#1B1D21">03 买方可执行结果</text>
  <text x="635" y="122" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#434852">${escapeXml(p.step3)}</text>

  <rect x="24" y="168" width="712" height="58" rx="8" fill="#16181D"/>
  <text x="380" y="193" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">${safeTitle}</text>
  <text x="380" y="214" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" fill="#E6F2F5">${escapeXml(p.eq)}</text>
</svg>`;
}
