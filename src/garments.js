// Hand-drawn garment silhouettes. Used for the sample closet and as a stand-in until an item has a photo.
import { shade, hexToHsl } from './color.js';

const LONG = 'M62 30 L86 20 Q100 34 114 20 L138 30 L170 62 L186 188 L160 194 L146 92 L146 HEM L54 HEM L54 92 L40 194 L14 188 L30 62 Z';
const long = (hem) => LONG.replace(/HEM/g, hem);

const SHAPES = {
  tee: (c, d) => `<path d="M60 32 L85 20 Q100 36 115 20 L140 32 L182 64 L162 96 L144 82 L144 212 L56 212 L56 82 L38 96 L18 64 Z" fill="${c}"/><path d="M85 20 Q100 36 115 20" fill="none" stroke="${d}" stroke-width="3"/>`,
  tank: (c, d) => `<path d="M70 18 L82 18 Q100 52 118 18 L130 18 L134 72 Q138 92 148 102 L148 214 L52 214 L52 102 Q62 92 66 72 Z" fill="${c}"/><path d="M82 18 Q100 52 118 18" fill="none" stroke="${d}" stroke-width="2"/>`,
  shirt: (c, d) => `<path d="${long(214)}" fill="${c}"/><path d="M86 20 L100 42 L114 20 L120 40 L100 54 L80 40 Z" fill="${d}" opacity=".55"/><path d="M100 54 L100 214" stroke="${d}" stroke-width="1.5"/>${[78, 108, 138, 168, 198].map((y) => `<circle cx="100" cy="${y}" r="2" fill="${d}"/>`).join('')}<path d="M16 178 L42 184 M158 184 L184 178" stroke="${d}" stroke-width="1.5"/>`,
  sweater: (c, d) => `<path d="${long(210)}" fill="${c}"/><path d="M86 20 Q100 34 114 20 L118 26 Q100 44 82 26 Z" fill="${d}" opacity=".5"/><path d="M54 198 L146 198 M17 176 L41 182 M159 182 L183 176" stroke="${d}" stroke-width="2" opacity=".6"/>${[66, 78, 90, 110, 122, 134].map((x) => `<path d="M${x} 200 L${x} 210" stroke="${d}" stroke-width="1" opacity=".5"/>`).join('')}`,
  jeans: (c, d) => `<path d="M56 12 L144 12 L156 228 L108 228 L100 72 L92 228 L44 228 Z" fill="${c}"/><path d="M56 26 L144 26 M100 26 L100 72 M62 30 Q64 48 84 50 M138 30 Q136 48 116 50" fill="none" stroke="${d}" stroke-width="1.5"/><circle cx="100" cy="19" r="2.5" fill="#c8a45a"/>`,
  trousers: (c, d) => `<path d="M58 12 L142 12 L152 228 L108 228 L100 70 L92 228 L48 228 Z" fill="${c}"/><path d="M58 24 L142 24 M100 24 L100 70" stroke="${d}" stroke-width="1.5"/><path d="M76 26 L70 226 M124 26 L130 226" stroke="${d}" stroke-width="1" opacity=".5"/>`,
  leggings: (c, d) => `<path d="M64 12 L136 12 L140 228 L112 228 L100 64 L88 228 L60 228 Z" fill="${c}"/><path d="M64 24 L136 24" stroke="${d}" stroke-width="2"/>`,
  shorts: (c, d) => `<path d="M54 56 L146 56 L160 164 L106 164 L100 112 L94 164 L40 164 Z" fill="${c}"/><path d="M54 70 L146 70 M100 70 L100 112" stroke="${d}" stroke-width="1.5"/>`,
  skirt: (c, d) => `<path d="M68 30 L132 30 L170 204 Q100 220 30 204 Z" fill="${c}"/><path d="M68 42 L132 42" stroke="${d}" stroke-width="2"/><path d="M88 44 L76 210 M112 44 L124 210" stroke="${d}" stroke-width="1" opacity=".35"/>`,
  dress: (c, d) => `<path d="M76 12 L88 12 Q100 38 112 12 L124 12 L130 60 Q120 80 126 98 L168 222 Q100 238 32 222 L74 98 Q80 80 70 60 Z" fill="${c}"/><path d="M74 98 Q100 106 126 98" fill="none" stroke="${d}" stroke-width="1.5"/>`,
  blazer: (c, d) => `<path d="${long(216)}" fill="${c}"/><path d="M86 20 L100 120 L114 20 L126 56 L100 120 L74 56 Z" fill="${d}" opacity=".45"/><path d="M100 120 L100 216" stroke="${d}" stroke-width="1.5"/><circle cx="106" cy="140" r="3" fill="${d}"/><path d="M62 160 L84 160 M116 160 L138 160" stroke="${d}" stroke-width="1.5"/>`,
  jacket: (c, d) => `<path d="${long(196)}" fill="${c}"/><path d="M86 20 L100 40 L114 20 L122 38 L100 52 L78 38 Z" fill="${d}" opacity=".5"/><path d="M100 52 L100 196 M54 184 L146 184" stroke="${d}" stroke-width="2"/><path d="M64 110 L86 110 L86 128 L64 128 Z M114 110 L136 110 L136 128 L114 128 Z" fill="none" stroke="${d}" stroke-width="1.5"/>`,
  cardigan: (c, d) => `<path d="${long(214)}" fill="${c}"/><path d="M86 20 L100 112 L114 20" fill="none" stroke="${d}" stroke-width="5" opacity=".5"/><path d="M100 112 L100 214" stroke="${d}" stroke-width="2"/>${[130, 156, 182].map((y) => `<circle cx="105" cy="${y}" r="2.5" fill="${d}"/>`).join('')}`,
  coat: (c, d) => `<path d="${long(236)}" fill="${c}"/><path d="M86 20 L100 104 L114 20 L128 52 L100 104 L72 52 Z" fill="${d}" opacity=".45"/><path d="M100 104 L100 236" stroke="${d}" stroke-width="1.5"/><circle cx="108" cy="124" r="3" fill="${d}"/><circle cx="108" cy="154" r="3" fill="${d}"/><path d="M60 176 L84 170 M116 170 L140 176" stroke="${d}" stroke-width="2"/>`,
  sneakers: (c, d) => pair(`<path d="M22 150 Q22 118 50 116 L78 118 Q100 142 150 150 Q180 154 182 170 L182 176 L22 176 Z" fill="${c}"/><path d="M20 174 L184 174 L182 188 Q100 192 22 188 Z" fill="#f4f1ea" stroke="${d}" stroke-width="1"/><path d="M84 124 L96 116 M94 132 L106 124 M104 139 L116 131" stroke="${d}" stroke-width="2.5" stroke-linecap="round"/>`),
  boots: (c, d) => pair(`<path d="M52 60 L104 60 L106 138 Q150 148 170 166 L172 184 L52 184 Z" fill="${c}"/><path d="M50 182 L174 182 L174 192 L88 192 L88 186 L72 186 L72 196 L50 196 Z" fill="${d}"/><path d="M52 74 L104 74" stroke="${d}" stroke-width="1.5"/>`),
  flats: (c, d) => pair(`<path d="M20 164 Q30 134 66 146 Q110 170 178 168 Q186 178 176 186 L32 186 Q14 182 20 164 Z" fill="${c}"/><path d="M40 150 Q70 172 120 170" fill="none" stroke="${d}" stroke-width="1.5"/><path d="M28 186 L176 186 L176 190 L28 190 Z" fill="${d}"/>`),
  heels: (c, d) => pair(`<path d="M30 112 Q48 150 100 162 Q150 168 178 176 L180 188 L112 188 Q84 170 52 160 L49 192 L40 192 L30 112 Z" fill="${c}"/><path d="M30 112 Q34 134 52 160" fill="none" stroke="${d}" stroke-width="1.5"/>`),
  sandals: (c, d) => pair(`<path d="M20 176 Q100 168 182 178 L182 188 L20 188 Z" fill="${d}"/><path d="M60 176 Q72 140 96 174 M116 176 Q134 150 156 176 M30 176 Q34 150 52 176" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round"/>`),
  tote: (c, d) => `<path d="M68 96 Q70 26 100 26 Q130 26 132 96" fill="none" stroke="${d}" stroke-width="6"/><path d="M36 92 L164 92 L174 214 L26 214 Z" fill="${c}"/><path d="M36 106 L164 106" stroke="${d}" stroke-width="1.5" opacity=".6"/>`,
  crossbody: (c, d) => `<path d="M52 120 Q40 20 100 16 Q160 20 148 120" fill="none" stroke="${d}" stroke-width="4"/><path d="M44 116 Q44 106 56 106 L144 106 Q156 106 156 116 L156 196 Q156 208 144 208 L56 208 Q44 208 44 196 Z" fill="${c}"/><path d="M44 140 Q100 176 156 140" fill="none" stroke="${d}" stroke-width="2"/><circle cx="100" cy="160" r="5" fill="#c8a45a"/>`,
  scarf: (c, d) => `<path d="M60 30 Q100 10 140 30 Q150 60 130 76 L138 196 L112 196 L104 84 Q100 88 96 84 L92 210 L64 210 L72 76 Q50 60 60 30 Z" fill="${c}"/><path d="M72 76 Q100 96 130 76" fill="none" stroke="${d}" stroke-width="2"/>${[66, 74, 82, 90, 114, 122, 130].map((x) => `<path d="M${x} ${x < 100 ? 210 : 196} l0 12" stroke="${c}" stroke-width="3"/>`).join('')}`,
  belt: (c, d) => `<ellipse cx="100" cy="124" rx="74" ry="46" fill="none" stroke="${c}" stroke-width="15"/><ellipse cx="100" cy="124" rx="74" ry="46" fill="none" stroke="${d}" stroke-width="1" opacity=".5"/><rect x="84" y="158" width="32" height="26" rx="4" fill="none" stroke="#c8a45a" stroke-width="5"/>`,
  hat: (c, d) => `<ellipse cx="100" cy="150" rx="86" ry="26" fill="${c}"/><path d="M54 148 Q52 70 100 66 Q148 70 146 148 Q100 164 54 148 Z" fill="${c}" stroke="${d}" stroke-width="1"/><path d="M54 134 Q100 152 146 134 L146 148 Q100 164 54 148 Z" fill="${d}"/>`,
  jewelry: (c) => `<path d="M48 40 Q40 150 100 170 Q160 150 152 40" fill="none" stroke="${c}" stroke-width="3"/><circle cx="100" cy="178" r="11" fill="${c}"/><circle cx="96" cy="174" r="3" fill="#fff" opacity=".6"/>`,
};

// Shoes are drawn as a pair: one behind, one in front.
function pair(one) {
  return `<g transform="translate(8 -44) scale(.92)" opacity=".92">${one}</g><g transform="translate(-4 22)">${one}</g>`;
}

export function garmentSvg(sub, color) {
  const fn = SHAPES[sub] || SHAPES.tee;
  const { l } = hexToHsl(color);
  const detail = shade(color, l < 0.25 ? 0.2 : -0.16);
  const edge = shade(color, l < 0.25 ? 0.12 : -0.1);
  return `<svg class="garment" viewBox="0 0 200 240" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke="${edge}" stroke-width="1" stroke-linejoin="round">${fn(color, detail)}</g></svg>`;
}
