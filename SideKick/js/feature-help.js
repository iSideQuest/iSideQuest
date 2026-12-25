// feature-help.js — "What do these do?" in Host Room's Game Features step (v629).
//
// A full page with a back arrow, like Settings and Tools: a list of the game features, and a page for each one.
// Both are drawn in #features-help-overlay. pages.js does the movement: opening it steps in, a feature steps in
// again, Back steps back out (page(el, key, depth)).
// The words come from feature-data.js: lead = what it is, points = [short title, text].
// Styles: css/feature-help.css; the frame (.set-screen, .set-head, .set-body) is the one from Settings (sheets.css).
import { FEATURE_DEFS_GRID, FEATURE_INFO, HIDDEN_FEATURES } from './feature-data.js?v=352';
import { esc, isCreator, t } from './main.js';
import { page } from './pages.js';
import { FEATURE_ICONS } from './setup-v2.js';

const svg = (cls, w, p) => '<svg class="' + cls + '" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
const icon = key => '<span class="fh-ic">' + svg('', 2.2, FEATURE_ICONS[key] || FEATURE_ICONS.vp) + '</span>';
// The same name and short line as on the feature's card in Host Room
const label = key => (key === 'vp' ? 'featVP' : 'feat' + key[0].toUpperCase() + key.slice(1));
const layer = () => document.getElementById('features-help-overlay');

let fromList = false; // a feature opened from the list goes back to it; opened by itself, Back closes the page

function draw(key, depth, title, body, back) {
  const el = layer();
  el.innerHTML = '<div class="set-screen" role="dialog" aria-label="' + esc(title) + '">'
    + '<header class="set-head"><button type="button" class="sk-back" onclick="' + back + '" aria-label="Back">' + svg('', 2.4, '<path d="M15 18l-6-6 6-6"/>') + '</button><h2>' + esc(title) + '</h2></header>'
    + '<div class="set-body fh-body">' + body + '</div></div>';
  page(el, key, depth);
}

function drawList() {
  const defs = FEATURE_DEFS_GRID.filter(f => (!f.creatorOnly || isCreator) && !HIDDEN_FEATURES.includes(f.key) && FEATURE_INFO[f.key]);
  draw('list', 0, t('sv2GameFeatures'), '<div class="fh-list">' + defs.map(f =>
    '<button type="button" class="fh-row" onclick="showFeatureInfo(\'' + f.key + '\')">' + icon(f.key)
    + '<span class="set-text"><strong>' + esc(t(label(f.key))) + '</strong><span>' + esc(t(label(f.key) + 'Desc')) + '</span></span>'
    + svg('set-go', 2.4, '<path d="M9 5l7 7-7 7"/>') + '</button>').join('') + '</div>', 'closeFeaturesHelpOverlay()');
}

window.openFeaturesHelpOverlay = function() {
  fromList = true;
  drawList();
  layer().classList.add('show');
};
window.closeFeaturesHelpOverlay = function() { layer().classList.remove('show'); };

window.showFeatureInfo = function(key) {
  const info = FEATURE_INFO[key];
  if (!info) return;
  if (!layer().classList.contains('show')) fromList = false;
  const name = t(label(key));
  draw(key, 1, name, '<div class="fh-hero">' + icon(key) + '<p>' + esc(info.lead) + '</p></div>'
    + '<div class="set-group">' + info.points.map(p => '<div class="set-row fh-point"><span class="set-text"><strong>' + esc(p[0]) + '</strong><span>' + esc(p[1]) + '</span></span></div>').join('') + '</div>', 'closeFeatureInfo()');
  layer().classList.add('show');
};
window.closeFeatureInfo = function() {
  if (fromList) drawList(); else window.closeFeaturesHelpOverlay();
};
