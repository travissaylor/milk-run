import { App } from './app.ts';
import { press } from './ui/press.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const app = new App($('world') as HTMLCanvasElement, $('ui'), $('notes'), $('labels'));
press();
// Let the page paint its first words before the heavy work starts.
requestAnimationFrame(() => setTimeout(() => {
  try { app.start(); $('cover').classList.add('gone'); setTimeout(() => $('cover').remove(), 700); }
  catch (e) { console.error(e); $('boot').textContent = 'This browser cannot draw the railway. It needs WebGL 2.'; }
}, 30));
if (location.hash.includes('debug') || import.meta.env.DEV) (window as unknown as { app: App }).app = app;
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined));
