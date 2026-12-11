import type { AgentToolCall } from '../director/agentProtocol';
import type { StageCheckReport } from '../director/stageCheckProtocol';

export interface DiagnosticSection {
  title: string;
  text: string;
}

export function diagnosticSummary(detail?: string) {
  const text = detail?.trim();
  if (!text) return '暂无错误说明';
  const mappingErrors = [...text.matchAll(/\blineMap\.\d+\s*:\s*Scene\/Beat 不存在于锁定原稿/g)].length;
  if (mappingErrors) return `Scene/Beat 与已确认原稿不匹配${mappingErrors > 1 ? ` · 至少 ${mappingErrors} 处` : ''}`;
  if (/^[\[{]/.test(text) && /"code"\s*:\s*"invalid_[a-z_]+"/.test(text)) return '运行回执的字段格式有误';
  const firstLine = text.split(/\r?\n/, 1)[0].trim();
  const chars = Array.from(firstLine);
  return chars.length > 88 ? `${chars.slice(0, 87).join('').trimEnd()}…` : firstLine;
}

export function stageFailureSummary(report: StageCheckReport) {
  const first = report.issues[0];
  return first?.code === 'line_map' ? 'Scene/Beat 与已确认原稿不匹配' : diagnosticSummary(first?.message);
}

export function toolDiagnosticSections(tool: AgentToolCall): DiagnosticSection[] {
  const error = tool.trace?.error;
  const upstream = tool.trace?.upstream;
  const explanation = [...new Set([tool.detail, error?.message, error?.hint, error?.cause].filter(Boolean))].join('\n\n');
  return [
    { title: '记录范围', text: tool.trace?.truncated ? '原始运行记录过长，已保留可用部分。' : '' },
    { title: '错误原因', text: explanation },
    { title: '工具输入', text: tool.trace?.input ?? '' },
    { title: '工具输出', text: tool.trace?.output ?? '' },
    { title: '试跑问题', text: tool.stageCheck?.issues.length ? JSON.stringify(tool.stageCheck.issues, null, 2) : '' },
    { title: '上游请求（已脱敏）', text: upstream?.request?.text ?? '' },
    { title: '上游响应（已脱敏）', text: upstream?.response?.text ?? '' },
    { title: '错误堆栈', text: error?.stack ?? '' },
  ].filter(section => section.text);
}
