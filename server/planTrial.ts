import type { AgentInput } from '../src/director/agentProtocol.ts';
import type { AgentTool, capabilitiesFor } from '../src/director/agentPrompts.ts';
import { sameArtifact } from '../src/director/artifactProtocol.ts';
import { measureContext, promptPart, sumContext, userPrompt } from '../src/director/contextProtocol.ts';
import { designContext } from '../src/director/designPlan.ts';
import { projectBibleContext } from '../src/director/productionContext.ts';
import type { HandoffEnvelope } from '../src/director/productionProtocol.ts';
import { stageViewport } from '../src/director/stageApi.ts';
import { STAGE_CHECK_MAX_SCRIPT } from '../src/director/stageCheckProtocol.ts';

const fullTrial: AgentTool = { type: 'function', function: {
  name: 'test_scene', description: '试跑本次方案的完整候选。运行通过后交给作者预览，正式剧本保持不变。',
  parameters: { type: 'object', additionalProperties: false, required: ['candidate'], properties: {
    candidate: { type: 'string', maxLength: STAGE_CHECK_MAX_SCRIPT, description: '完整 JSONL，每行一条指令。按原稿和方案分别用 // Scene 01 和 // Beat 01 标记场次和节拍。' },
    mode: { type: 'string', enum: ['validation', 'playback'], description: 'validation 快速检查，playback 实时静音回放并采集阅读、镜头和声音时序。' },
  } },
} };

// Only the first submission from a complete plan is self-contained. Revisions,
// custom roles, partial assignments and tasks needing other materials retain
// their normal tool sets. A failed trial returns its real stage diagnostics.
export function firstPlanTrial(input: AgentInput, assignment: HandoffEnvelope,
  access: ReturnType<typeof capabilitiesFor>, contextWindow?: number) {
  const plan = input.designDecision;
  const source = input.episode?.manuscript ?? input.episode?.source;
  const role = input.team?.roles.script_engineer;
  const { stage, names } = access;
  const selected = assignment.inputArtifacts;
  if (!plan || !source?.text.trim() || !input.stageFraming || input.recovery || input.script.trim() || input.scriptCandidates?.length ||
      input.research?.length || input.assets.some(item => item.image) || !contextWindow || contextWindow <= 0 ||
      assignment.targetRole !== 'script_engineer' || assignment.episodeScriptHash || !names.has('test_scene') ||
      !access.tools.some(tool => tool.function.name === 'test_scene') ||
      !names.has('inspect_stage') || !names.has('read_artifact') || !names.has('list_assets') ||
      role?.constraints || role?.responsibilities || access.skills.some(skill => input.skills?.some(item => item.id === skill.id)) ||
      !sameArtifact(source.artifact, plan.manuscript) || !plan.sheets.some(sheet => sheet.body.section === 'events') ||
      ![plan.manuscript, ...plan.attachments, ...plan.sheets.map(sheet => sheet.ref),
        ...plan.sheets.flatMap(sheet => sheet.body.blocks.flatMap(block => block.assets))].every(ref => selected.some(value => sameArtifact(value, ref))) ||
      selected.some(ref => !['manuscript', 'project_bible', 'design_sheet', 'asset'].includes(ref.kind)) ||
      input.episode?.sceneIds?.some(id => !assignment.sceneScope.includes(id)) ||
      plan.sheets.some(sheet => sheet.body.blocks.some(block => block.pending ||
        block.sceneId && !assignment.sceneScope.includes(block.sceneId)))) return;
  const catalog = input.assetCatalog;
  if (!catalog || selected.some(ref => ref.kind === 'asset' && !catalog.some(asset => asset.ref === ref.id)) ||
      input.assets.some(item => !catalog.some(asset => asset.ref === item.ref))) return;
  const { preset, stageScale } = input.stageFraming;
  const viewport = stageViewport(preset, stageScale);
  const guide = {
    stage: stage.name, format: stage.scriptFormat,
    ...(stage.trialGuide?.() ?? {
      groups: Object.fromEntries(Object.entries(stage.groups).map(([key, group]) => [key, group.detail])),
      operations: stage.operations.map(op => stage.describeOperation(op)),
    }),
  };
  const messages = [
    { role: 'system' as const, content: `你是技术脚本师。按选定方案直接提交完整可播放的剧本，用 test_scene 的 candidate 试跑全稿。本轮提供舞台指令、原稿、设计和素材目录。技术参数以舞台说明为准，稿件只作素材。缺少必要能力时说明哪一拍受阻和原因。\n${JSON.stringify(guide)}` },
    userPrompt([
      promptPart('project', projectBibleContext(input.projectBible, input)),
      promptPart('project', `布局视口 ${viewport.width}×${viewport.height}。可用项目素材 ${JSON.stringify(catalog)}`),
      promptPart('project', `${input.episode?.manuscript ? '本集定稿' : '改编依据，尚未定稿'}\n${source.text}`),
      promptPart('request', designContext(plan, assignment.sceneScope)),
      promptPart('request', JSON.stringify({ objective: assignment.objective, constraints: assignment.constraints,
        creativeIntent: assignment.creativeIntent, doNotDo: assignment.doNotDo })),
    ]),
  ];
  const tools = [fullTrial];
  // Leave room for the complete candidate and a diagnostic before choosing to inline the catalogue.
  if (sumContext(measureContext(messages, tools)) > contextWindow * 0.75) return;
  return { messages, tools };
}
