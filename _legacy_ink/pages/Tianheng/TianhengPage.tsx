/**
 * TianhengPage — 天衡术·算卦(基于 skills/daily-dao-magic)
 * MVP 用 mock 数据,展示 4 大术数排盘样式:
 *   奇门遁甲 · 大六壬 · 紫微斗数 · 七政四余
 */
import { useMemo, useState } from 'react';
import { ScrollContainer } from '../../components/ScrollContainer/ScrollContainer';
import { InkButton } from '../../components/InkButton/InkButton';

interface PlateData {
  question: string;
  date: string;
  qimen: QimenPlate;
  liuren: LiurenPlate;
  zwds: ZwdsPlate;
  qizheng: QizhengPlate;
  summary: string;
}

interface QimenPlate {
  dun: '阳遁' | '阴遁';
  yuan: '上元' | '中元' | '下元';
  jieQi: string;
  ganZhi: string;
  jiXiong: { east: string; south: string; west: string; north: string; center: string };
  auspicious: string[];
  inauspicious: string[];
}

interface LiurenPlate {
  yueJiang: string;
  siKe: [string, string, string, string];
  sanChuan: [string, string, string];
  tianJiang: string[];
}

interface ZwdsPlate {
  mingGong: string;
  wuXingJu: string;
  ziWei: string;
  mainStars: { name: string; gong: string; siHua?: string }[];
}

interface QizhengPlate {
  sun: string;
  moon: string;
  planets: { name: string; position: string; retro?: boolean }[];
  zodiac: string;
}

function generatePlate(question: string): PlateData {
  const seed = question.length + Date.now() % 100;
  const pick = <T,>(arr: T[]): T => arr[seed % arr.length];
  return {
    question,
    date: new Date().toLocaleString('zh-CN', { hour12: false }),
    qimen: {
      dun: pick(['阳遁', '阴遁'] as const),
      yuan: pick(['上元', '中元', '下元'] as const),
      jieQi: pick(['春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋']),
      ganZhi: pick(['甲辰', '乙巳', '丙午', '丁未', '戊申', '己酉', '庚戌', '辛亥']),
      jiXiong: {
        east: pick(['大吉', '小吉', '平']),
        south: pick(['大凶', '中平', '小吉']),
        west: pick(['中平', '大吉', '小凶']),
        north: pick(['小凶', '大吉', '平']),
        center: pick(['大吉', '中平'])
      },
      auspicious: ['生门(艮)', '开门(乾)', '休门(坎)'],
      inauspicious: ['死门(坤)', '惊门(震)', '伤门(兑)']
    },
    liuren: {
      yueJiang: pick(['贵人', '腾蛇', '朱雀', '六合', '勾陈', '青龙', '天空', '白虎', '太常', '玄武', '太阴', '天后']),
      siKe: ['日阳', '辰阴', '寅阳', '戌阴'],
      sanChuan: ['初传·青龙', '中传·六合', '末传·太阴'],
      tianJiang: ['青龙', '朱雀', '勾陈', '腾蛇', '白虎', '玄武']
    },
    zwds: {
      mingGong: pick(['寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥', '子', '丑']),
      wuXingJu: pick(['木三局', '火六局', '土五局', '金四局', '水二局']),
      ziWei: pick(['紫微', '天府', '太阳', '武曲', '天同', '廉贞']),
      mainStars: [
        { name: '紫微', gong: '寅', siHua: '化权' },
        { name: '天机', gong: '卯' },
        { name: '太阳', gong: '巳', siHua: '化禄' },
        { name: '武曲', gong: '申' },
        { name: '天同', gong: '子', siHua: '化科' },
        { name: '廉贞', gong: '午' }
      ]
    },
    qizheng: {
      sun: '在卯宫',
      moon: pick(['在亥宫', '在子宫', '在寅宫']),
      planets: [
        { name: '水星', position: '在申宫', retro: Math.random() > 0.5 },
        { name: '金星', position: '在巳宫' },
        { name: '火星', position: '在午宫' },
        { name: '木星', position: '在寅宫' },
        { name: '土星', position: '在戌宫' }
      ],
      zodiac: pick(['白羊', '金牛', '双子', '巨蟹', '狮子', '处女', '天秤', '天蝎', '射手', '摩羯', '水瓶', '双鱼'])
    },
    summary: '奇门合局,大利于西北;紫微化权主事,贵人相助;唯七政木星入庙,长计可图。月将贵人,日辰有气,所言之事可顺势而发。'
  };
}

export function TianhengPage() {
  const [plate, setPlate] = useState<PlateData | null>(null);
  const [question, setQuestion] = useState('');

  const computed = useMemo(() => (plate ? plate : null), [plate]);

  function cast() {
    if (!question.trim()) return;
    setPlate(generatePlate(question.trim()));
  }

  return (
    <div className="h-full p-4 overflow-y-auto">
      <ScrollContainer title="天衡术 · 四大排盘" className="max-w-5xl mx-auto min-h-[640px]">
        {/* 顶部:问询输入 */}
        <div className="flex items-center gap-3 mb-6">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && cast()}
            placeholder="哥哥欲问何事?如:今日出门方位 / 近期合作 / 健康…"
            className="flex-1 bg-transparent border-b outline-none font-kai text-base py-2"
            style={{
              color: 'var(--text-strong)',
              borderBottom: '1px solid var(--color-bronze)'
            }}
          />
          <InkButton variant="seal" onClick={cast}>起 卦</InkButton>
        </div>

        {!computed ? (
          <div className="text-center py-16">
            <div className="text-7xl mb-4 opacity-60">☯</div>
            <p className="font-kai text-lg" style={{ color: 'var(--text-soft)' }}>
              哥哥说出一事,七七为哥哥起一卦
            </p>
            <p className="font-song text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
              奇门遁甲 · 大六壬 · 紫微斗数 · 七政四余
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="text-center font-song text-sm" style={{ color: 'var(--text-muted)' }}>
              {computed.date}
            </div>

            {/* 奇门遁甲 */}
            <Section title="🏯 奇门遁甲" subtitle={`${computed.qimen.dun} · ${computed.qimen.yuan} · ${computed.qimen.jieQi}`}>
              <div className="grid grid-cols-5 gap-2 mb-3">
                {(['east', 'south', 'center', 'west', 'north'] as const).map((dir) => (
                  <div
                    key={dir}
                    className="text-center py-3 rounded-sm"
                    style={{
                      background: computed.qimen.jiXiong[dir].includes('大吉') ? 'color-mix(in srgb, var(--color-secondary) 25%, transparent)' :
                        computed.qimen.jiXiong[dir].includes('大凶') ? 'color-mix(in srgb, var(--color-primary) 25%, transparent)' :
                        'transparent',
                      border: '1px solid var(--color-bronze)'
                    }}
                  >
                    <div className="font-song text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
                      {dir === 'east' ? '东' : dir === 'south' ? '南' : dir === 'west' ? '西' : dir === 'north' ? '北' : '中'}
                    </div>
                    <div className="font-kai text-sm" style={{ color: 'var(--text-strong)' }}>
                      {computed.qimen.jiXiong[dir]}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-4 text-xs font-song" style={{ color: 'var(--text-soft)' }}>
                <span>吉: {computed.qimen.auspicious.join('、')}</span>
                <span style={{ color: 'var(--color-primary)' }}>凶: {computed.qimen.inauspicious.join('、')}</span>
              </div>
            </Section>

            {/* 大六壬 */}
            <Section title="🔮 大六壬" subtitle={`月将 ${computed.liuren.yueJiang}`}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="font-song text-xs mb-1" style={{ color: 'var(--text-muted)' }}>四课</div>
                  <div className="flex gap-1">
                    {computed.liuren.siKe.map((k, i) => (
                      <div key={i} className="flex-1 text-center py-2 font-kai text-sm rounded-sm"
                        style={{ background: 'var(--color-paper)', border: '1px solid var(--color-bronze)' }}>
                        {k}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-song text-xs mb-1" style={{ color: 'var(--text-muted)' }}>三传</div>
                  <div className="space-y-1">
                    {computed.liuren.sanChuan.map((c, i) => (
                      <div key={i} className="py-1.5 px-2 font-kai text-sm rounded-sm"
                        style={{ background: 'var(--color-paper)', border: '1px solid var(--color-bronze)' }}>
                        {c}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Section>

            {/* 紫微斗数 */}
            <Section title="✨ 紫微斗数" subtitle={`命宫 ${computed.zwds.mingGong} · ${computed.zwds.wuXingJu}`}>
              <div className="space-y-1.5">
                {computed.zwds.mainStars.map((s) => (
                  <div key={s.name} className="flex items-center gap-3 text-sm">
                    <span className="font-kai w-12" style={{ color: 'var(--text-strong)' }}>{s.name}</span>
                    <span className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>在 {s.gong} 宫</span>
                    {s.siHua && (
                      <span className="font-kai text-xs px-1.5 py-0.5 rounded-sm"
                        style={{ background: 'var(--color-accent)', color: 'var(--color-ink)' }}>
                        {s.siHua}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </Section>

            {/* 七政四余 */}
            <Section title="🌌 七政四余" subtitle={`日躔 ${computed.qizheng.zodiac}宫`}>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Row label="日" value={computed.qizheng.sun} />
                <Row label="月" value={computed.qizheng.moon} />
                {computed.qizheng.planets.map((p) => (
                  <Row key={p.name} label={p.name} value={p.position + (p.retro ? ' (逆)' : '')} />
                ))}
              </div>
            </Section>

            {/* 综合解读 */}
            <div
              className="p-4 rounded-sm"
              style={{
                background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-paper) 60%, white 40%) 0%, var(--color-paper) 100%)',
                border: '1px solid var(--color-bronze)'
              }}
            >
              <div className="font-kai text-sm mb-2" style={{ color: 'var(--color-primary)' }}>
                ☯ 七七解读
              </div>
              <p className="font-song leading-loose" style={{ color: 'var(--text-strong)' }}>
                {computed.summary}
              </p>
            </div>

            <div className="text-center">
              <InkButton variant="ghost" onClick={() => setPlate(null)}>再起一卦</InkButton>
            </div>
          </div>
        )}
      </ScrollContainer>
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div
      className="p-4 rounded-sm"
      style={{
        background: 'var(--color-paper)',
        boxShadow: 'var(--shadow-paper)',
        border: '1px solid color-mix(in srgb, var(--color-bronze) 25%, transparent)'
      }}
    >
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="font-kai text-lg" style={{ color: 'var(--text-strong)' }}>{title}</h3>
        {subtitle && <span className="font-song text-xs" style={{ color: 'var(--text-muted)' }}>{subtitle}</span>}
      </div>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 py-1.5 px-3 rounded-sm"
      style={{ background: 'transparent', border: '1px dashed color-mix(in srgb, var(--color-bronze) 30%, transparent)' }}>
      <span className="font-kai text-xs" style={{ color: 'var(--text-muted)', width: 32 }}>{label}</span>
      <span className="font-song text-sm" style={{ color: 'var(--text-strong)' }}>{value}</span>
    </div>
  );
}