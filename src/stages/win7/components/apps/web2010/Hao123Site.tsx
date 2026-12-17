import React, { useState } from 'react';
import type { Web2010SiteProps } from './types';

const SCH_TABS = ['网页', 'MP3', '视频', '图片', '贴吧', '知道', '新闻'];

const HOT_SITES: Array<{ label: string; target?: string; query?: string; cls?: 'accent' | 'hot' }> = [
  { label: '百 度', target: 'baidu', cls: 'accent' },
  { label: '新 浪', target: 'baidu', query: '新浪' },
  { label: '搜 狐', target: 'sohu', cls: 'accent' },
  { label: '腾 讯', target: 'qq', cls: 'accent' },
  { label: '网 易', target: 'baidu', query: '网易' },
  { label: '谷 歌', target: 'baidu', query: 'Google' },
  { label: '百度贴吧', target: 'tieba', cls: 'hot' },
  { label: 'QQ空间', target: 'qzone', cls: 'accent' },
  { label: 'Discuz论坛', target: 'discuz', cls: 'hot' },
  { label: 'A岛匿名版', target: 'aisland', cls: 'hot' },
  { label: '凤 凰 网', target: 'qq' },
  { label: '新华网', target: 'qq' },
  { label: '淘 宝 网', target: 'baidu', query: '淘宝', cls: 'hot' },
  { label: '人人网', target: 'qzone' },
  { label: '开心网', target: 'qzone' },
  { label: '优 酷 网', target: 'baidu', query: '优酷' },
  { label: '土 豆 网', target: 'baidu', query: '土豆' },
  { label: '迅雷看看', target: 'baidu', query: '迅雷看看' },
  { label: '4399小游戏', target: 'discuz' },
  { label: '7k7k游戏', target: 'discuz' },
  { label: '穿越火线', target: 'discuz', cls: 'accent' },
  { label: '17173', target: 'discuz' },
  { label: '起点中文', target: 'baidu', query: '起点中文网' },
  { label: '当 当 网', target: 'baidu', query: '当当网' },
  { label: '东方财富', target: 'baidu', query: '东方财富' },
  { label: '58 同城', target: 'baidu', query: '58同城' },
  { label: '赶 集 网', target: 'baidu', query: '赶集网' },
  { label: '天涯社区', target: 'tieba' },
  { label: '猫扑大杂烩', target: 'tieba' },
  { label: '太平洋电脑', target: 'discuz' },
];

const SORT_ROWS: Array<{ cat: string; items: Array<{ label: string; target: string; query?: string }> }> = [
  {
    cat: '社 区',
    items: [
      { label: '百度贴吧', target: 'tieba' },
      { label: '星火Discuz', target: 'discuz' },
      { label: 'A岛匿名版', target: 'aisland' },
      { label: 'QQ空间', target: 'qzone' },
      { label: '天涯社区', target: 'tieba' },
      { label: '豆 瓣', target: 'baidu', query: '豆瓣' },
    ],
  },
  {
    cat: '游 戏',
    items: [
      { label: '4399小游戏', target: 'discuz' },
      { label: '穿越火线', target: 'discuz' },
      { label: '地下城与勇士', target: 'discuz' },
      { label: '魔兽世界', target: 'tieba' },
      { label: '17173', target: 'discuz' },
      { label: '多玩游戏', target: 'discuz' },
    ],
  },
  {
    cat: '视 频',
    items: [
      { label: '优 酷 网', target: 'baidu', query: '优酷' },
      { label: '土 豆 网', target: 'baidu', query: '土豆' },
      { label: '迅雷看看', target: 'baidu', query: '迅雷看看' },
      { label: 'AcFun', target: 'aisland' },
      { label: '奇艺高清', target: 'baidu', query: '奇艺' },
      { label: 'PPTV', target: 'baidu', query: 'PPTV' },
    ],
  },
  {
    cat: '音 乐',
    items: [
      { label: '百度MP3', target: 'baidu', query: '周杰伦 跨时代' },
      { label: 'QQ音乐', target: 'baidu', query: 'QQ音乐' },
      { label: '酷狗音乐', target: 'baidu', query: '酷狗' },
      { label: '一听音乐', target: 'baidu', query: '一听音乐' },
      { label: '酷我音乐', target: 'baidu', query: '酷我' },
      { label: '搜狗音乐', target: 'baidu', query: '搜狗音乐' },
    ],
  },
  {
    cat: '新 闻',
    items: [
      { label: '腾讯新闻', target: 'qq' },
      { label: '新浪新闻', target: 'qq' },
      { label: '百度新闻', target: 'baidu', query: '2010 新闻' },
      { label: '凤凰资讯', target: 'qq' },
      { label: '搜狐新闻', target: 'sohu' },
      { label: '网易新闻', target: 'qq' },
    ],
  },
  {
    cat: '购 物',
    items: [
      { label: '淘 宝 网', target: 'baidu', query: '淘宝' },
      { label: '淘宝商城', target: 'baidu', query: '淘宝商城' },
      { label: '京东商城', target: 'baidu', query: '京东商城' },
      { label: '卓越亚马逊', target: 'baidu', query: '卓越网' },
      { label: '当 当 网', target: 'baidu', query: '当当网' },
      { label: '拍 拍 网', target: 'qq' },
    ],
  },
  {
    cat: '小 说',
    items: [
      { label: '起点中文', target: 'baidu', query: '起点' },
      { label: '小说阅读网', target: 'tieba' },
      { label: '潇湘书院', target: 'tieba' },
      { label: '晋江文学', target: 'tieba' },
      { label: '红袖添香', target: 'tieba' },
      { label: '纵横中文', target: 'tieba' },
    ],
  },
  {
    cat: '动 漫',
    items: [
      { label: 'A岛动画版', target: 'aisland' },
      { label: '有妖气', target: 'aisland' },
      { label: '火影忍者', target: 'tieba' },
      { label: '海贼王', target: 'tieba' },
      { label: '贪婪大陆', target: 'aisland' },
      { label: '动漫之家', target: 'aisland' },
    ],
  },
  {
    cat: '软 件',
    items: [
      { label: '天空软件站', target: 'discuz' },
      { label: '华军软件园', target: 'discuz' },
      { label: '太平洋下载', target: 'discuz' },
      { label: '多特软件', target: 'discuz' },
      { label: '中关村在线', target: 'discuz' },
      { label: '驱 动 之 家', target: 'discuz' },
    ],
  },
];

export const Hao123Site: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [schTab, setSchTab] = useState('网页');
  const [query, setQuery] = useState('');
  const [mailUser, setMailUser] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (schTab === '贴吧') {
      onNavigate('tieba', query.trim() || undefined);
    } else {
      onNavigate('baidu', query.trim() || '2010');
    }
  };

  return (
    <div className="w10-hao">
      {/* Top User Bar */}
      <div className="w10-hao-usrbar">
        <div className="w10-hao-wrap w10-hao-usrbar-in">
          <div>
            北京 <b>晴 18℃～7℃</b> &nbsp; 明天 多云 19℃～8℃ &nbsp;
            <button type="button" className="w10-hao-link" style={{ color: '#666' }}>[切换城市]</button>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="w10-hao-link" style={{ color: '#b42200', fontWeight: 700 }}>
              ★ 设 hao123 为首页
            </button>
            <button type="button" className="w10-hao-link" style={{ color: '#666' }}>加入收藏</button>
            <button type="button" className="w10-hao-link" style={{ color: '#666' }}>留言反馈</button>
          </div>
        </div>
      </div>

      <div className="w10-hao-wrap">
        {/* Logo + Date + Quick Mail Login */}
        <div className="w10-hao-mail">
          <img src="/web2010/hao123_logo.gif" alt="hao123网址之家" width={168} height={63} />
          <div className="w10-hao-date">
            <div style={{ fontWeight: 700, color: '#205001' }}>2010年10月18日 星期一</div>
            <div style={{ color: '#666' }}>庚寅年 九月十一</div>
          </div>
          <form
            className="w10-hao-mailform"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <span style={{ color: '#666' }}>邮箱：</span>
            <input
              type="text"
              placeholder="用户名"
              value={mailUser}
              onChange={(e) => setMailUser(e.target.value)}
              style={{ width: 140 }}
            />
            <span style={{ color: '#666' }}>选择：</span>
            <select style={{ width: 148 }}>
              <option>@163.com 网易</option>
              <option>@qq.com 腾讯</option>
              <option>@126.com 网易</option>
              <option>@sina.com 新浪</option>
            </select>
          </form>
        </div>

        {/* Search Tabs + Baidu Search Bar */}
        <div className="w10-hao-sch-tabs">
          {SCH_TABS.map((t) => (
            <button
              key={t}
              type="button"
              className={`w10-hao-sch-tab ${schTab === t ? 'active' : ''}`}
              onClick={() => setSchTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <form className="w10-hao-sch-bar" onSubmit={handleSearch}>
          <img
            src="/web2010/baidu_logo_sm.gif"
            alt="百度"
            height={26}
            style={{ cursor: 'var(--w7-cur-pointer, pointer)' }}
            onClick={() => onNavigate('baidu')}
          />
          <input
            type="text"
            className="w10-bd-kw"
            style={{ flex: 1, maxWidth: 420 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`百度${schTab}搜索...`}
          />
          <button type="submit" className="w10-bd-su">百度一下</button>
          <div style={{ display: 'flex', gap: 10, fontSize: 12, marginLeft: 4 }}>
            <button type="button" className="w10-hao-link" style={{ color: '#cc0000' }} onClick={() => onNavigate('tieba')}>
              402宿舍贴吧
            </button>
            <button type="button" className="w10-hao-link" style={{ color: '#108410' }} onClick={() => onNavigate('aisland')}>
              A岛匿名版
            </button>
          </div>
        </form>

        {/* Main 2-Column Layout */}
        <div className="w10-hao-grid">
          <aside className="w10-hao-aside">
            <div className="w10-hao-aside-in">
              <div className="w10-hao-aside-h">实用查询</div>
              <div className="w10-hao-aside-links">
                {['万年历', '天气预报', '列车时刻', '公交查询', '手机归属', '快递查询', '在线翻译', '彩票开奖', '股票行情', '违章查询', '身份证', 'IP查询'].map((x) => (
                  <button key={x} type="button" className="w10-hao-link" onClick={() => onNavigate('baidu', x)}>{x}</button>
                ))}
              </div>
              <div className="w10-hao-aside-h">生活娱乐</div>
              <div className="w10-hao-aside-links">
                {['小游戏', '电影', '电视剧', '音乐', '小说', '动漫', '笑话', '星座', '团购', '招聘', '房产', '汽车'].map((x) => (
                  <button key={x} type="button" className="w10-hao-link" onClick={() => onNavigate(x === '动漫' ? 'aisland' : x === '小游戏' ? 'discuz' : 'baidu', x)}>{x}</button>
                ))}
              </div>
              <div className="w10-hao-aside-h">地方服务</div>
              <div className="w10-hao-aside-links">
                {['北京', '上海', '广东', '江苏', '浙江', '四川', '湖北', '山东', '福建'].map((x) => (
                  <button key={x} type="button" className="w10-hao-link" onClick={() => onNavigate('baidu', `${x} 本地`)}>{x}</button>
                ))}
              </div>
              <div className="w10-hao-aside-h">直达站点</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                <button type="button" className="w10-hao-link" style={{ color: '#108410', fontWeight: 700 }} onClick={() => onNavigate('baidu')}>• 百度搜索 (2010)</button>
                <button type="button" className="w10-hao-link" style={{ color: '#cc0000', fontWeight: 700 }} onClick={() => onNavigate('tieba')}>• 百度贴吧 (2010)</button>
                <button type="button" className="w10-hao-link" style={{ color: '#246bb8', fontWeight: 700 }} onClick={() => onNavigate('discuz')}>• Discuz! X1.5 论坛</button>
                <button type="button" className="w10-hao-link" style={{ color: '#800000', fontWeight: 700 }} onClick={() => onNavigate('aisland')}>• A岛匿名版 (kukuku)</button>
              </div>
            </div>
          </aside>

          <main className="w10-hao-main">
            {/* Famous Sites Box */}
            <div className="w10-hao-hot">
              <div className="w10-hao-hot-grid">
                {HOT_SITES.map((s) => (
                  <div key={s.label} className={`w10-hao-hot-cell ${s.cls || ''}`}>
                    <button
                      type="button"
                      className="w10-hao-link"
                      onClick={() => onNavigate(s.target || 'baidu', s.query)}
                    >
                      {s.label}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Middle Promo Strip */}
            <div className="w10-hao-mid">
              <button type="button" className="w10-hao-link" onClick={() => onNavigate('tieba')}>李毅吧</button>
              <button type="button" className="w10-hao-link" onClick={() => onNavigate('tieba')}>穿越火线吧</button>
              <button type="button" className="w10-hao-link" onClick={() => onNavigate('discuz')}>CF 战队招募</button>
              <button type="button" className="w10-hao-link" onClick={() => onNavigate('aisland')}>怪谈匿名版</button>
              <button type="button" className="w10-hao-link" onClick={() => onNavigate('baidu', '周杰伦 跨时代')}>周杰伦《跨时代》</button>
            </div>

            {/* Classified Directory Table */}
            <table className="w10-hao-sort">
              <tbody>
                {SORT_ROWS.map((row) => (
                  <tr key={row.cat}>
                    <th>{row.cat}</th>
                    {row.items.map((it) => (
                      <td key={it.label}>
                        <button
                          type="button"
                          className="w10-hao-link"
                          onClick={() => onNavigate(it.target, it.query)}
                        >
                          {it.label}
                        </button>
                      </td>
                    ))}
                    <td className="more">
                      <button type="button" className="w10-hao-link" onClick={() => onNavigate('baidu', row.cat)}>
                        更多&gt;&gt;
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </main>
        </div>

        <div style={{ textAlign: 'center', color: '#666', fontSize: 12, marginTop: 14, paddingTop: 8, borderTop: '1px solid #cce8b3' }}>
          关于 hao123 | 挑错有礼 | 网站收录 | 版权声明 &nbsp; 京ICP证030173号 &copy;2010 Baidu
        </div>
      </div>
    </div>
  );
};
