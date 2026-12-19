import { pinyin } from 'pinyin-pro';

const syllables = (text:string) => pinyin(text,{toneType:'none', type:'array',v:true});
const common = '我你他她是的了好不有在啊呢吗哦吧这来去再见海边爱要想和一个就还没能到下说谢嗯好吃看天今明日上走拍真海等都什么时起发家在得只那也很但是很给打太聊天回朋友呀喜欢可晚安可以快点路等见面';
const phrases = ('你好 你好吗 你好呀 你在哪里 你在干嘛 你在吗 你好世界 我们 我知道了 我在 我到了 我也是 我想你 我想你了 我爱你 我喜欢你 ' +
  '我看到了 看到了 还没呢 等我一下 微信 抖音 哔哩哔哩 朋友圈 朋友 同学 今天 明天 晚上 今晚 明天见 晚安 早安 早上好 明天晚上 什么时候 ' +
  '张宁 夏澄 阿泽 小江 栈桥 青岛 相机 照片 海边 看海 海边见 一起 一起去 一起去海边 去海边 日落 看日落 太阳 烟花 好看 太好看了 好的 好啊 ' +
  '哈哈 哈哈哈 再见 谢谢 谢谢你 真的 没有 没事 没关系 对不起 可以 好久不见 收到 等你 记得 时间 地址 现在 哪里 五点半 五点半见 漂亮 可爱 ' +
  '好可爱 好喜欢 绝了 啊啊啊 中文 中国 拼音 输入 输入法 打字 测试 导演 入戏 世界').split(' ');
const words = phrases.map(text => ({text, keys:syllables(text).join('')}));
let letters:Map<string,string[]> | undefined;

function dictionary() {
  if (letters) return letters;
  letters = new Map();
  // The first level of GB2312 supplies 3,755 commonly used characters.
  const decoder = new TextDecoder('gb18030');
  const bytes = new Uint8Array(3755*2);
  for (let i=0;i<3755;i++) {
    bytes[2*i]=0xb0+Math.floor(i/94);
    bytes[2*i+1]=0xa1+i%94;
  }
  for (const char of new Set(common+decoder.decode(bytes))) {
    const [key] = syllables(char);
    if (!letters.has(key)) letters.set(key,[]);
    letters.get(key)!.push(char);
  }
  return letters;
}

export type Choice = { text:string; used:number };
export function choices(raw:string):Choice[] {
  if (!raw) return [];
  const table = dictionary();
  const options = new Map<string,number>();
  function add(text:string,used:number) {
    if (!options.has(text)) options.set(text,used);
  }
  const matched = words.filter(w=>raw.startsWith(w.keys)).sort((a,b)=>b.keys.length-a.keys.length);
  for (const w of matched) add(w.text,w.keys.length);
  for (const char of table.get(raw) ?? []) add(char,raw.length);
  if (raw.length>=2) for (const w of words.filter(w=>w.keys.startsWith(raw)).slice(0,4)) add(w.text,raw.length);
  for (let i=Math.min(6,raw.length-1);i>0;i--) {
    for (const char of table.get(raw.slice(0,i)) ?? []) add(char,i);
  }
  if (options.size===0) {
    for (const [key,chars] of table) if (key.startsWith(raw)) add(chars[0],raw.length);
  }
  return Array.from(options,([text,used])=>({text,used}));
}

export type TypingFrame = {
  text:string; code:string; candidates:string[]; key:string; hold:number;
};

// Deterministic frames are also usable by a future playback adapter without DOM events.
export function typingFrames(line:string):TypingFrame[] {
  const frames:TypingFrame[] = [];
  let text = '';
  const tokens = line.match(/[\u3400-\u9fff]+|./gu) ?? [];
  type WordSplitter = {segment:(text:string)=>Iterable<{segment:string}>};
  const {Segmenter} = Intl as typeof Intl & {
    Segmenter?: new(lang:string, options:{granularity:'word'})=>WordSplitter;
  };
  const segmenter = Segmenter && new Segmenter('zh',{granularity:'word'});
  for (const token of tokens) {
    if (!/[\u3400-\u9fff]/.test(token)) {
      text += token;
      frames.push({text,code:'',candidates:[],key:token,hold:/[，。！？…]/.test(token) ? 310 : 115});
      continue;
    }
    const chunks = segmenter ? Array.from(segmenter.segment(token),v=>v.segment) : token.match(/.{1,2}/g)!;
    for (const word of chunks) {
      const keys = syllables(word);
      let code = '';
      keys.forEach((syllable,i) => {
        if (i) code += "'";
        for (const key of syllable) {
          code += key;
          const options = choices(code.replace(/'/g,'')).map(o=>o.text);
          const candidates = [...new Set([word.slice(0,i+1),...options])].slice(0,7);
          frames.push({text,code,candidates,key,hold:80+(frames.length%4)*13});
        }
      });
      frames[frames.length-1].hold = 205;
      text += word;
      frames.push({text,code:'',candidates:[],key:' ',hold:165});
    }
  }
  return frames;
}
