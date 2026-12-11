# Kokonut UI

The director studio uses Kokonut UI and its shadcn/ui primitives. Use the installed components for its controls. Keep studio styles in the studio entry so the simulated desktop uses its own styles.

- Use a component library for all user-facing interactive controls across the project. Prefer existing Kokonut UI and shadcn/ui components. Use another component library when it better fits the interaction. Native elements rendered internally by a library are fine. Do not build new controls directly from unwrapped browser widgets or native browser dialogs.
- Check the Kokonut UI catalog at https://kokonutui.com/llms.txt before creating an interactive component.
- Install components with `shadcn add @kokonutui/<name>` through the project's package manager. The registry is configured in `components.json`.
- Use shadcn/ui primitives for controls without a suitable Kokonut UI component. Customize installed components in place when needed.
- Kokonut UI documentation pages expose Markdown at the same path with `.md` appended.

# Professional crew upgrade

- Follow [the development plan](docs/plans/professional-crew-development-plan.md) when implementing the seven-role production workflow. It records the accepted expert report, dependencies, acceptance criteria, and progress.
- The user explicitly excludes historical data compatibility. Rebuild the affected domain schemas as needed; do not add legacy role mappings, data migrations, dual readers, or old-protocol fallback paths. Do not clear live data as part of planning.
