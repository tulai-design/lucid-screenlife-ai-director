import { demoWorkspace } from './demoConfig.ts';
import { brief, demoCut, endings, title } from './demoStory.ts';
import { addProjectFiles, createEpisode, createProject, defaultEpisodeId, listChats, saveProjectNote, updateChat, updateEpisode } from './projectStore.ts';
import { sampleProject as projectId, samples } from './demoFlow.ts';

let opening: Promise<void> | undefined;
export function prepareDemo() {
  if (!demoWorkspace) throw Error('请从体验入口打开示例项目');
  return opening ??= seed();
}

async function seed() {
  const initial = new URLSearchParams(location.search).get('ending') === 'surprise' ? 'surprise' : 'promise';
  const alternate = initial === 'promise' ? 'surprise' : 'promise';
  await createProject({
    id: projectId, stageId: 'galgame', title, description: brief, updatedAt: Date.now(), baseUrl: null, bundledAssets: [],
  }, { script: demoCut(initial).script });
  const [first] = await listChats(projectId);
  const other = await createEpisode(projectId, endings[alternate].label, endings[alternate].text);
  await updateEpisode(projectId, other.episode.id, episode => ({ ...episode, script: demoCut(alternate).script }));
  await updateEpisode(projectId, defaultEpisodeId(projectId), episode => ({ ...episode, title: endings[initial].label, summary: endings[initial].text }));
  await updateChat(projectId, other.chat.id, chat => ({ ...chat, title: '另一种结局', members: ['writer', 'cinematographer'], messages: [
    { id: crypto.randomUUID(), role: 'user', text: brief },
    { id: crypto.randomUUID(), role: 'assistant', member: 'writer', text: `林晚合上手里的小本子，笑着抬起眼。\n\n> ${endings[alternate].text}` },
    { id: crypto.randomUUID(), role: 'assistant', member: 'director', text: '这个结尾放在第二集。打开舞台，可以对比最后一句的时钟铃声与星芒/故障反差。' },
  ] }));
  await updateChat(projectId, first.id, chat => ({ ...chat, members: ['writer', 'cinematographer', 'sound_designer'] }));
  await saveProjectNote(projectId, '拍摄手记 · 两种结局', `${brief}\n\n第一集和第二集共用前三个镜头。试着把最后一句的粒子从 stars 换成 petals，或者在剪辑里微调停顿。`);
  const files = await Promise.all(Object.values(samples).map(async ([path, name]) => {
    // The sample library is optional. A failed download must not block the editor.
    try {
      const response = await fetch(`/galgame/last-train/${path}`);
      if (!response.ok) return;
      const file = await response.blob();
      return new File([file], name, { type: file.type });
    } catch { return; }
  }));
  await addProjectFiles(projectId, files.filter((file): file is File => !!file));
}
