/**
 * TCMPage — 中医·四诊向导(基于 skills/tcm-four-diagnostics)
 * 4 步:望 → 闻 → 问 → 切
 * MVP:用 stepper 形式呈现表单,木色调装饰,完成后输出 mock 体质报告
 */
import { useState } from 'react';
import { ScrollContainer } from '../../components/ScrollContainer/ScrollContainer';
import { InkButton } from '../../components/InkButton/InkButton';

const STEPS = ['望诊', '闻诊', '问诊', '切诊'] as const;

type Step = 0 | 1 | 2 | 3;

const QUESTIONS_BY_STEP: Record<Step, { title: string; options: string[]; multi?: boolean }[]> = {
  0: [
    { title: '面色', options: ['红润', '苍白', '萎黄', '潮红', '晦暗'], multi: false },
    { title: '精神', options: ['充沛', '倦怠', '烦躁', '抑郁'], multi: false },
    { title: '舌色', options: ['淡红', '淡白', '红', '绛', '紫暗'], multi: false },
    { title: '舌苔', options: ['薄白', '白厚', '黄腻', '少苔', '无苔'], multi: false }
  ],
  1: [
    { title: '声音', options: ['洪亮', '低微', '嘶哑', '咳嗽重'], multi: false },
    { title: '气息', options: ['平稳', '气短', '气促', '叹息'], multi: false },
    { title: '口气', options: ['正常', '酸腐', '臭秽', '无味'], multi: false }
  ],
  2: [
    { title: '寒热', options: ['怕冷', '怕热', '寒热往来', '正常'], multi: false },
    { title: '汗出', options: ['正常', '自汗', '盗汗', '无汗'], multi: true },
    { title: '睡眠', options: ['安眠', '难入睡', '易醒', '多梦'], multi: false },
    { title: '情志', options: ['舒畅', '易怒', '忧郁', '焦虑'], multi: false }
  ],
  3: [
    { title: '脉象', options: ['平和', '浮', '沉', '迟', '数', '细', '弦', '滑'], multi: true },
    { title: '腹部', options: ['柔软', '胀满', '冷感', '喜按'], multi: false }
  ]
};

interface Answers {
  [stepIdx: number]: { [question: string]: string[] };
}

export function TCMPage() {
  const [step, setStep] = useState<Step>(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [done, setDone] = useState(false);

  function toggle(q: string, opt: string, multi?: boolean) {
    setAnswers((prev) => {
      const cur = prev[step] || {};
      const list = cur[q] || [];
      const next = multi
        ? list.includes(opt) ? list.filter((x) => x !== opt) : [...list, opt]
        : [opt];
      return { ...prev, [step]: { ...cur, [q]: next } };
    });
  }

  function next() {
    if (step < 3) setStep((step + 1) as Step);
    else setDone(true);
  }

  function reset() {
    setStep(0);
    setAnswers({});
    setDone(false);
  }

  return (
    <div className="h-full p-4 overflow-y-auto">
      <ScrollContainer title="中医·四诊 · 五行体质初探" className="max-w-4xl mx-auto min-h-[640px]">
        {/* 步骤条 */}
        <div className="flex items-center justify-between mb-6">
          {STEPS.map((s, i) => (
            <div key={s} className="flex-1 flex items-center">
              <div className="flex flex-col items-center">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center font-kai transition-all"
                  style={{
                    background: i < step || (done && i <= step) ? 'var(--color-secondary)' : i === step ? 'var(--color-primary)' : 'transparent',
                    color: i <= step || done ? 'var(--color-surface)' : 'var(--text-muted)',
                    border: i <= step || done ? 'none' : '1px solid var(--color-bronze)',
                    boxShadow: i === step ? '0 0 12px var(--color-primary)' : 'none'
                  }}
                >
                  {i + 1}
                </div>
                <span className="mt-1 font-kai text-sm" style={{ color: 'var(--text-soft)' }}>
                  {s}
                </span>
              </div>
              {i < STEPS.length - 1 && (
                <div
                  className="flex-1 h-px mx-2"
                  style={{
                    background: i < step ? 'var(--color-secondary)' : 'color-mix(in srgb, var(--color-bronze) 35%, transparent)'
                  }}
                />
              )}
            </div>
          ))}
        </div>

        {done ? (
          <Report answers={answers} onReset={reset} />
        ) : (
          <>
            {/* 当前步骤问题列表 */}
            <div className="space-y-5">
              {QUESTIONS_BY_STEP[step].map((q) => (
                <div key={q.title}>
                  <div className="flex items-baseline gap-2 mb-2">
                    <h3 className="font-kai text-lg" style={{ color: 'var(--text-strong)' }}>
                      {q.title}
                    </h3>
                    <span className="font-song text-xs" style={{ color: 'var(--text-muted)' }}>
                      {q.multi ? '可多选' : '单选'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {q.options.map((opt) => {
                      const selected = (answers[step]?.[q.title] || []).includes(opt);
                      return (
                        <button
                          key={opt}
                          onClick={() => toggle(q.title, opt, q.multi)}
                          className="px-4 py-1.5 rounded-sm font-kai text-sm transition-all"
                          style={{
                            background: selected ? 'var(--color-secondary)' : 'transparent',
                            color: selected ? 'var(--color-surface)' : 'var(--text-strong)',
                            border: `1px solid ${selected ? 'var(--color-secondary)' : 'var(--color-bronze)'}`
                          }}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* 导航 */}
            <div className="mt-8 flex items-center justify-between">
              <InkButton
                variant="ghost"
                onClick={() => setStep((Math.max(0, step - 1)) as Step)}
                disabled={step === 0}
              >
                上一步
              </InkButton>
              <span className="font-song text-xs" style={{ color: 'var(--text-muted)' }}>
                第 {step + 1} / 4 步
              </span>
              <InkButton variant="seal" onClick={next}>
                {step < 3 ? '下一步' : '出具体质报告'}
              </InkButton>
            </div>
          </>
        )}
      </ScrollContainer>
    </div>
  );
}

function Report({ answers, onReset }: { answers: Answers; onReset: () => void }) {
  // 简易体质判定(基于所选选项的频次,mock)
  const allOpts = Object.values(answers)
    .flatMap((q) => Object.values(q))
    .flat() as string[];
  const woodScore = allOpts.filter((o) => ['青绿', '易怒', '弦', '抑郁'].includes(o)).length;
  const fireScore = allOpts.filter((o) => ['红', '潮红', '怕热', '盗汗'].includes(o)).length;
  const earthScore = allOpts.filter((o) => ['萎黄', '倦怠', '胀满', '喜按'].includes(o)).length;
  const metalScore = allOpts.filter((o) => ['苍白', '怕冷', '气短', '细'].includes(o)).length;
  const waterScore = allOpts.filter((o) => ['晦暗', '沉', '寒', '紫暗'].includes(o)).length;
  const scores = [
    { name: '木型 · 肝', score: woodScore, color: 'var(--wuxing-wood)', advice: '宜疏肝理气,少熬夜,多食酸甘。' },
    { name: '火型 · 心', score: fireScore, color: 'var(--wuxing-fire)', advice: '宜清心降火,静坐冥想,少辛辣。' },
    { name: '土型 · 脾', score: earthScore, color: 'var(--wuxing-earth)', advice: '宜健脾化湿,饮食有节,多黄色食物。' },
    { name: '金型 · 肺', score: metalScore, color: 'var(--wuxing-metal)', advice: '宜润肺固表,避风寒,多白色食物。' },
    { name: '水型 · 肾', score: waterScore, color: 'var(--wuxing-water)', advice: '宜补肾固本,节欲保精,多黑色食物。' }
  ].sort((a, b) => b.score - a.score);

  const primary = scores[0];

  return (
    <div>
      <div className="text-center mb-6">
        <div
          className="inline-block w-16 h-16 mx-auto rounded-full flex items-center justify-center font-kai text-2xl mb-3"
          style={{
            background: primary.color,
            color: 'var(--color-surface)',
            boxShadow: `0 0 24px ${primary.color}`
          }}
        >
          {primary.name.charAt(0)}
        </div>
        <h2 className="font-kai text-2xl mb-1" style={{ color: 'var(--text-strong)' }}>
          五行禀赋 · {primary.name}
        </h2>
        <p className="font-song text-sm" style={{ color: 'var(--text-muted)' }}>
          据《黄帝内经》五形人理论推演,仅供参考
        </p>
      </div>

      {/* 五行雷达(简易柱状) */}
      <div className="grid grid-cols-5 gap-2 mb-6">
        {scores.map((s) => (
          <div key={s.name} className="text-center">
            <div
              className="h-32 rounded-sm flex flex-col justify-end items-center pt-2 pb-1 transition-all"
              style={{
                background: `linear-gradient(180deg, transparent 0%, ${s.color}40 100%)`,
                border: '1px solid var(--color-bronze)'
              }}
            >
              <div
                className="w-3/4 rounded-sm transition-all"
                style={{
                  height: `${Math.max(8, s.score * 18)}px`,
                  background: s.color
                }}
              />
            </div>
            <div className="font-kai text-xs mt-1" style={{ color: 'var(--text-strong)' }}>
              {s.name}
            </div>
            <div className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
              {s.score}
            </div>
          </div>
        ))}
      </div>

      {/* 调理建议 */}
      <div
        className="p-4 rounded-sm"
        style={{
          background: 'color-mix(in srgb, var(--color-paper) 50%, white 50%)',
          border: '1px solid var(--color-bronze)'
        }}
      >
        <h3 className="font-kai text-lg mb-2" style={{ color: 'var(--text-strong)' }}>
          🪷 调理建议
        </h3>
        <p className="font-song leading-loose" style={{ color: 'var(--text-soft)' }}>
          {primary.advice}
          <br />
          时令茶饮可饮<strong style={{ color: 'var(--color-primary)' }}>{primary.name.split('·')[0]}行茶</strong>,
          起居顺应五行生克,以养平和之气。
        </p>
      </div>

      <div className="mt-6 text-center">
        <InkButton variant="ghost" onClick={onReset}>重新问诊</InkButton>
      </div>
    </div>
  );
}