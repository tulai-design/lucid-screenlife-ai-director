import { editorFields } from './director/editor.ts';
import * as media from './director/media.ts';
import { win7 } from './manifest.ts';
import { parseDirectorScript, serializeJsonl } from './director/parser.ts';
import { describeScriptOperation, SCRIPT_FORMAT, SCRIPT_OPERATIONS } from './director/scriptReference.ts';
import { STAGE_CAPABILITIES } from './director/stageCapabilities.ts';
import { BUILTIN_SOUND_IDS, SOUND_URLS } from './director/soundCatalog.ts';
import { candidateIssues } from './director/candidateContent.ts';
import { visitMedia, review } from './director/checks.ts';

export const win7Production = {
  ...win7, ...media, editorFields, parseDirectorScript, serializeJsonl, describeScriptOperation, SCRIPT_FORMAT, SCRIPT_OPERATIONS,
  STAGE_CAPABILITIES, BUILTIN_SOUND_IDS, SOUND_URLS, candidateIssues, visitMedia, review,
};
