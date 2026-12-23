import { artifactRef, sameArtifact, type ProductionArtifact } from '../director/artifactProtocol.ts';
import type { MediaProposal } from '../director/tulaiMedia.ts';
import { contractsFor } from '../stages/contracts.ts';

type Board = Extract<ProductionArtifact, { kind: 'storyboard' }>;
type Scene = Board['body']['scenes'][number];
type Beat = Scene['beats'][number];

function excerpt(text: string, max: number) {
  const clean = text.trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).replace(/[\ud800-\udbff]$/, '') + '…';
}

// A shot only borrows the visual description from its exact manuscript revision.
// No dialogue, neighboring beats, references or script payloads go in the quote.
export function shotDraft(board: Board, scene: Scene, beat: Beat, manuscript?: ProductionArtifact): MediaProposal {
  const stage = contractsFor(board.stageId);
  const source = manuscript?.kind === 'manuscript' && manuscript.projectId === board.projectId &&
    sameArtifact(board.body.manuscript, artifactRef(manuscript))
    ? manuscript.body.scenes.find(s => s.id === scene.sceneId) : undefined;
  const moment = source?.beats.find(b => b.id === beat.beatId);
  const timing = source && moment ? [source.timeAnchor, moment.visualIntent, moment.emotion].filter(Boolean).join(' · ') : '';
  const parts = [
    timing, moment && excerpt(moment.screenAction, 1000),
    '镜头聚焦' + beat.camera.focus + '，景别缩放至 ' + beat.camera.scale + ' 倍。',
    ...stage.describeBlocking(beat).map(({ label, value }) => label + ' · ' + excerpt(value, 420)),
    moment && excerpt(moment.pacing, 180),
    beat.subtitlePolicy === 'none' ? '画面不加字幕。' : '为后期字幕留出空间，不生成文字。',
    ...stage.describeLayout(scene.initialLayout).slice(0, 6).map(({ label, value }) => label + ' · ' + value),
  ];
  return { kind: 'video', prompt: excerpt(parts.filter(Boolean).join('\n'), 3000) };
}
