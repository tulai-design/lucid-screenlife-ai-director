// A soft switch impact and a smaller return click. A fixed seed keeps both renders identical.
const pitches = [1, .94, 1.07, .98, 1.03];
const samples = new WeakMap<BaseAudioContext, AudioBuffer[]>();
function synthesize(ctx: BaseAudioContext, variant: number) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * .036), ctx.sampleRate);
  const pcm = buffer.getChannelData(0);
  const pitch = pitches[variant];
  let seed = variant + 17, noise = 0;
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise += .38 * (seed / 2147483648 - 1 - noise);
    const t = i / ctx.sampleRate, phase = 2 * Math.PI * t * pitch;
    const body = .11 * Math.sin(phase * 610) + .055 * Math.sin(phase * 1340) + .21 * noise;
    const release = t < .011 ? 0 : (.085 * noise + .034 * Math.sin(phase * 1830)) * Math.exp(-330 * (t - .011));
    pcm[i] = 1.4 * Math.min(1, t * 4000) * (body * Math.exp(-215 * t) + release);
  }
  return buffer;
}

export function strikeKey(ctx: BaseAudioContext, output: AudioNode, index: number, when: number) {
  let bank = samples.get(ctx);
  if (!bank) samples.set(ctx, bank = []);
  const variant = index % pitches.length;
  const source = ctx.createBufferSource();
  source.buffer = bank[variant] ??= synthesize(ctx, variant);
  source.connect(output);
  source.start(when);
  return source;
}
