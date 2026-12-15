import { brief, demoCut, endings, lines, type Ending } from './demoStory.ts';
import type { StudioRole } from '../director/agentProtocol.ts';

export const sampleProject = 'local-demo-loop17';
export const samples = {
  rooftop: ['rooftop.jpg', '暮色天台.jpg'], linwan: ['linwan-tease.png', '林晚 · 促狭.png'],
  piano: ['piano.mp3', '钢琴伴奏.mp3'], bell: ['bell.mp3', '时钟铃声.mp3'],
} as const;

export const guide = [
  { id: 'story', label: '写下灵感', prompt: `${brief}帮我写成一段 15 秒的轻喜剧反转短片。` },
  { id: 'picture', label: '分镜与配图', prompt: '@摄影 先给暮色天台，再用漫画速度线拍他一口气喊完，最后切到林晚的反应。' },
  { id: 'sound', label: '试听声音', prompt: '@音效 给天台铺轻钢琴，把时钟铃声压在最后一句反转上。先让我听听。' },
  { id: 'cut', label: '播放粗剪', prompt: '按这个节奏剪一版，最后让林晚承认是她偷偷倒带、解除循环。我想直接在群里看片。' },
  { id: 'revise', label: '换个结尾', prompt: '保留前三句。最后换成调皮的悬念结尾，让她故意再按一次表进入第 18 次循环。' },
] as const;
export type GuideStep = typeof guide[number]['id'];
export type DemoDelivery = { step?: GuideStep; ending?: Ending };
export type DemoLine = { member: StudioRole; text: string; manuscript?: string; media?: (keyof typeof samples)[]; ending?: Ending };

// A free-form message remains a free-form message, even in a guided chat.
export function guideStep(request: string) {
  const normalize = (text: string) => text.trim().replace(/^@(?:摄影|音效)\s*/, '');
  return guide.find(step => normalize(step.prompt) === normalize(request.split('\n').at(-1) ?? ''))?.id;
}

const manuscript = `# 循环第 17 次的告白

**外景 · 高三教学楼天台 · 暮色**

${lines[0].text}晚风把护栏边的云吹成了紫红色。

> **我**　${lines[1].text}
>
> **林晚**　${lines[2].text}

她晃了晃手里那本深蓝色小本子，冲我眨了下眼。

> **林晚**　${endings.promise.text}`;

export function guideScene(step: GuideStep): DemoLine[] {
  switch (step) {
    case 'story': return [
      { member: 'director', text: `这个反转很讨喜。男生被跳闸和广播逼到开二倍速喊完表白，以为终于战胜了时间循环，结果林晚淡定地记完笔记回了一句——

> ……嗯，用时四秒二，终于一个结巴都没打。

**原来压根不是什么宇宙 bug，是她故意想多听几遍。** 先让编剧把这 15 秒写下来。` },
      { member: 'writer', text: '节奏收得很紧，前三句铺喜剧反差，最后一句落糖。你读读看够不够俏皮。', manuscript },
    ];
    case 'picture': return [
      { member: 'cinematographer', text: `前两镜用推拉和速度线把男生的破防感拉满，第三镜用时钟转场切出林晚的从容，反差会特别明显。

| 时间 | 画面 | 镜头 |
| --- | --- | --- |
| 0–3.6 秒 | 暮色空天台与浮尘 | 缓横移，建立氛围 |
| 3.6–7.4 秒 | 二倍速表白冲刺 | 急推 + 速度线 + 震框 |
| 7.4–15 秒 | 林晚拿小本子点评并揭晓真相 | 时钟转场 + 慢推星芒 |` },
      { member: 'art_director', text: '暮色天台留出右侧构图，林晚的立绘直接站在晚霞边缘，手里拿着记录翻车现场的小本子。', media: ['rooftop', 'linwan'] },
      { member: 'director', text: `两张图可以点开看。天台右边空出来的地方正好留给林晚。等男生一口气喊完，她才从蓝本子上抬头。接下来试试把**时钟铃声**放在她喊「男朋友」的那一刻。` },
    ];
    case 'sound': return [
      { member: 'sound_designer', text: '第一段是轻盈的钢琴铺底，第二段是清脆的时钟铃声，精准压在最后一句的关键词上。', media: ['piano', 'bell'] },
      { member: 'director', text: `先听一遍钢琴，再单独听铃声。男生一口气表白的时候，把钢琴放轻一点，留出他喘气的空当。等林晚叫他「男朋友」，让铃声和星芒一起出现，观众就知道时间又开始走了。` },
    ];
    case 'cut': return [
      { member: 'script_engineer', text: '四句台词排进 15 秒，时钟转场、漫画速度线、气泡表情和最后一句的星芒都已对齐。' },
      { member: 'director', text: `第一版剪好了，直接点下面的播放键就能看。

> ${endings.promise.text}

如果你想看另一种玩法，我们可以保留前面十秒，**只换最后一句**，看看她故意不解除循环会是什么效果。`, ending: 'promise' },
    ];
    case 'revise': return [
      { member: 'qc_reviewer', text: '前三句保持不动，最后四秒把星芒换成故障闪回和漫画集中线，同一声铃瞬间变成“又要倒带啦”的调皮提示。' },
      { member: 'director', text: `这版喜剧味更浓了——

> ${endings.surprise.text}

第二版放在下面了。拖到 **第 11 秒**，点「对比」，就能在同一秒来回看两个结尾。`, ending: 'surprise' },
    ];
  }
}

export const demoScripts = { promise: demoCut('promise').script, surprise: demoCut('surprise').script };
