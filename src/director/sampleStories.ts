export interface SampleStory {
  id: string;
  title: string;
  description: string;
  script: string;
}

export const SAMPLE_STORIES: SampleStory[] = [
  {
    id: 'full-lifecycle-2010',
    title: '完整链路 · BIOS开机 → Win7登录 → 定制QQ剧情 → 蓝屏',
    description: '开拍前 JSONL 定制 QQ 资料/好友/历史消息/2010时钟 → 从 BIOS 自检开始 → Win7 输密码登录 → QQ 互动 → 系统警告框 → 触发经典蓝屏',
    script: `// 完整链路示例：开拍前定制角色与好友 + BIOS开机 + Win7登录 + QQ2010 + 系统弹框 + 蓝屏
{"op":"os.config","username":"小宇","clockTime":"21:30","clockDate":"2010/08/14"}
{"op":"qq.profile","qqNumber":"20100814","nickname":"雨季不再来","signature":"高三暑假最后一周，听着《晴天》写日记","avatarId":10,"level":28,"isVip":true,"vipLevel":3,"qqShowOutfit":"blue-street"}
{"op":"qq.friends","mode":"replace","friends":[{"id":"c-1","qqNumber":"5201001","nickname":"苏晴","signature":"晚风好温柔，今晚别熬太晚呀","avatarId":20,"status":"online","group":"我的好友","level":24,"qqShowOutfit":"sweet-pink"},{"id":"c-2","qqNumber":"5201002","nickname":"阿凯-DNF狂战","signature":"格蓝迪缺主C，速来！","avatarId":2,"status":"qme","group":"我的好友","level":35,"isVip":true,"vipLevel":5,"qqShowOutfit":"cyber-gamer"},{"id":"c-3","qqNumber":"5201003","nickname":"班主任-王老师","signature":"开学前记得检查暑假作业","avatarId":15,"status":"offline","group":"高中同学","level":12,"qqShowOutfit":"coder-cool"}]}
{"op":"qq.history","targetId":"c-1","clear":true,"messages":[{"sender":"friend","text":"昨天给你发的毕业照打包压缩包，你下完了吗？","time":"20:42:18"},{"sender":"me","text":"下完啦！今晚开机就整理到D盘去","time":"20:43:05"}]}
{"op":"camera.vignette","strength":0.38}
{"op":"os.boot","from":"bios","waitFor":"welcome"}
{"op":"subtitle","text":"按下机箱电源键，熟悉的 Windows 7 登录画面亮起。","duration":2600}
{"op":"cursor.show","x":640,"y":420}
{"op":"camera.focus","target":"win7.welcome.password","zoom":1.42,"duration":750}
{"op":"type","target":"win7.welcome.password","text":"20100814","cps":8}
{"op":"cursor.click","target":"win7.welcome.submit","duration":380}
{"op":"wait","ms":2800}
{"op":"camera.reset","duration":850}
{"op":"wait","ms":900}
{"op":"parallel","steps":[{"op":"camera.focus","target":"desktop.icon:qq","zoom":1.55,"duration":850},{"op":"cursor.move","target":"desktop.icon:qq","duration":780}]}
{"op":"cursor.dblclick","target":"desktop.icon:qq","duration":180}
{"op":"wait","ms":950}
{"op":"camera.focus","target":"window:qq-login","zoom":1.35,"duration":750}
{"op":"cursor.click","target":"qq.login.submit","duration":520}
{"op":"wait","ms":1900}
{"op":"camera.reset","duration":800}
{"op":"wait","ms":450}
{"op":"qq.incoming","from":"c-1","text":"你上线啦！我又传了几张天台拍的合照，你快看看~"}
{"op":"camera.focus","target":"qq.friend:c-1","zoom":1.55,"duration":780}
{"op":"cursor.dblclick","target":"qq.friend:c-1","duration":520}
{"op":"wait","ms":420}
{"op":"camera.focus","target":"window:qq-chat","zoom":1.26,"duration":780}
{"op":"type","target":"qq.chat.input","text":"收到！正在解压刚才的相册压缩包...","cps":9,"submit":true}
{"op":"wait","ms":950}
{"op":"os.dialog","icon":"warning","title":"系统警告","heading":"显卡驱动停止响应","message":"显示器驱动程序 nvlddmkm.sys 发生严重错误。\\n是否立即尝试恢复显示内核？","buttons":["是(Y)","否(N)"]}
{"op":"camera.focus","target":"dialog.box","zoom":1.35,"duration":650}
{"op":"wait","ms":700}
{"op":"cursor.click","target":"dialog.btn:0","duration":520}
{"op":"wait","ms":300}
{"op":"camera.reset","duration":250}
{"op":"cursor.hide"}
{"op":"os.bsod","stopName":"IRQL_NOT_LESS_OR_EQUAL","stopCode":"0x0000000A (0x00000016, 0x00000002, 0x00000000, 0x82A51D80)","driver":"nvlddmkm.sys"}
{"op":"subtitle","text":"糟糕，老显卡还是没扛住……","duration":2800}
{"op":"wait","ms":3600}
{"op":"camera.fade","opacity":1,"duration":950,"text":"完","subtext":"2010年8月14日 · 那年夏天的电脑记忆"}
{"op":"wait","ms":1100}
{"op":"os.bsod.clear"}
{"op":"camera.fade","opacity":0,"duration":600}
{"op":"camera.vignette","strength":0}`,
  },
  {
    id: 'summer-2010-qq',
    title: '2010夏夜 · 滴滴声响起',
    description: '桌面推镜 → 登录QQ2010 → 好友上线发来消息 → 悬停资料卡 → 拟人打字改错回复 → 窗口抖动 → 电影淡出',
    script: `// 2010夏夜 · 滴滴声响起 (JSONL 导演剧本)
{"op":"camera.fade","opacity":1,"duration":0,"text":"2010年8月14日 · 晚 21:30","subtext":"那年夏天，最期待的就是电脑右下角传来的滴滴声"}
{"op":"scene","phase":"desktop","wallpaper":"win7-default","aeroColor":"sky","aeroTransparent":true,"qqSkin":"color_1","clearWindows":true,"logoutQQ":true,"resetCamera":true}
{"op":"camera.vignette","strength":0.45}
{"op":"wait","ms":1600}
{"op":"camera.fade","opacity":0,"duration":900}
{"op":"subtitle","text":"刚吃完西瓜坐到电脑前，先挂上 QQ2010。","duration":2400}
{"op":"cursor.show","x":520,"y":340}
{"op":"parallel","steps":[{"op":"camera.focus","target":"desktop.icon:qq","zoom":1.55,"duration":900},{"op":"cursor.move","target":"desktop.icon:qq","duration":820}]}
{"op":"wait","ms":260}
{"op":"cursor.dblclick","target":"desktop.icon:qq","duration":180}
{"op":"wait","ms":500}
{"op":"camera.focus","target":"window:qq-login","zoom":1.38,"duration":850}
{"op":"subtitle","text":"经典的 2010 上海世博会登录横幅，自动登录早已勾好。","duration":2200}
{"op":"cursor.click","target":"qq.login.submit","duration":640}
{"op":"wait","ms":1800}
{"op":"camera.reset","duration":850}
{"op":"wait","ms":500}
{"op":"qq.online","friendId":"f-2"}
{"op":"subtitle","text":"熟悉的上线上线敲门声响起——柠檬草上线了。","duration":2300}
{"op":"wait","ms":950}
{"op":"qq.incoming","from":"f-2","text":"在吗？刚录了一首许嵩的《素颜》传到QQ空间啦，快去听听！"}
{"op":"camera.focus","target":"qq.friend:f-2","zoom":1.6,"duration":850}
{"op":"cursor.hover","target":"qq.friend:f-2","duration":650,"hold":1100}
{"op":"cursor.dblclick","target":"qq.friend:f-2","duration":240}
{"op":"wait","ms":450}
{"op":"camera.focus","target":"window:qq-chat","zoom":1.26,"duration":850}
{"op":"subtitle","text":"打开聊天框，回复消息（带真实人类打字节奏与误字回删）。","duration":2600}
{"op":"type","target":"qq.chat.input","text":"来了来了！我这就打开空间去踩踩，顺便听你的新歌~","cps":9,"typo":{"at":8,"wrong":"去才","pause":360}}
{"op":"wait","ms":260}
{"op":"cursor.click","target":"qq.chat.send","duration":520}
{"op":"wait","ms":1100}
{"op":"qq.incoming","from":"f-2","text":"嘿嘿快点呀！别光顾着偷我QQ农场的白萝卜！","nudge":true}
{"op":"subtitle","text":"屏幕一阵抖动——那是 2010 年最直接的催促方式。","duration":2600}
{"op":"wait","ms":1700}
{"op":"parallel","steps":[{"op":"camera.reset","duration":1050},{"op":"cursor.hide"}]}
{"op":"wait","ms":600}
{"op":"camera.fade","opacity":1,"duration":1100,"text":"完","subtext":"Windows 7 Ultimate · Tencent QQ 2010"}
{"op":"wait","ms":1200}
{"op":"camera.fade","opacity":0,"duration":700}
{"op":"camera.vignette","strength":0}`,
  },
  {
    id: 'win7-aero-showcase',
    title: 'Windows 7 个性化与 Aero 魔法',
    description: '个性化主题切换 → 实时玻璃配色变化 → 打开屏幕保护程序设置 → 气泡屏保实景演示 → 任务管理器',
    script: `// Windows 7 个性化与 Aero 魔法 (JSONL 导演剧本)
{"op":"camera.fade","opacity":1,"duration":0,"text":"Windows 7 旗舰版","subtext":"Aero Glass · 个性化与实时桌面体验"}
{"op":"scene","phase":"desktop","wallpaper":"win7-default","aeroColor":"sky","aeroTransparent":true,"clearWindows":true,"resetCamera":true}
{"op":"camera.vignette","strength":0.35}
{"op":"wait","ms":1300}
{"op":"camera.fade","opacity":0,"duration":800}
{"op":"cursor.show","x":540,"y":360}
{"op":"os.open","appId":"display-props"}
{"op":"wait","ms":450}
{"op":"camera.focus","target":"window:display-props","zoom":1.2,"duration":800}
{"op":"subtitle","text":"打开控制面板「个性化」，一键切换整套 Aero 主题与玻璃色。","duration":2600}
{"op":"cursor.click","target":"pers.theme:aero-nat","duration":700}
{"op":"wait","ms":1100}
{"op":"cursor.click","target":"pers.theme:aero-arch","duration":650}
{"op":"wait","ms":1000}
{"op":"cursor.click","target":"pers.theme:aero-win7","duration":650}
{"op":"wait","ms":700}
{"op":"subtitle","text":"点击右下角「屏幕保护程序」，弹出原版屏保设置窗口。","duration":2400}
{"op":"camera.focus","target":"pers.tile:screensaver","zoom":1.55,"duration":750}
{"op":"cursor.click","target":"pers.tile:screensaver","duration":520}
{"op":"wait","ms":450}
{"op":"camera.focus","target":"window:screensaver-props","zoom":1.32,"duration":750}
{"op":"os.screensaver","mode":"bubbles"}
{"op":"wait","ms":500}
{"op":"cursor.click","target":"screensaver.preview","duration":600}
{"op":"camera.reset","duration":600}
{"op":"subtitle","text":"经典的 Windows 7「气泡」屏保直接漂浮在当前真实桌面之上。","duration":2600}
{"op":"wait","ms":3600}
{"op":"key","key":"Escape"}
{"op":"wait","ms":500}
{"op":"cursor.hide"}
{"op":"camera.fade","opacity":1,"duration":900,"text":"Windows 7","subtext":"经典永不过时"}
{"op":"wait","ms":1000}
{"op":"camera.fade","opacity":0,"duration":600}
{"op":"camera.vignette","strength":0}`,
  },
];
