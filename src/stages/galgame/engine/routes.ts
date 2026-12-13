import { advance, startRun, type Input } from './run.ts';
import { ENGINE, StoryError, type Story } from './protocol.ts';

export interface Route {
  name: string;
  choices: { node: string; option: string }[];
  ending: string;
}

/** Proves one explicit itinerary. Headless checks make no claims about real media playback. */
export function checkRoute(story: Story, route: Route, budget = 30000) {
  const trace: string[] = [], inputs: Input[] = [];
  const record = { name: route.name, digest: story.digest, engine: ENGINE, trace, inputs };
  let choice = 0;
  try {
    let run = startRun(story);
    for (;;) {
      const { prompt, node, visited } = run.frame;
      trace.push(...visited);
      const at = story.locations[story.index.get(node)!];
      if (trace.length > budget) return { ...record, status: 'unverified' as const, at, message: '超出路线预算' };
      if (prompt.kind === 'end') {
        if (node !== route.ending || choice !== route.choices.length) return { ...record, status: 'failed' as const, at, message: '结局或选项数量不符' };
        return { ...record, status: 'passed' as const, ending: node, variables: run.frame.world.variables };
      }
      const input: Input = { node, elapsed: prompt.kind === 'wait' ? prompt.ms : 0 };
      if (prompt.kind === 'choice') {
        const specified = route.choices[choice++];
        if (specified?.node !== node) return { ...record, status: 'failed' as const, at, message: `缺少 ${node} 对应的选择` };
        input.option = specified.option;
      }
      inputs.push(input);
      run = advance(story, run, input);
    }
  } catch (error) {
    if (!(error instanceof StoryError)) throw error;
    const at = error.issues[0];
    return { ...record, status: at.code === 'BUDGET' ? 'unverified' as const : 'failed' as const, at, message: at.message };
  }
}

export function coverage(story: Story, expected: Route[], selected = expected.map(route => route.name)) {
  const names = new Set(expected.map(route => route.name));
  if (names.size !== expected.length || selected.some(name => !names.has(name))) throw new Error('路线重名或不存在');
  const runs = expected.filter(route => selected.includes(route.name)).map(route => checkRoute(story, route));
  const passed = runs.filter(run => run.status === 'passed');
  const edges = new Set(passed.flatMap(run => run.inputs.filter(item => item.option).map(item => `${item.node}/${item.option}`)));
  const endings = new Set(passed.map(run => run.ending));
  return { runs, passed: passed.map(run => run.name), edges: [...edges], endings: [...endings],
    missingRoutes: expected.filter(route => !passed.some(run => run.name === route.name)).map(route => route.name),
    missingEdges: story.steps.flatMap(step => step.op === 'choice' ? step.options.map(option => `${step.id}/${option.id}`) : []).filter(edge => !edges.has(edge)),
    missingEndings: story.steps.filter(step => step.op === 'end' && !endings.has(step.id)).map(step => step.id) };
}
