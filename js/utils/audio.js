/**
 * 音效合成器（Web Audio API，零音频文件）。
 *
 * 全部音效用振荡器/噪声即时合成，避免引入音频资源：
 *   - playTear()        撕开卡包的「纸张撕裂」声
 *   - playReveal()      单张卡翻出的轻响
 *   - playRareFanfare() UR/SP/AKIE 专属上升琶音（稀有度越高音越多、越亮）
 *
 * 注意浏览器自动播放策略：AudioContext 必须在用户手势（点击）里创建/恢复，
 * 因此这些函数都应在点击事件中调用。
 */
let ctx = null;

function ensureCtx() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** 单个音符 */
function tone(freq, opts = {}) {
  const c = ensureCtx();
  if (!c) return;
  const { start = 0, dur = 0.3, type = 'sine', gain = 0.2, attack = 0.01 } = opts;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + attack + dur + 0.05);
}

/** 噪声爆破（带高通滤波，模拟纸张/箔片撕裂） */
function noiseBurst(start = 0, dur = 0.2, gain = 0.3, hp = 800) {
  const c = ensureCtx();
  if (!c) return;
  const t0 = c.currentTime + start;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f);
  f.connect(g);
  g.connect(c.destination);
  src.start(t0);
}

/** 撕开卡包 */
export function playTear() {
  noiseBurst(0, 0.16, 0.3, 1200);
  noiseBurst(0.06, 0.12, 0.25, 600);
  tone(180, { start: 0.02, dur: 0.08, type: 'square', gain: 0.06 });
}

/** 单张卡翻出 */
export function playReveal() {
  tone(660, { start: 0, dur: 0.1, type: 'triangle', gain: 0.12 });
}

/** UR/SP/AKIE 专属特效音（上升琶音 + 高音泛音） */
export function playRareFanfare(rarity) {
  const tier = rarity === 'AKIE' ? 4 : rarity === 'SP' ? 3 : 2; // UR=2
  const scales = {
    2: [523.25, 659.25, 783.99, 1046.5],
    3: [523.25, 659.25, 783.99, 1046.5, 1318.5],
    4: [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.5],
  };
  const notes = scales[tier] || scales[2];
  notes.forEach((f, i) => tone(f, { start: i * 0.12, dur: 0.32, type: 'triangle', gain: 0.22 }));
  tone(2093, { start: notes.length * 0.12, dur: 0.7, type: 'sine', gain: 0.08 });
  tone(2637, { start: notes.length * 0.12 + 0.05, dur: 0.7, type: 'sine', gain: 0.05 });
}
