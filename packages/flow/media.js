import { check, validId, record } from './core.js';
export const mediaTypes = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'video/mp4',
  'video/webm',
  'video/ogg',
];
export const mediaLimit = 2 * 1024 * 1024;
export function mediaOf(graph) {
  const library = graph?.extensions?.quillenFlowMedia;
  if (library === undefined) return {};
  check(
    graph.kind === 'scenario' && library?.version === 1 && record(library.clips),
    'Invalid media library',
  );
  let size = 0;
  for (const [id, clip] of Object.entries(library.clips)) {
    check(
      validId(id) &&
        !Object.hasOwn(clip ?? {}, 'file') &&
        mediaTypes.includes(clip?.type) &&
        typeof clip.name === 'string' &&
        clip.name.length > 0 &&
        !/[\\/\x00-\x1F]/.test(clip.name),
      'Invalid media attachment',
    );
    const data = clip.data;
    check(
      typeof data === 'string' &&
        data.length > 0 &&
        data.length <= Math.ceil(mediaLimit / 3) * 4 &&
        data.length % 4 === 0 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(data),
      'Invalid media payload',
    );
    const bytes = (data.length * 3) / 4 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    check(bytes <= mediaLimit, 'Embedded media exceeds 2 MiB');
    size += bytes;
    check(size <= 2 * mediaLimit, 'Project media exceeds 4 MiB. Link large files instead.');
  }
  return library.clips;
}
