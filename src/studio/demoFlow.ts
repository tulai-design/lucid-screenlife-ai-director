import { brief, demoCut, endings, lines, type Ending } from './demoStory.ts';
import type { StudioRole } from '../director/agentProtocol.ts';

export const sampleProject = 'local-demo-camera';
export const samples = {
  station: ['station.webp', '海边车站.webp'], smile: ['smile.webp', '夏澄 · 笑.webp'],
  piano: ['piano.mp3', '钢琴伴奏.mp3'], bell: ['bell.mp3', '进站铃声.mp3'],
} as const;

export const guide = [
  { id: 'story', label: '写下灵感', prompt: `${brief}帮我写成一段 15 秒的短片。` },
  { id: 'picture', label: '分镜与配图', prompt: '@摄影 让观众透过我的 DV 看她。把这场戏分成三个镜头，给我看看车站和夏澄。' },
  { id: 'sound', label: '试听声音', prompt: '@音效 给画面铺一点钢琴，把进站铃声放在她说「明天」的时候。先让我听听。' },
  { id: 'cut', label: '播放粗剪', prompt: '按这个节奏剪一版，最后让夏澄约我明天再来。我想直接在群里看片。' },
  { id: 'revise', label: '换个结尾', prompt: '保留前三句。最后换成悬疑结尾，让这台二手 DV 里出现明天的录像。' },
] as const;
export type GuideStep = typeof guide[number]['id'];
export type DemoDelivery = { step?: GuideStep; ending?: Ending };
export type DemoLine = { member: StudioRole; text: string; manuscript?: string; media?: (keyof typeof samples)[]; ending?: Ending };

// A free-form message remains a free-form message, even in a guided chat.
export function guideStep(request: string) {
  const normalize = (text: string) => text.trim().replace(/^@(?:摄影|音效)\s*/, '');
  return guide.find(step => normalize(step.prompt) === normalize(request.split('\n').at(-1) ?? ''))?.id;
}

const manuscript = `# 下一班，明天见

**外景 · 海边小站 · 黄昏**

${lines[0].text}她已经站到了取景框正中间，可屏幕还是黑的。

> **我**　${lines[1].text}
>
> **夏澄**　${lines[2].text}

咔哒。她用两根手指捏着镜头盖，忍着笑，往镜头前凑了凑。

> **夏澄**　${endings.promise.text}`;

export function guideScene(step: GuideStep): DemoLine[] {
  switch (step) {
    case 'story': return [
      { member: 'director', text: `我想到一个有点好笑的开场。男生好不容易鼓起勇气说了句「等以后想你了」，夏澄看了他半天，憋出一句——

> 那你先把镜头盖打开。

他肯定以为自己搞砸了。可夏澄顺势约他明天再拍一次。**毕业都毕业了，谁还非得穿着校服再来一趟呢？**

我想把这点小心思留给观众猜。先让编剧把这 15 秒写下来。` },
      { member: 'writer', text: '我给夏澄留了个借口。你读读最后一句，看她说得够不够自然。', manuscript },
    ];
    case 'picture': return [
      { member: 'cinematographer', text: `全片只用男生的视角。前两镜让我们听见他有多紧张，第三镜才看到夏澄的反应。

| 时间 | 画面 | 镜头 |
| --- | --- | --- |
| 0–3.5 秒 | 海边的空站台 | 顺着铁轨横移 |
| 3.5–7.5 秒 | DV 取景框，男生画外音 | 手持轻晃 |
| 7.5–15 秒 | 夏澄笑着看向镜头 | 快门转场，慢推 |` },
      { member: 'art_director', text: '我先画一张没有人的站台，再单独画夏澄。这样后面想换表情，就能留住同一片晚霞。', media: ['station', 'smile'] },
      { member: 'director', text: `两张图可以点开看。我喜欢站台上那条伸向海面的光，想把它留在画面左边，让夏澄站在右边。

她一开始就看着镜头，观众自然会觉得自己是拿 DV 的人。接下来我想试试，**只用一声进站铃，能不能听出她舍不得走？**` },
    ];
    case 'sound': return [
      { member: 'sound_designer', text: '第一段是给空站台的钢琴，第二段是进站铃。我会把铃声落在夏澄说「明天」的那一拍。你可以分别听一下。', media: ['piano', 'bell'] },
      { member: 'director', text: `我会把钢琴铺得很轻，尤其是他说「想你」那句。这里要是音乐突然涌上来，下一句「镜头盖」就没那么好笑了。

铃声的位置倒是很妙。**车来了，她却在约明天。** 我想让镜头再多停一下，等她说完，看看她在等谁点头。` },
    ];
    case 'cut': return [
      { member: 'script_engineer', text: '四句台词正好排进 15 秒。最后一句从 `00:10.70` 开始，铃声和表情变化跟着「明天」一起进。' },
      { member: 'director', text: `第一版剪好了，直接点下面的播放键就能看。第一次可以从头看，听听你会在哪儿笑出来。

我最喜欢的是夏澄的最后一句。

> ${endings.promise.text}

他以为自己在录一段以后才能看的东西，她倒好，直接给他约了下一次见面。

如果想试点不一样的，我们还可以保留前面十秒，**只换她最后一句话**，看看这台二手 DV 里还能藏着什么。`, ending: 'promise' },
    ];
    case 'revise': return [
      { member: 'qc_reviewer', text: '前三句我都留了。最后四秒把花瓣换成录像杂讯，铃声照旧。你留意一下，同一声铃，这次听着还有点发凉。' },
      { member: 'director', text: `这下「忘了开镜头盖」也变成线索了。刚才我们还在笑他紧张，现在回头想想，盖子一直扣着，**那盘录像是谁拍的？**

> ${endings.surprise.text}

第二版放在下面了。拖到 **第 11 秒**，点「对比」，就能在同一秒来回看两个结尾。

如果要拍成系列，我会留第二版。下一集从两个人把带子倒回去开始。`, ending: 'surprise' },
    ];
  }
}

export const demoScripts = { promise: demoCut('promise').script, surprise: demoCut('surprise').script };
