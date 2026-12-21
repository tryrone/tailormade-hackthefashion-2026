import { visualSceneScript } from './scene.generated';
import { defaultPlacement } from './model';
import { engineeringAvatar, validAvatar, type VisualAvatar } from './body';

export function visualTryOnHtml(avatar: VisualAvatar = engineeringAvatar) {
  if (!validAvatar(avatar)) throw new Error('Unsupported local avatar');
  const config = {
    form: avatar.snapshot.form,
    reduced: true,
    preview: avatar.snapshot,
    visualAvatar: avatar,
    visualTryOn: { revision: 1, placement: defaultPlacement, photo: null },
  };
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#F0EFEB}canvas{display:block}</style></head><body><script>window.guideConfig=${JSON.stringify(config).replace(/</g, '\\u003c')};</script><script>${visualSceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
export type VisualCommand =
  | {
      type: 'visual-edit';
      value: {
        revision: number;
        photo: string | null;
        placement: import('./model').PhotoPlacement;
        edits?: import('./photo').PhotoEdits;
      };
    }
  | { type: 'visual-camera'; rotation: number; zoom: number };
