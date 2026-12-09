# Kokonut UI

The director studio uses Kokonut UI and its shadcn/ui primitives. Use the installed components for its controls. Keep studio styles in the studio entry so the simulated desktop uses its own styles.

- Check the Kokonut UI catalog at https://kokonutui.com/llms.txt before creating an interactive component.
- Install components with `shadcn add @kokonutui/<name>` through the project's package manager. The registry is configured in `components.json`.
- Use shadcn/ui primitives for controls without a suitable Kokonut UI component. Customize installed components in place when needed.
- Kokonut UI documentation pages expose Markdown at the same path with `.md` appended.
