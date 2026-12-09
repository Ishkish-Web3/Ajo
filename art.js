/* Vector illustrations: the Ajo pot, wallet, logo and the onboarding scenes. */
(function (root) {
  'use strict';

  const SKIN = ['#8D5A3B', '#6B3F26', '#A56A45', '#5A3420'];

  function grad(id, a, b) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>';
  }

  function coin(cx, cy, r, id) {
    return '<g><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="url(#' + id + ')" stroke="#B88A1E" stroke-width="1.2"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 3) + '" fill="none" stroke="#F6DB8A" stroke-width="1"/>' +
      '<text x="' + cx + '" y="' + (cy + r * 0.38) + '" text-anchor="middle" font-size="' + Math.round(r * 1.05) + '" font-weight="800" fill="#8A6414" font-family="Inter,system-ui,sans-serif">₦</text></g>';
  }

  function coinStack(cx, cy, n, id) {
    let out = '';
    for (let i = 0; i < n; i++) {
      const y = cy - i * 7;
      out += '<ellipse cx="' + cx + '" cy="' + (y + 4) + '" rx="19" ry="6.5" fill="#B88A1E"/><ellipse cx="' + cx + '" cy="' + y + '" rx="19" ry="6.5" fill="url(#' + id + ')" stroke="#B88A1E" stroke-width="1"/>';
    }
    return out;
  }

  function leaf(x, y, rot, id) {
    return '<path transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')" d="M0 0C10-22 34-26 48-14 38 6 12 12 0 0Z" fill="url(#' + id + ')"/><path transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')" d="M2 0C16-6 30-9 44-13" stroke="#2A7F3F" stroke-width="1.4" fill="none" opacity=".6"/>';
  }

  /** The green Ajo pot with a coin dropping in. */
  function pot(uid, opts) {
    opts = opts || {};
    const k = uid || 'p';
    return '<svg class="art art-pot" viewBox="0 0 220 180" role="img" aria-label="Ajo savings pot with coins" xmlns="http://www.w3.org/2000/svg"><defs>' +
      grad(k + 'g', '#1FA463', '#0A5F3A') + grad(k + 'c', '#FFE08A', '#E3B341') + grad(k + 'l', '#6CC36F', '#2F8F46') +
      '</defs>' +
      '<ellipse cx="112" cy="100" rx="96" ry="74" fill="var(--tint)"/>' +
      leaf(38, 118, -18, k + 'l') + leaf(168, 96, 200, k + 'l') +
      '<path d="M58 92C56 68 164 68 162 92c9 36-6 62-52 62S49 128 58 92Z" fill="url(#' + k + 'g)"/>' +
      '<ellipse cx="110" cy="80" rx="52" ry="14" fill="#0A5A37"/><ellipse cx="110" cy="79" rx="45" ry="9.5" fill="#06402A"/>' +
      '<text x="110" y="128" text-anchor="middle" font-size="30" font-weight="800" fill="#fff" font-family="Inter,system-ui,sans-serif">Ajo</text>' +
      '<path d="M93 112c4-9 24-9 34 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9" transform="translate(0 -22) scale(1 .6) translate(0 70)"/>' +
      coin(110, 44, 17, k + 'c') +
      coinStack(176, 150, 4, k + 'c') +
      (opts.people ? '<circle cx="86" cy="22" r="6" fill="#F1C557"/><circle cx="112" cy="14" r="7" fill="#F1C557"/><circle cx="138" cy="22" r="6" fill="#F1C557"/>' : '') +
      '</svg>';
  }

  /** Wallet for the demo balance card. */
  function wallet(uid) {
    const k = uid || 'w';
    return '<svg class="art art-wallet" viewBox="0 0 200 150" role="img" aria-label="Ajo wallet" xmlns="http://www.w3.org/2000/svg"><defs>' +
      grad(k + 'g', '#2BB574', '#0E7C4A') + grad(k + 'c', '#FFE08A', '#E3B341') + grad(k + 'l', '#6CC36F', '#2F8F46') + '</defs>' +
      leaf(14, 118, -30, k + 'l') +
      coin(88, 34, 19, k + 'c') + coin(124, 40, 19, k + 'c') +
      '<rect x="40" y="52" width="130" height="86" rx="16" fill="url(#' + k + 'g)"/>' +
      '<path d="M40 70c0-10 8-18 18-18h86" stroke="#0A5F3A" stroke-width="2" fill="none" opacity=".5"/>' +
      '<rect x="138" y="82" width="42" height="30" rx="12" fill="#0C6B41"/><circle cx="154" cy="97" r="6" fill="#E9EFEB"/>' +
      '<text x="78" y="106" text-anchor="middle" font-size="26" font-weight="800" fill="#fff" font-family="Inter,system-ui,sans-serif">Ajo</text>' +
      '<path d="m150 40 3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6-4.5-4 6-1z" fill="#F1C557" transform="scale(.8) translate(40 -4)"/>' +
      '</svg>';
  }

  /** Logo mark: four members joined in a circle. */
  function mark(size, light) {
    const dot = light ? '#F1C557' : '#C8962B';
    const arc = light ? '#fff' : 'var(--brand)';
    return '<svg class="logo-mark" width="' + (size || 72) + '" height="' + (size || 72) + '" viewBox="0 0 80 80" aria-hidden="true">' +
      '<g fill="none" stroke="' + arc + '" stroke-width="3.2" stroke-linecap="round">' +
      '<path d="M16 22A32 32 0 0 1 28 12"/><path d="M52 12a32 32 0 0 1 12 10"/><path d="M68 58a32 32 0 0 1-12 10"/><path d="M24 68A32 32 0 0 1 12 58"/>' +
      '<path d="M12 28A32 32 0 0 1 12 52" opacity="0"/></g>' +
      '<g fill="' + dot + '"><circle cx="40" cy="8" r="7"/><circle cx="8" cy="40" r="7"/><circle cx="72" cy="40" r="7"/><circle cx="40" cy="72" r="7"/></g></svg>';
  }

  /** Head and shoulders used by the onboarding scenes. */
  function person(o) {
    const x = o.x, y = o.y, s = o.s || 1, skin = o.skin, top = o.top;
    const hair = o.hair || '#1B1410';
    let h = '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">';
    h += '<path d="M-46 92c0-30 20-46 46-46s46 16 46 46v8h-92z" fill="' + top + '"/>';
    h += '<rect x="-9" y="30" width="18" height="22" rx="8" fill="' + skin + '"/>';
    if (o.wrap) h += '<path d="M-27 0c-2-24 12-34 27-34s30 10 27 34c-3-14-14-18-27-18S-24-14-27 0z" fill="' + o.wrap + '"/>';
    h += '<ellipse cx="0" cy="8" rx="25" ry="29" fill="' + skin + '"/>';
    if (o.wrap) {
      h += '<path d="M-28 -2C-30-32 30-34 28-2c-4-14-14-20-28-20S-24-16-28-2Z" fill="' + o.wrap + '"/><path d="M-28 -2c4 5 10 7 14 6 0-10 6-12 14-12S14-6 14 4c4 1 10-1 14-6" fill="' + o.wrap + '" opacity=".0"/>';
    } else if (o.bun) {
      h += '<circle cx="0" cy="-30" r="14" fill="' + hair + '"/><path d="M-25 4C-27-20 27-20 25 4c-5-12-12-16-25-16S-20-8-25 4Z" fill="' + hair + '"/>';
    } else {
      h += '<path d="M-25 2c-2-24 8-34 25-34s27 10 25 34c-4-10-9-14-14-14H-11c-5 0-10 4-14 14Z" fill="' + hair + '"/>';
    }
    h += '<circle cx="-9" cy="9" r="2.6" fill="#1B1410"/><circle cx="9" cy="9" r="2.6" fill="#1B1410"/>';
    h += '<path d="M-10 21c6 7 14 7 20 0" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M-10 21c6 7 14 7 20 0" stroke="#1B1410" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".5"/>';
    if (o.glasses) h += '<g fill="none" stroke="#1B1410" stroke-width="2"><circle cx="-10" cy="9" r="8"/><circle cx="10" cy="9" r="8"/><path d="M-2 9h4"/></g>';
    if (o.earrings) h += '<circle cx="-26" cy="20" r="3" fill="#E3B341"/><circle cx="26" cy="20" r="3" fill="#E3B341"/>';
    h += '</g>';
    return h;
  }

  function scene(inner, uid) {
    return '<svg class="art art-scene" viewBox="0 0 320 250" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs>' +
      grad(uid + 'c', '#FFE08A', '#E3B341') + grad(uid + 'g', '#1FA463', '#0A5F3A') + '</defs>' +
      '<circle cx="160" cy="118" r="108" fill="var(--tint)"/>' + inner + '</svg>';
  }

  /** Slide 1: friends putting coins in the pot. */
  function onboardSave() {
    const u = 'o1';
    let s = '';
    s += person({ x: 92, y: 70, skin: SKIN[0], top: '#F2C230', bun: true, earrings: true });
    s += person({ x: 160, y: 46, skin: SKIN[1], top: '#146B43', glasses: true });
    s += person({ x: 228, y: 72, skin: SKIN[2], top: '#2F8F46', wrap: '#2FA45C', earrings: true });
    s += '<path d="M132 150C128 128 192 128 188 150c7 30-8 50-28 50s-35-20-28-50Z" fill="url(#' + u + 'g)"/>';
    s += '<ellipse cx="160" cy="145" rx="31" ry="9" fill="#0A5A37"/><ellipse cx="160" cy="144" rx="26" ry="6" fill="#06402A"/>';
    s += '<text x="160" y="184" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" font-family="Inter,system-ui,sans-serif">Ajo</text>';
    s += coin(128, 128, 11, u + 'c') + coin(160, 116, 11, u + 'c') + coin(193, 128, 11, u + 'c');
    s += coinStack(86, 208, 4, u + 'c') + coinStack(238, 208, 4, u + 'c');
    return scene(s, u);
  }

  /** Slide 2: getting paid on your turn. */
  function onboardPaid() {
    const u = 'o2';
    let s = '';
    s += person({ x: 150, y: 62, s: 1.1, skin: SKIN[1], top: '#146B43' });
    s += '<rect x="200" y="86" width="38" height="68" rx="8" fill="#14211B" transform="rotate(12 219 120)"/><rect x="204" y="92" width="30" height="54" rx="4" fill="#EAF7EF" transform="rotate(12 219 120)"/>';
    s += '<path d="M96 120c-14-10-22-30-14-48" stroke="' + SKIN[1] + '" stroke-width="14" stroke-linecap="round" fill="none"/><circle cx="82" cy="70" r="12" fill="' + SKIN[1] + '"/>';
    s += '<g transform="translate(96 150)"><rect width="150" height="54" rx="12" fill="#fff" stroke="#DCE7E0"/><circle cx="28" cy="27" r="14" fill="var(--brand)"/><path d="m21 27 5 5 9-10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<text x="52" y="23" font-size="11" fill="#33413A" font-family="Inter,system-ui,sans-serif">Payout received!</text><text x="52" y="42" font-size="17" font-weight="800" fill="#0B7A4B" font-family="Inter,system-ui,sans-serif">₦400,000</text></g>';
    s += coinStack(258, 210, 4, u + 'c');
    s += '<g stroke="#E3B341" stroke-width="3" stroke-linecap="round"><path d="M236 42l8-10M252 58l12-4M246 76l12 2"/></g>';
    return scene(s, u);
  }

  /** Slide 3: no crypto knowledge needed. */
  function onboardSimple() {
    const u = 'o3';
    let s = '';
    s += '<g><ellipse cx="160" cy="52" rx="78" ry="38" fill="#fff" stroke="#DCE7E0"/><circle cx="104" cy="94" r="7" fill="#fff" stroke="#DCE7E0"/><circle cx="120" cy="108" r="4.5" fill="#fff" stroke="#DCE7E0"/></g>';
    s += '<circle cx="124" cy="52" r="22" fill="#F2A93B"/><text x="124" y="61" text-anchor="middle" font-size="26" font-weight="800" fill="#fff" font-family="Inter,system-ui,sans-serif">₿</text>';
    s += '<path d="M168 30l16 22-16 26-16-26z" fill="#7F77D9"/><path d="M168 30l16 22-16 8-16-8z" fill="#A9A3EA"/>';
    s += '<g stroke="#8A978F" stroke-width="5" fill="none"><circle cx="208" cy="54" r="15"/><path d="M198 64l20-20"/></g>';
    s += person({ x: 160, y: 150, s: 1.05, skin: SKIN[3], top: '#2F8F46', bun: true, earrings: true });
    s += '<path d="M120 238c4-26 18-34 38-30" stroke="' + SKIN[3] + '" stroke-width="13" stroke-linecap="round" fill="none"/>';
    return scene(s, u);
  }

  /** Empty state for lists. */
  function empty(uid) { return pot(uid || 'e'); }

  /** Confetti pieces for the payout screen (CSS animates them). */
  function confetti() {
    const colors = ['#0B7A4B', '#E3B341', '#2FA45C', '#F1C557', '#146B43'];
    let out = '<div class="confetti" aria-hidden="true">';
    for (let i = 0; i < 26; i++) {
      const left = (i * 37) % 100;
      const delay = ((i * 53) % 18) / 10;
      const size = 6 + (i % 4) * 3;
      const rot = (i * 47) % 360;
      out += '<i style="left:' + left + '%;width:' + size + 'px;height:' + Math.round(size * (i % 3 ? 1 : 1.8)) + 'px;background:' + colors[i % colors.length] + ';animation-delay:' + delay + 's;transform:rotate(' + rot + 'deg)"></i>';
    }
    return out + '</div>';
  }

  root.AjoArt = { pot: pot, wallet: wallet, mark: mark, onboardSave: onboardSave, onboardPaid: onboardPaid, onboardSimple: onboardSimple, empty: empty, confetti: confetti };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AjoArt;
})(typeof window !== 'undefined' ? window : globalThis);
