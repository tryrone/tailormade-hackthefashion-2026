import type { ApproximateModelForm, ApproximateModelShape } from '@tailormade/core';
import { approximateModelShapesFor } from '@tailormade/core';
import { avatarMotionScript } from './bundle.generated';
export function avatarMotionHtml(
  form: ApproximateModelForm,
  shape: ApproximateModelShape,
  reducedMotion = true,
  nativeControls = false,
) {
  if (!approximateModelShapesFor(form).includes(shape))
    throw Error('Unsupported illustration shape');
  const config = { version: 1, form, shape, stockAdultModel: true, reducedMotion, nativeControls };
  return `<!doctype html><html lang="en"><head><title>Adult model movement preview</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data:;connect-src 'none'"><style>
  *{box-sizing:border-box}html,body{margin:0;height:100%;background:#eeece6;color:#242320;font:14px system-ui,sans-serif}body{display:flex;flex-direction:column}#stage{position:relative;flex:1;min-height:120px;overflow:hidden}canvas{display:block}#fallback{position:absolute;inset:0;text-align:center;padding:24px;color:#696761}#fallback svg{height:75%;max-width:140px;display:block;margin:auto}label{display:flex;gap:8px;align-items:center}select,button{font:inherit;min-height:44px;border:1px solid #bcb8ad;border-radius:9px;padding:8px;background:#fffdf9;color:#242320}button{font-weight:600}button:disabled{opacity:.5}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #b4472a;outline-offset:2px}#play{background:#b4472a;color:#fff;border-color:#b4472a}.controls{padding:12px;display:grid;gap:9px;background:#f9f8f5;border-top:1px solid #dedbd3}.row{display:flex;gap:8px}.row>*{min-width:0;flex:1}.row label{display:flex;flex-direction:column;align-items:stretch;gap:4px}.row label select{width:100%;min-width:0}#status{font-size:12px;line-height:1.4;min-height:34px;margin:0}#adult-label{font-size:12px;line-height:1.4}input{width:20px;height:20px;flex:none}label[hidden],[hidden]{display:none!important}</style></head><body>
  <div id="stage" role="img" aria-label="Adult stock illustration in an opaque unitard. Licensed authored motion, local visual-only, not your body, outfit animation or garment fit."><div id="fallback" hidden><svg viewBox="0 0 100 220" aria-hidden="true"><g fill="#89949a"><circle cx="50" cy="23" r="17"/><path d="M33 47 Q50 38 67 47 L78 105 Q77 115 69 111 L61 76 L61 132 L66 201 Q65 215 55 211 L49 151 L45 211 Q32 214 33 200 L38 132 L38 77 L29 111 Q20 116 21 104Z"/></g></svg>Static placeholder</div></div>
  <div class="controls"><div class="row"><label>Motion<select id="motion" aria-label="Motion style"></select></label><label>View<select id="view" aria-label="Model viewing angle"><option value="0">Front</option><option value="0.7">Three-quarter</option><option value="1.5707963267948966">Side</option><option value="3.141592653589793">Back</option></select></label></div>
  <label id="adult-label"><input id="adult" type="checkbox">Enable optional dance for this adult model (18+).</label>
  <div class="row"><button id="play" type="button">Play</button><button id="stop" type="button">Stop / reset</button></div>
  <p id="status" role="status" aria-live="polite">Loading local motion preview…</p></div>
  <script>window.avatarMotionConfig=${JSON.stringify(config).replace(/</g, '\\u003c')};</script><script>${avatarMotionScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
