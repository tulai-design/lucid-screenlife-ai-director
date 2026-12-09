import { pinyin } from 'pinyin-pro';

// High-frequency Mandarin syllable -> common characters (used to build realistic Sogou 2..5 homophone candidates)
const SYLLABLE_CHARS: Record<string, string[]> = {
  a: ['啊', '阿', '吖', '腌', '呵'],
  ai: ['爱', '哎', '矮', '挨', '唉'],
  an: ['安', '按', '暗', '案', '岸'],
  ang: ['昂', '肮', '盎'],
  ao: ['熬', '奥', '傲', '澳', '凹'],
  ba: ['把', '吧', '八', '爸', '拔'],
  bai: ['白', '百', '摆', '败', '拜'],
  ban: ['办', '半', '班', '搬', '版'],
  bang: ['帮', '棒', '绑', '傍', '榜'],
  bao: ['包', '保', '报', '抱', '暴'],
  bei: ['被', '北', '背', '倍', '杯'],
  ben: ['本', '笨', '奔', '苯'],
  beng: ['蹦', '崩', '绷', '泵'],
  bi: ['比', '必', '笔', '闭', '避'],
  bian: ['边', '变', '便', '编', '遍'],
  biao: ['表', '标', '飙', '镖'],
  bie: ['别', '憋', '瘪', '鳖'],
  bin: ['宾', '滨', '彬', '频'],
  bing: ['并', '病', '冰', '兵', '饼'],
  bo: ['波', '播', '博', '伯', '脖'],
  bu: ['不', '部', '步', '补', '布'],
  ca: ['擦', '嚓', '拆'],
  cai: ['才', '菜', '猜', '采', '财'],
  can: ['参', '残', '惨', '餐', '灿'],
  cang: ['藏', '仓', '苍', '舱'],
  cao: ['草', '操', '槽', '糙', '曹'],
  ce: ['测', '册', '侧', '策', '厕'],
  ceng: ['曾', '层', '蹭'],
  cha: ['查', '差', '插', '茶', '察'],
  chai: ['拆', '柴', '差', '钗'],
  chan: ['产', '缠', '颤', '馋', '禅'],
  chang: ['长', '常', '场', '唱', '厂'],
  chao: ['超', '吵', '朝', '抄', '炒'],
  che: ['车', '撤', '扯', '彻', '澈'],
  chen: ['陈', '沉', '趁', '尘', '晨'],
  cheng: ['成', '城', '程', '称', '撑'],
  chi: ['吃', '迟', '持', '池', '尺'],
  chong: ['重', '冲', '充', '虫', '宠'],
  chou: ['抽', '丑', '臭', '愁', '筹'],
  chu: ['出', '处', '初', '除', '触'],
  chuai: ['揣', '踹', '啜'],
  chuan: ['穿', '传', '船', '串', '川'],
  chuang: ['窗', '床', '创', '闯', '撞'],
  chui: ['吹', '垂', '锤', '炊'],
  chun: ['春', '纯', '蠢', '唇', '醇'],
  chuo: ['戳', '绰', '辍'],
  ci: ['次', '词', '此', '刺', '辞'],
  cong: ['从', '聪', '匆', '葱', '丛'],
  cou: ['凑', '楱'],
  cu: ['粗', '促', '醋', '簇'],
  cuan: ['窜', '攒', '篡'],
  cui: ['催', '脆', '翠', '摧', '粹'],
  cun: ['存', '村', '寸', '忖'],
  cuo: ['错', '措', '搓', '挫', '撮'],
  da: ['大', '打', '达', '答', '搭'],
  dai: ['带', '代', '待', '戴', '呆'],
  dan: ['但', '单', '淡', '蛋', '担'],
  dang: ['当', '党', '挡', '档', '荡'],
  dao: ['到', '道', '倒', '盗', '刀'],
  de: ['的', '得', '德', '地'],
  dei: ['得', '嘚'],
  deng: ['等', '登', '灯', '瞪', '凳'],
  di: ['地', '第', '底', '低', '弟'],
  dian: ['点', '电', '店', '典', '垫'],
  diao: ['掉', '调', '吊', '雕', '钓'],
  die: ['跌', '叠', '爹', '碟', '蝶'],
  ding: ['定', '顶', '盯', '订', '钉'],
  diu: ['丢', '铥'],
  dong: ['动', '东', '懂', '冬', '洞'],
  dou: ['都', '豆', '抖', '斗', '逗'],
  du: ['度', '读', '独', '毒', '堵'],
  duan: ['段', '短', '断', '端', '锻'],
  dui: ['对', '队', '堆', '兑', '怼'],
  dun: ['顿', '蹲', '盾', '炖', '吨'],
  duo: ['多', '躲', '朵', '夺', '跺'],
  e: ['饿', '恶', '额', '俄', '鹅'],
  en: ['嗯', '恩', '摁'],
  er: ['而', '二', '儿', '耳', '尔'],
  fa: ['发', '法', '罚', '乏', '伐'],
  fan: ['翻', '反', '饭', '烦', '凡'],
  fang: ['放', '房', '方', '防', '访'],
  fei: ['非', '飞', '费', '废', '肥'],
  fen: ['分', '份', '粉', '纷', '愤'],
  feng: ['风', '封', '疯', '凤', '缝'],
  fo: ['佛'],
  fou: ['否', '缶'],
  fu: ['服', '复', '付', '副', '浮'],
  ga: ['嘎', '尬', '咖'],
  gai: ['该', '改', '盖', '概', '钙'],
  gan: ['干', '敢', '感', '赶', '甘'],
  gang: ['刚', '钢', '港', '岗', '杠'],
  gao: ['高', '搞', '告', '稿', '糕'],
  ge: ['个', '哥', '各', '格', '隔'],
  gei: ['给'],
  gen: ['跟', '根', '亘', '哏'],
  geng: ['更', '梗', '耕', '颈', '耿'],
  gong: ['工', '公', '共', '功', '供'],
  gou: ['够', '狗', '购', '构', '勾'],
  gu: ['古', '故', '顾', '姑', '骨'],
  gua: ['挂', '瓜', '刮', '寡', '卦'],
  guai: ['怪', '乖', '拐'],
  guan: ['关', '管', '观', '官', '惯'],
  guang: ['光', '广', '逛', '咣'],
  gui: ['鬼', '规', '贵', '归', '柜'],
  gun: ['滚', '棍', '辊'],
  guo: ['过', '国', '果', '锅', '裹'],
  ha: ['哈', '蛤', '铪'],
  hai: ['还', '海', '害', '孩', '嗨'],
  han: ['喊', '寒', '汉', '含', '汗'],
  hang: ['行', '航', '杭', '巷'],
  hao: ['好', '号', '毫', '耗', '豪'],
  he: ['和', '喝', '合', '河', '盒'],
  hei: ['黑', '嘿'],
  hen: ['很', '恨', '狠', '痕'],
  heng: ['横', '哼', '衡', '恒'],
  hong: ['红', '轰', '洪', '宏', '哄'],
  hou: ['后', '候', '厚', '猴', '喉'],
  hu: ['户', '护', '呼', '忽', '湖'],
  hua: ['话', '花', '画', '滑', '划'],
  huai: ['坏', '怀', '淮', '徊'],
  huan: ['换', '还', '欢', '环', '缓'],
  huang: ['黄', '慌', '荒', '皇', '晃'],
  hui: ['回', '会', '灰', '挥', '悔'],
  hun: ['混', '魂', '婚', '昏', '浑'],
  huo: ['活', '火', '或', '货', '伙'],
  ji: ['机', '几', '记', '及', '急'],
  jia: ['家', '加', '假', '价', '架'],
  jian: ['见', '间', '件', '简', '减'],
  jiang: ['讲', '将', '江', '奖', '降'],
  jiao: ['叫', '交', '教', '角', '脚'],
  jie: ['接', '结', '姐', '借', '街'],
  jin: ['进', '今', '近', '紧', '金'],
  jing: ['经', '精', '静', '惊', '景'],
  jiong: ['窘', '炯', '迥'],
  jiu: ['就', '旧', '九', '酒', '救'],
  ju: ['局', '句', '具', '据', '举'],
  juan: ['卷', '捐', '倦', '圈'],
  jue: ['觉', '决', '绝', '掘', '爵'],
  jun: ['军', '均', '君', '俊', '菌'],
  ka: ['卡', '咖', '喀'],
  kai: ['开', '凯', '楷', '慨'],
  kan: ['看', '砍', '刊', '勘', '堪'],
  kang: ['抗', '康', '扛', '慷'],
  kao: ['靠', '考', '烤', '拷'],
  ke: ['可', '课', '客', '刻', '科'],
  ken: ['肯', '啃', '恳', '垦'],
  keng: ['坑', '吭', '铿'],
  kong: ['空', '恐', '控', '孔'],
  kou: ['口', '扣', '抠', '寇'],
  ku: ['哭', '酷', '苦', '库', '裤'],
  kua: ['夸', '跨', '垮', '挎'],
  kuai: ['快', '块', '会', '筷'],
  kuan: ['宽', '款', '髋'],
  kuang: ['狂', '框', '况', '矿', '旷'],
  kui: ['亏', '愧', '窥', '溃', '盔'],
  kun: ['困', '昆', '捆', '坤'],
  kuo: ['扩', '阔', '括', '廓'],
  la: ['拉', '啦', '辣', '落', '腊'],
  lai: ['来', '赖', '莱', '睐'],
  lan: ['蓝', '懒', '拦', '烂', '栏'],
  lang: ['浪', '狼', '廊', '朗', '郎'],
  lao: ['老', '劳', '捞', '牢', '姥'],
  le: ['了', '乐', '勒'],
  lei: ['累', '类', '泪', '雷', '勒'],
  leng: ['冷', '愣', '棱'],
  li: ['里', '离', '理', '力', '立'],
  lian: ['连', '联', '脸', '练', '恋'],
  liang: ['两', '亮', '凉', '量', '辆'],
  liao: ['聊', '料', '了', '疗', '辽'],
  lie: ['列', '裂', '烈', '猎', '劣'],
  lin: ['林', '临', '淋', '邻', '磷'],
  ling: ['零', '灵', '领', '另', '令'],
  liu: ['留', '刘', '流', '六', '溜'],
  long: ['龙', '笼', '拢', '隆', '弄'],
  lou: ['楼', '漏', '露', '搂', '陋'],
  lu: ['路', '录', '陆', '露', '炉'],
  luan: ['乱', '卵', '峦', '挛'],
  lun: ['论', '轮', '伦', '沦'],
  luo: ['落', '罗', '逻', '裸', '络'],
  lv: ['绿', '旅', '律', '率', '滤'],
  ma: ['吗', '妈', '马', '码', '嘛'],
  mai: ['买', '卖', '迈', '埋', '脉'],
  man: ['满', '慢', '漫', '蛮', '瞒'],
  mang: ['忙', '盲', '茫', '芒', '莽'],
  mao: ['猫', '毛', '冒', '帽', '貌'],
  me: ['么', '嘛', '麽'],
  mei: ['没', '每', '美', '妹', '眉'],
  men: ['门', '们', '闷', '焖'],
  meng: ['梦', '猛', '蒙', '萌', '盟'],
  mi: ['密', '米', '迷', '秘', '蜜'],
  mian: ['面', '免', '眠', '棉', '勉'],
  miao: ['秒', '描', '妙', '苗', '瞄'],
  mie: ['灭', '蔑', '咩'],
  min: ['民', '敏', '敏', '闽', '抿'],
  ming: ['明', '名', '命', '鸣', '铭'],
  mo: ['默', '摸', '魔', '末', '莫'],
  mou: ['某', '谋', '眸'],
  mu: ['目', '木', '母', '幕', '墓'],
  na: ['那', '拿', '哪', '纳', '呐'],
  nai: ['耐', '奶', '奈', '乃'],
  nan: ['难', '男', '南', '喃'],
  nang: ['囊', '囔'],
  nao: ['脑', '闹', '恼', '挠', '淖'],
  ne: ['呢', '呐', '哪'],
  nei: ['内', '那', '馁'],
  nen: ['嫩', '恁'],
  neng: ['能'],
  ni: ['你', '呢', '泥', '拟', '逆'],
  nian: ['年', '念', '粘', '碾', '捻'],
  niang: ['娘', '酿'],
  niao: ['鸟', '尿', '袅'],
  nie: ['捏', '聂', '孽', '镊'],
  nin: ['您'],
  ning: ['宁', '凝', '拧', '柠'],
  niu: ['牛', '扭', '纽', '拗'],
  nong: ['弄', '农', '浓', '脓'],
  nu: ['怒', '努', '奴'],
  nuan: ['暖'],
  nuo: ['挪', '诺', '懦', '糯'],
  nv: ['女', '钕'],
  o: ['哦', '噢', '喔'],
  ou: ['偶', '欧', '呕', '藕'],
  pa: ['怕', '爬', '趴', '啪', '帕'],
  pai: ['拍', '排', '派', '牌', '徘'],
  pan: ['盘', '判', '盼', '攀', '叛'],
  pang: ['旁', '胖', '庞', '磅'],
  pao: ['跑', '泡', '抛', '炮', '袍'],
  pei: ['配', '陪', '赔', '佩', '培'],
  pen: ['喷', '盆'],
  peng: ['碰', '朋', '捧', '棚', '膨'],
  pi: ['皮', '批', '辟', '屁', '疲'],
  pian: ['片', '骗', '偏', '篇', '便'],
  piao: ['票', '飘', '漂', '瓢'],
  pie: ['撇', '瞥'],
  pin: ['品', '拼', '频', '贫', '聘'],
  ping: ['平', '屏', '评', '瓶', '凭'],
  po: ['破', '迫', '婆', '坡', '泼'],
  pou: ['剖', '掊'],
  pu: ['普', '铺', '扑', '谱', '瀑'],
  qi: ['起', '其', '七', '气', '奇'],
  qia: ['恰', '卡', '掐'],
  qian: ['前', '钱', '千', '签', '浅'],
  qiang: ['强', '抢', '墙', '枪', '腔'],
  qiao: ['敲', '悄', '巧', '桥', '瞧'],
  qie: ['切', '且', '窃', '怯', '茄'],
  qin: ['亲', '勤', '侵', '琴', '寝'],
  qing: ['请', '清', '轻', '情', '晴'],
  qiong: ['穷', '琼', '穹'],
  qiu: ['求', '秋', '球', '丘', '囚'],
  qu: ['去', '取', '区', '趣', '曲'],
  quan: ['全', '劝', '圈', '权', '泉'],
  que: ['却', '确', '缺', '雀', '瘸'],
  qun: ['群', '裙'],
  ran: ['然', '燃', '染', '冉'],
  rang: ['让', '嚷', '攘', '壤'],
  rao: ['绕', '扰', '饶'],
  re: ['热', '惹', '喏'],
  ren: ['人', '认', '任', '忍', '仁'],
  reng: ['仍', '扔'],
  ri: ['日'],
  rong: ['容', '融', '荣', '绒', '溶'],
  rou: ['肉', '柔', '揉'],
  ru: ['如', '入', '乳', '辱', '儒'],
  ruan: ['软', '阮'],
  rui: ['瑞', '锐', '蕊'],
  run: ['润', '闰'],
  ruo: ['若', '弱'],
  sa: ['撒', '洒', '萨'],
  sai: ['赛', '塞', '腮'],
  san: ['三', '散', '伞'],
  sang: ['丧', '嗓', '桑'],
  sao: ['扫', '嫂', '骚', '搔'],
  se: ['色', '涩', '塞'],
  sen: ['森'],
  seng: ['僧'],
  sha: ['傻', '杀', '沙', '啥', '纱'],
  shai: ['晒', '筛'],
  shan: ['山', '删', '闪', '善', '衫'],
  shang: ['上', '商', '伤', '赏', '尚'],
  shao: ['少', '烧', '稍', '哨', '勺'],
  she: ['社', '设', '舍', '射', '涉'],
  shen: ['神', '什', '身', '深', '审'],
  sheng: ['声', '生', '省', '剩', '胜'],
  shi: ['是', '时', '事', '十', '实'],
  shou: ['手', '收', '受', '首', '守'],
  shu: ['叔', '书', '数', '输', '熟'],
  shua: ['刷', '耍'],
  shuai: ['摔', '帅', '甩', '衰'],
  shuan: ['栓', '拴', '涮'],
  shuang: ['双', '爽', '霜'],
  shui: ['睡', '水', '谁', '税'],
  shun: ['顺', '瞬', '吮'],
  shuo: ['说', '硕', '烁'],
  si: ['死', '四', '思', '似', '私'],
  song: ['送', '松', '宋', '耸', '诵'],
  sou: ['搜', '艘', '馊'],
  su: ['苏', '速', '宿', '素', '诉'],
  suan: ['算', '酸', '蒜'],
  sui: ['随', '岁', '碎', '虽', '穗'],
  sun: ['损', '孙', '笋'],
  suo: ['所', '锁', '缩', '索', '琐'],
  ta: ['他', '她', '它', '踏', '塌'],
  tai: ['太', '台', '态', '抬', '泰'],
  tan: ['摊', '谈', '探', '叹', '弹'],
  tang: ['躺', '堂', '糖', '汤', '烫'],
  tao: ['淘', '逃', '套', '讨', '桃'],
  te: ['特', '忒'],
  teng: ['疼', '腾', '藤'],
  ti: ['提', '体', '题', '替', '踢'],
  tian: ['天', '填', '甜', '田', '添'],
  tiao: ['条', '跳', '调', '挑'],
  tie: ['贴', '铁', '帖'],
  ting: ['听', '停', '挺', '厅', '庭'],
  tong: ['同', '通', '痛', '统', '童'],
  tou: ['偷', '头', '透', '投'],
  tu: ['图', '突', '土', '涂', '吐'],
  tuan: ['团', '湍'],
  tui: ['退', '推', '腿', '颓'],
  tun: ['吞', '屯', '囤'],
  tuo: ['拖', '脱', '托', '妥', '陀'],
  wa: ['哇', '挖', '瓦', '娃', '袜'],
  wai: ['外', '歪', '崴'],
  wan: ['晚', '完', '玩', '万', '碗'],
  wang: ['网', '忘', '往', '望', '王'],
  wei: ['为', '位', '微', '围', '未'],
  wen: ['问', '文', '闻', '稳', '温'],
  weng: ['翁', '嗡', '瓮'],
  wo: ['我', '卧', '握', '窝', '喔'],
  wu: ['无', '屋', '五', '物', '误'],
  xi: ['西', '息', '细', '喜', '洗'],
  xia: ['下', '吓', '夏', '瞎', '狭'],
  xian: ['先', '现', '线', '显', '险'],
  xiang: ['想', '向', '像', '响', '箱'],
  xiao: ['小', '笑', '校', '消', '晓'],
  xie: ['写', '些', '鞋', '谢', '斜'],
  xin: ['心', '新', '信', '辛', '欣'],
  xing: ['行', '醒', '星', '兴', '姓'],
  xiong: ['兄', '胸', '凶', '熊', '雄'],
  xiu: ['修', '休', '秀', '羞', '袖'],
  xu: ['需', '许', '续', '虚', '序'],
  xuan: ['选', '悬', '旋', '宣', '炫'],
  xue: ['学', '雪', '血', '削', '穴'],
  xun: ['寻', '讯', '训', '询', '迅'],
  ya: ['呀', '压', '牙', '押', '鸭'],
  yan: ['眼', '研', '严', '演', '烟'],
  yang: ['样', '阳', '养', '洋', '央'],
  yao: ['要', '摇', '药', '咬', '腰'],
  ye: ['也', '夜', '业', '叶', '爷'],
  yi: ['一', '以', '已', '意', '医'],
  yin: ['因', '音', '阴', '引', '隐'],
  ying: ['应', '影', '硬', '营', '迎'],
  yo: ['哟', '唷'],
  yong: ['用', '永', '涌', '拥', '勇'],
  you: ['有', '又', '右', '游', '友'],
  yu: ['于', '雨', '宇', '语', '遇'],
  yuan: ['原', '远', '院', '元', '愿'],
  yue: ['月', '越', '约', '阅', '乐'],
  yun: ['云', '运', '晕', '允', '韵'],
  za: ['咋', '砸', '杂'],
  zai: ['在', '再', '载', '灾', '仔'],
  zan: ['咱', '暂', '赞', '攒'],
  zang: ['脏', '葬', '藏'],
  zao: ['早', '糟', '造', '澡', '噪'],
  ze: ['则', '责', '择', '泽'],
  zei: ['贼'],
  zen: ['怎', '谮'],
  zeng: ['增', '曾', '赠'],
  zha: ['炸', '扎', '眨', '渣', '闸'],
  zhai: ['宅', '摘', '窄', '债'],
  zhan: ['站', '占', '战', '沾', '展'],
  zhang: ['张', '长', '章', '涨', '账'],
  zhao: ['找', '照', '赵', '招', '着'],
  zhe: ['这', '着', '者', '折', '遮'],
  zhen: ['真', '阵', '镇', '针', '震'],
  zheng: ['正', '整', '证', '挣', '争'],
  zhi: ['只', '知', '直', '之', '址'],
  zhong: ['中', '重', '钟', '种', '终'],
  zhou: ['周', '州', '洲', '皱', '骤'],
  zhu: ['住', '主', '注', '助', '嘱'],
  zhua: ['抓', '爪'],
  zhuai: ['拽'],
  zhuan: ['转', '专', '传', '砖', '赚'],
  zhuang: ['装', '撞', '状', '壮', '庄'],
  zhui: ['追', '坠', '缀', '锥'],
  zhun: ['准', '谆'],
  zhuo: ['桌', '捉', '着', '琢', '拙'],
  zi: ['字', '自', '子', '资', '紫'],
  zong: ['总', '纵', '踪', '宗', '综'],
  zou: ['走', '奏', '揍'],
  zu: ['租', '组', '足', '阻', '族'],
  zuan: ['钻', '攥'],
  zui: ['最', '嘴', '罪', '醉'],
  zun: ['尊', '遵'],
  zuo: ['做', '作', '坐', '左', '昨'],
};

const ALL_SYLLABLES = Object.keys(SYLLABLE_CHARS);

export interface SogouImeToken {
  kind: 'cjk' | 'raw';
  text: string;
}

export interface SogouKeystrokeFrame {
  displayPinyin: string; // e.g. "lao'zh"
  candidates: string[]; // 5 realistic candidates
}

/**
 * Checks whether a string contains any Chinese Hanzi characters.
 */
export function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

interface WordSegmenter {
  segment(input: string): Iterable<{ segment: string }>;
}

const IntlWithSegmenter = Intl as typeof Intl & {
  Segmenter?: new (locale: string, options: { granularity: 'word' }) => WordSegmenter;
};

const zhWordSegmenter: WordSegmenter | null =
  typeof Intl !== 'undefined' && typeof IntlWithSegmenter.Segmenter === 'function'
    ? new IntlWithSegmenter.Segmenter('zh-CN', { granularity: 'word' })
    : null;

/**
 * Splits a mixed Chinese/ASCII/punctuation string into realistic Sogou Pinyin word chunks.
 * Uses Intl.Segmenter('zh-CN', { granularity: 'word' }) so multi-character Chinese words
 * (e.g. "尴尬", "笔记本", "保修单", "电脑城") are NEVER torn apart across two Sogou commits!
 */
export function segmentForSogouIme(text: string): SogouImeToken[] {
  const out: SogouImeToken[] = [];
  const regex = /([\u4e00-\u9fff]+)|([^\u4e00-\u9fff]+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match[1]) {
      const cjk = match[1];
      const rawWords: string[] = [];

      if (zhWordSegmenter) {
        for (const seg of zhWordSegmenter.segment(cjk)) {
          if (seg.segment) rawWords.push(seg.segment);
        }
      } else {
        // Fallback if Intl.Segmenter unavailable
        for (let i = 0; i < cjk.length; i += 2) {
          rawWords.push(cjk.slice(i, i + 2));
        }
      }

      // Keep every multi-character word intact! Only merge adjacent single-char function words
      // (up to 3 chars) or pair a standalone single char with a short 2-char word when <= 3 chars,
      // never breaking a real word in half.
      let i = 0;
      while (i < rawWords.length) {
        const w = rawWords[i];
        if (w.length >= 2) {
          // If an idiom/long word is > 4 chars, split cleanly at 2..3 char boundaries
          if (w.length > 4) {
            for (let k = 0; k < w.length; k += 2) {
              out.push({ kind: 'cjk', text: w.slice(k, k + 2) });
            }
          } else {
            out.push({ kind: 'cjk', text: w });
          }
          i += 1;
        } else {
          // Merge consecutive single-character words (e.g., "我" + "没" + "有" -> "我没有") up to 3 chars
          let merged = w;
          let j = i + 1;
          while (j < rawWords.length && rawWords[j].length === 1 && merged.length < 3) {
            merged += rawWords[j];
            j += 1;
          }
          out.push({ kind: 'cjk', text: merged });
          i = j;
        }
      }
    } else if (match[2]) {
      out.push({ kind: 'raw', text: match[2] });
    }
  }
  return out;
}

function getCharsForPrefix(prefix: string, exclude: Set<string>, limit: number): string[] {
  const res: string[] = [];
  const exact = SYLLABLE_CHARS[prefix];
  if (exact) {
    for (const ch of exact) {
      if (!exclude.has(ch)) {
        res.push(ch);
        exclude.add(ch);
        if (res.length >= limit) return res;
      }
    }
  }
  for (const syl of ALL_SYLLABLES) {
    if (syl.startsWith(prefix) && syl !== prefix) {
      const list = SYLLABLE_CHARS[syl];
      if (list && list[0] && !exclude.has(list[0])) {
        res.push(list[0]);
        exclude.add(list[0]);
        if (res.length >= limit) return res;
      }
    }
  }
  return res;
}

/**
 * Builds realistic keystroke-by-keystroke Sogou Pinyin composition frames for a Chinese phrase.
 */
export function buildSogouFrames(phrase: string): SogouKeystrokeFrame[] {
  const chars = Array.from(phrase);
  const rawSyllables = pinyin(phrase, { toneType: 'none', type: 'array', v: true });
  const syllables = rawSyllables.map((s) => s.toLowerCase().replace(/[^a-z]/g, '') || 'a');

  const frames: SogouKeystrokeFrame[] = [];
  let completedSyllables: string[] = [];

  for (let sIdx = 0; sIdx < syllables.length; sIdx++) {
    const syl = syllables[sIdx];
    for (let cIdx = 1; cIdx <= syl.length; cIdx++) {
      const curPart = syl.slice(0, cIdx);
      const displayPinyin =
        completedSyllables.length > 0
          ? `${completedSyllables.join("'")}'${curPart}`
          : curPart;

      const candidates: string[] = [];
      const seen = new Set<string>();
      const pushUnique = (item: string) => {
        if (!item || seen.has(item)) return;
        seen.add(item);
        candidates.push(item);
      };

      if (sIdx === 0) {
        // Still typing first syllable: if it's a single-char phrase or fully typed 1st syllable, prioritize the actual char
        const firstChar = chars[0];
        if (cIdx >= Math.min(2, syl.length)) {
          pushUnique(chars.length === 1 ? phrase : firstChar);
        }
        const extras = getCharsForPrefix(curPart, new Set(seen), 5);
        for (const ch of extras) pushUnique(ch);
        if (candidates.length === 0) pushUnique(firstChar);
      } else {
        // Typing 2nd..Nth syllable: Sogou smartly predicts the target phrase at candidate #1!
        const partialPhrase = chars.slice(0, sIdx + 1).join('');
        pushUnique(sIdx === syllables.length - 1 ? phrase : partialPhrase);

        // Build plausible homophone phrase distractors by swapping the last character with same-syllable homophones
        const prefixChars = chars.slice(0, sIdx).join('');
        const lastHomophones = getCharsForPrefix(curPart, new Set([chars[sIdx]]), 4);
        for (const alt of lastHomophones) {
          if (candidates.length >= 4) break;
          pushUnique(`${prefixChars}${alt}`);
        }
        // Also include the leading single character as candidate #5 (classic Sogou behavior)
        const firstExtras = getCharsForPrefix(syllables[0], new Set(seen), 3);
        for (const ch of firstExtras) {
          if (candidates.length >= 5) break;
          pushUnique(ch);
        }
      }

      frames.push({
        displayPinyin,
        candidates: candidates.slice(0, 5),
      });
    }
    completedSyllables = [...completedSyllables, syl];
  }

  return frames;
}

/**
 * Measures the exact text caret pixel coordinates inside an <input> or <textarea>,
 * mapped cleanly into CameraStage logical coordinates so the Sogou candidate popup
 * floats right underneath the active typing position (even when zoomed!).
 */
export function measureCaretStagePosition(
  el: HTMLElement,
  stageEl: HTMLDivElement | null
): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  const sRect = stageEl?.getBoundingClientRect();
  const curScale = stageEl && sRect ? sRect.width / (stageEl.offsetWidth || window.innerWidth || 1) : 1;

  const toStage = (clientX: number, clientY: number) => ({
    x: sRect ? (clientX - sRect.left) / curScale : clientX,
    y: sRect ? (clientY - sRect.top) / curScale : clientY,
  });

  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return toStage(rect.left + 12, rect.bottom + 4);
  }

  const cs = window.getComputedStyle(el);
  const mirror = document.createElement('div');
  const styleProps = [
    'boxSizing',
    'width',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'textTransform',
    'wordBreak',
    'overflowWrap',
  ] as const;

  mirror.style.position = 'fixed';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.left = '-9999px';
  mirror.style.top = '0';
  mirror.style.whiteSpace = el instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre';

  for (const prop of styleProps) {
    mirror.style[prop] = cs[prop];
  }

  const selPos = el.selectionEnd ?? el.value.length;
  const before = el.value.slice(0, selPos);
  mirror.textContent = before;

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);

  document.body.appendChild(mirror);
  const markerLeft = marker.offsetLeft;
  const markerTop = marker.offsetTop;
  const markerHeight = marker.offsetHeight || parseFloat(cs.lineHeight) || 16;
  document.body.removeChild(mirror);

  const stageLeft = sRect ? (rect.left - sRect.left) / curScale : rect.left;
  const stageTop = sRect ? (rect.top - sRect.top) / curScale : rect.top;

  const rawX = stageLeft + markerLeft - el.scrollLeft - 14;
  const rawY = stageTop + markerTop - el.scrollTop + markerHeight - 6;

  // Keep popup comfortably inside the stage viewport
  const maxW = stageEl?.offsetWidth || window.innerWidth;
  const maxH = stageEl?.offsetHeight || window.innerHeight;
  return {
    x: Math.max(0, Math.min(maxW - 360, rawX)),
    y: Math.max(4, Math.min(maxH - 122, rawY)),
  };
}

/**
 * Measures the exact stage-space (x, y, height) of an <input>/<textarea> caret at charIndex
 * without clamping to Sogou popup bounds — used for Screenlife V2 macro caret tracking & selection sweeps.
 */
export function measureInputCharStagePoint(
  el: HTMLElement,
  stageEl: HTMLDivElement | null,
  charIndex?: number
): { x: number; y: number; lineHeight: number } {
  const rect = el.getBoundingClientRect();
  const sRect = stageEl?.getBoundingClientRect();
  const curScale = stageEl && sRect ? sRect.width / (stageEl.offsetWidth || window.innerWidth || 1) : 1;

  const stageLeft = sRect ? (rect.left - sRect.left) / curScale : rect.left;
  const stageTop = sRect ? (rect.top - sRect.top) / curScale : rect.top;

  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return {
      x: stageLeft + rect.width / (2 * curScale),
      y: stageTop + rect.height / (2 * curScale),
      lineHeight: 16,
    };
  }

  const cs = window.getComputedStyle(el);
  const mirror = document.createElement('div');
  const styleProps = [
    'boxSizing',
    'width',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'textTransform',
    'wordBreak',
    'overflowWrap',
  ] as const;

  mirror.style.position = 'fixed';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.left = '-9999px';
  mirror.style.top = '0';
  mirror.style.whiteSpace = el instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre';

  for (const prop of styleProps) {
    mirror.style[prop] = cs[prop];
  }

  const idx = charIndex !== undefined ? Math.max(0, Math.min(el.value.length, charIndex)) : (el.selectionEnd ?? el.value.length);
  mirror.textContent = el.value.slice(0, idx);

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);

  document.body.appendChild(mirror);
  const markerLeft = marker.offsetLeft;
  const markerTop = marker.offsetTop;
  const lineHeight = marker.offsetHeight || parseFloat(cs.lineHeight) || 16;
  document.body.removeChild(mirror);

  return {
    x: stageLeft + markerLeft - el.scrollLeft,
    y: stageTop + markerTop - el.scrollTop + lineHeight / 2,
    lineHeight,
  };
}

/**
 * Measures the bounding box (in stage coordinates) of a character range [start, end] inside an <input>/<textarea>.
 */
export function measureInputRangeStageRect(
  el: HTMLInputElement | HTMLTextAreaElement,
  stageEl: HTMLDivElement | null,
  start: number,
  end: number
): { x: number; y: number; width: number; height: number } {
  const p1 = measureInputCharStagePoint(el, stageEl, start);
  const p2 = measureInputCharStagePoint(el, stageEl, end);
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y - p1.lineHeight / 2, p2.y - p2.lineHeight / 2);
  const maxY = Math.max(p1.y + p1.lineHeight / 2, p2.y + p2.lineHeight / 2);
  return {
    x: minX,
    y: minY,
    width: Math.max(16, maxX - minX),
    height: Math.max(p1.lineHeight, maxY - minY),
  };
}
