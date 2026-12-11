import { STAGE_CAPABILITY_VERSION } from './stageCapabilities.ts';
import { STAGE_ENGINE_VERSION } from './stageEvidence.ts';
import type { AgentInput, SpecialistRole } from './agentProtocol.ts';
import type { ScriptCandidate } from './scriptDelivery.ts';
import { hashContract } from './productionContract.ts';
import { promptPart, userPrompt } from './contextProtocol.ts';

export async function isolatedMemberRequest(member: SpecialistRole, input: AgentInput, candidates: ScriptCandidate[], task: string) {
  const common = { project: input.title, episode: input.episode ? { number: input.episode.number, title: input.episode.title } : null,
    engineVersion: STAGE_ENGINE_VERSION, capabilityVersion: STAGE_CAPABILITY_VERSION, framing: input.stageFraming, manuscript: input.episode?.manuscript ?? null };
  const checked = candidates.filter(candidate => candidate.report.evidence);
  if (member === 'qc_reviewer') {
    const manuscriptHash = input.episode?.manuscript ? await hashContract({ title: input.episode.manuscript.title, text: input.episode.manuscript.text }) : null;
    return userPrompt([
      promptPart('project', JSON.stringify(common)),
      promptPart('results', JSON.stringify({ manuscriptHash, manuscriptRef: input.episode?.manuscript?.artifact, candidates: checked.map(candidate => ({ checkId: candidate.checkId, artifacts: candidate.artifacts })) })),
      promptPart('request', '只审阅上面的定稿和指定候选，缺少定稿/候选/证据则说明阻塞。不得读取历史讨论或编译者解释。'),
    ]);
  }
  const previousStates = checked.at(-1)?.report.evidence?.sceneStates ?? [];
  return userPrompt([
    promptPart('project', JSON.stringify(common)),
    promptPart('results', JSON.stringify({ artifacts: input.artifacts, assets: input.assetCatalog ?? input.assets.map(({ image: _image, ...asset }) => asset), previousStates })),
    promptPart('request', task),
  ]);
}
