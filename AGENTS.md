# Kokonut UI

The director studio uses Kokonut UI and its shadcn/ui primitives. Use the installed components for its controls. Keep studio styles in the studio entry so the simulated desktop uses its own styles.

- Use a component library for all user-facing interactive controls across the project. Prefer existing Kokonut UI and shadcn/ui components. Use another component library when it better fits the interaction. Native elements rendered internally by a library are fine. Do not build new controls directly from unwrapped browser widgets or native browser dialogs.
- Check the Kokonut UI catalog at https://kokonutui.com/llms.txt before creating an interactive component.
- Install components with `shadcn add @kokonutui/<name>` through the project's package manager. The registry is configured in `components.json`.
- Use shadcn/ui primitives for controls without a suitable Kokonut UI component. Customize installed components in place when needed.
- Kokonut UI documentation pages expose Markdown at the same path with `.md` appended.

# Studio 设计规范

所有新增、修改和评审的 Studio 界面都遵循入戏的 **Google in the AI Era** 设计规范，涵盖登录、体验版、创作、管理页、编辑器、子页面、弹窗、菜单和移动端。动手前读[页面选型与验收](docs/google-ai-era-design.md#studio-设计规范)。涉及彩色功能图标时，另读[自发光图标规则](docs/google-ai-era-icons.md)。

- **先设计静止的结果。** 关掉动效后，仍能看清当前对象、谁在处理、结果在哪里、下一步能做什么。阅读、挑选素材和剪辑时让作品占主位。
- **共用框架，按任务排版。** 管理页复用 `StudioPageFrame`，通用弹窗复用 `StudioModal`，沿用 Studio 主题、角色色、菜单与焦点样式。共享改动落到共用组件。保持标题和主操作对齐，内容区按作品、目录、对话或时间轴组织。
- **让光解释变化。** 用局部弥散光、沿边高光和短暂的波浪点阵表达唤醒、交接与反馈。动效跟随真实状态，能打断、能退场，不延迟操作。避免常驻彩虹光、厚描边和重复点阵。图标由形状自身发光，透色跟随后层轮廓。
- **保留创作与演出的边界。** 预览外壳属于 Studio。舞台画面、公开回放内容和导出成片保留作品的视觉语言。不要把 Studio 样式带入模拟器。
- **按改动验收。** 在实际界面检查深浅色、桌面与手机、键盘焦点和减少动态效果。动效要看中间帧与收尾。交付时说明已验证的场景和缺口，视觉变化提供截图或动图。

# Professional crew upgrade

- Follow [the development plan](docs/plans/professional-crew-development-plan.md) when implementing the seven-role production workflow. It records the accepted expert report, dependencies, acceptance criteria, and progress.
- The user explicitly excludes historical data compatibility. Rebuild the affected domain schemas as needed; do not add legacy role mappings, data migrations, dual readers, or old-protocol fallback paths. Do not clear live data as part of planning.
