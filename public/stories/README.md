# 剧本工程目录 (`public/stories/`)

每个剧本都是一个独立的子文件夹，方便与代码仓库一起版本管理：

```text
public/stories/
├── index.json               # 注册所有可用剧本文件夹 ID
└── <story-id>/
    ├── story.json           # 剧本元信息（标题、描述、入口脚本名）
    ├── story.jsonl          # JSONL 编排主剧本
    └── assets/              # 该剧本专属资源（头像、壁纸、BGM/配音等）
        ├── avatar-os.png
        ├── avatar-me.png
        ├── avatar-friend.png
        ├── wallpaper.jpg
        └── bgm.mp3
```

## 在 `story.jsonl` 中引用本地资源

导演引擎会自动将相对路径 `./assets/...` 解析到当前剧本文件夹 `/stories/<story-id>/assets/...`：

- **Win7 系统用户头像**：`{"op":"os.config","username":"小宇","userAvatarUrl":"./assets/avatar-os.png"}`
- **桌面自定义壁纸**：`{"op":"os.wallpaper","url":"./assets/wallpaper.jpg"}` 或 `{"op":"scene","wallpaperUrl":"./assets/wallpaper.jpg"}`
- **我的 QQ 头像**：`{"op":"qq.profile","nickname":"我","avatarUrl":"./assets/avatar-me.png"}`
- **好友自定义头像**：`{"op":"qq.friends","mode":"replace","friends":[{"id":"c-1","nickname":"对方","avatarUrl":"./assets/avatar-friend.png"}]}`
- **背景音乐 / 旁白音频**：`{"op":"audio.play","src":"./assets/bgm.mp3","id":"bgm","volume":0.5,"loop":true}` / `{"op":"audio.stop","id":"bgm"}`

## 新增一个剧本

1. 新建文件夹 `public/stories/<new-id>/` 及 `story.json`、`story.jsonl`、`assets/`。
2. 将 `"<new-id>"` 加入 `public/stories/index.json` 的 `"stories"` 数组。
3. 在导演台下拉框中选择该剧本；在编辑器修改 `story.jsonl` 后，点击导演台「重载」按钮即可立即刷新，无需刷新整页。
