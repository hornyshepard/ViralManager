// ReactDrops components (ReactDrops Component License 1.0, see LICENSE next to the bundle) mounted into a plain page.
// The Vetto prototype is vanilla JS, so each component is rendered into a host element with RD.mount(el, name, props).
import React, { createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as C from '../reactdrops/packages/components/src/public-index';
import { FluidAgentOrb } from '../reactdrops/packages/components/src/fluid-agent-orb/fluid-agent-orb';
import { FluidGlassGradient } from '../reactdrops/packages/components/src/fluid-glass-gradient/fluid-glass-gradient';

const all: Record<string, any> = { ...C, FluidAgentOrb, FluidGlassGradient };
const roots = new WeakMap<Element, Root>();

// html: optional inner markup for components that wrap content (Showcase Pointer, Topographic Flow, Soap Bubble Surface)
function mount(el: Element, name: string, props: Record<string, any> = {}, html?: string) {
  const Comp = all[name];
  if (!Comp) throw new Error(`ReactDrops: no component ${name}`);
  const ref = createRef<any>();
  let root = roots.get(el);
  if (!root) { root = createRoot(el); roots.set(el, root); }
  const kids = html == null ? props.children : React.createElement('div', { className: 'rd-inner', dangerouslySetInnerHTML: { __html: html } });
  root.render(React.createElement(Comp, { ...props, ref }, kids));
  return { ref, unmount: () => { root!.unmount(); roots.delete(el); } };
}
function unmountAll(scope: ParentNode = document) {
  scope.querySelectorAll('[data-rd]').forEach((el) => { const r = roots.get(el); if (r) { r.unmount(); roots.delete(el); } });
}
(window as any).RD = { mount, unmountAll, names: Object.keys(all).filter((k) => /^[A-Z]/.test(k) && typeof all[k] !== 'string') };
