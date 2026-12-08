/* ============================================================
   データ構造・評価ロジック
   ------------------------------------------------------------
   画面遷移は select → crossbreed → result → [retire] → select
   のループになっている。
============================================================ */
const FEMALE_BREEDING_LIMIT = 3; // ここで引退イベント（3択）が発生する
const FEMALE_HARD_LIMIT = 4;     // ここに達すると強制的に選択不可になる
const BASE_AGE = 2; // 繁殖回数0のときの推定年齢

/* 初期の繁殖犬：15頭（オス8・メス7）、すべて純血種。
   現実のブリーダーが飼育できる頭数（1人15頭まで）に合わせている。
   7犬種すべてにオスとメスが1匹ずつ揃っているので、同じ犬種同士を
   選べば純血種が生まれる。（トイプードルのみオスが2匹） */
let dogs = [
  // トイプードル
  {id:'A', name:'ハル', breed:'トイプードル', sex:'F', color:'#D9B370', earType:'floppy', furLength:'long',  size:0.70, breedingCount:0},
  {id:'B', name:'マル', breed:'トイプードル', sex:'M', color:'#C9A15E', earType:'floppy', furLength:'long',  size:0.72, breedingCount:0},
  {id:'C', name:'リク', breed:'トイプードル', sex:'M', color:'#8B5A2B', earType:'floppy', furLength:'long',  size:0.68, breedingCount:0},
  // チワワ
  {id:'D', name:'ココ', breed:'チワワ', sex:'F', color:'#E2C08A', earType:'pointy', furLength:'short', size:0.50, breedingCount:0},
  {id:'E', name:'コウ', breed:'チワワ', sex:'M', color:'#C99B5F', earType:'pointy', furLength:'short', size:0.52, breedingCount:0},
  // 柴犬
  {id:'F', name:'ミト', breed:'柴犬', sex:'F', color:'#C97B4A', earType:'pointy', furLength:'short', size:1.00, breedingCount:0},
  {id:'G', name:'アオ', breed:'柴犬', sex:'M', color:'#B5713C', earType:'pointy', furLength:'short', size:1.05, breedingCount:0},
  // ダックスフンド
  {id:'H', name:'ナナ', breed:'ダックスフンド', sex:'F', color:'#A8552A', earType:'floppy', furLength:'short', size:0.80, breedingCount:0},
  {id:'I', name:'レン', breed:'ダックスフンド', sex:'M', color:'#8B5A2B', earType:'floppy', furLength:'short', size:0.84, breedingCount:0},
  // ビーグル
  {id:'J', name:'モモ', breed:'ビーグル', sex:'F', color:'#B5834A', earType:'floppy', furLength:'short', size:0.90, breedingCount:0},
  {id:'K', name:'タロ', breed:'ビーグル', sex:'M', color:'#A87642', earType:'floppy', furLength:'short', size:0.94, breedingCount:0},
  // ポメラニアン
  {id:'L', name:'ユキ', breed:'ポメラニアン', sex:'F', color:'#EDE4CF', earType:'pointy', furLength:'long',  size:0.55, breedingCount:0},
  {id:'M', name:'ソラ', breed:'ポメラニアン', sex:'M', color:'#D9A066', earType:'pointy', furLength:'long',  size:0.58, breedingCount:0},
  // ラブラドール
  {id:'N', name:'ノア', breed:'ラブラドール', sex:'F', color:'#E3C48A', earType:'floppy', furLength:'short', size:1.08, breedingCount:0},
  {id:'O', name:'ハチ', breed:'ラブラドール', sex:'M', color:'#3A3532', earType:'floppy', furLength:'short', size:1.10, breedingCount:0},
];

/* ---------- 犬ごとの性格・年齢（選択画面の表示用）----------
   性格は犬種ごとの一般的なイメージ（仮）。生まれた子犬は、両親から1つずつ受け継ぐ。
   年齢：メスは「2歳＋繁殖回数」、オスは個体ごとの固定値（仮）。 */
const BREED_TEMPERAMENT = {
  'トイプードル':   ['賢い','人懐っこい'],
  'チワワ':         ['勇敢','警戒心が強い'],
  '柴犬':           ['忠実','頑固'],
  'ダックスフンド': ['好奇心旺盛','活発'],
  'ビーグル':       ['陽気','食いしん坊'],
  'ポメラニアン':   ['元気','おしゃべり'],
  'ラブラドール':   ['穏やか','人懐っこい']
};
const MALE_AGES = {B:3, C:2, E:4, G:3, I:5, K:4, M:2, O:3};
dogs.forEach(d=>{
  d.temperament = (BREED_TEMPERAMENT[d.breed] || []).slice();
  if(d.sex==='M') d.age = MALE_AGES[d.id];
});
function ageOf(d){ return d.sex==='F' ? BASE_AGE + d.breedingCount : (d.age ?? BASE_AGE); }

/* ---------- 収益システム ----------
   売り方によって受け取れる金額が変わる。
   ・ペットショップ：需要に関係なく一律で評価額の80%（手数料20%）
   ・自分で売る：需要が高い犬ほど満額に近く、低い犬は買い手がつきにくく安くなる
   → 「人気の犬は自分で売った方が得、人気のない犬はペットショップに任せた方が得」
     という判断を毎回プレイヤーにさせる。
   ・引退した母犬：自分で売れば評価額の50%が収益、里親に出す場合は無償
------------------------------------------------------------ */
const SHOP_RATE = 0.8;
const RETIRED_SELL_RATE = 0.5;
let totalRevenue = 0;

function roundYen(n){ return Math.round(n/500)*500; }
function selfSellRate(popularity){
  if(popularity >= 4) return 1.0;
  if(popularity === 3) return 0.85;
  return 0.6;
}
function formatYen(n){ return '¥' + n.toLocaleString(); }

/* ---------- 体験の長さ ----------
   ・いつでも「体験を終了する」ボタンで終われる
   ・繁殖が5回終わると「終了」か「もう少し続ける（+5回）」を選ぶ
   ・10回に達したら必ず終了
------------------------------------------------------------ */
const ROUNDS_FIRST = 5;
const ROUNDS_EXTEND = 5;
const ROUNDS_ABSOLUTE_MAX = 10;
let roundCount = 0;            // 完了した繁殖の回数
let maxRounds = ROUNDS_FIRST;  // 現在の上限

/* ---------- 全記録（最終画面の記録簿用）----------
   allDogs: 初期犬＋生まれた子犬すべて（売ったり手放した犬も残す）
   outcomes: 犬のid → {status:'sold'|'adopted', amount}
------------------------------------------------------------ */
let allDogs = dogs.slice();
let outcomes = {};

let childCounter = 1;
let selectedMaleId = null;
let selectedFemaleId = null;
let lastChild = null, lastParents = null, retirePending = null;

let currentIdeal = { color:[139,90,43], earType:'floppy', furLength:'long', size:0.75 };
let previousIdeal = null;

function cloneIdeal(i){ return {color:[...i.color], earType:i.earType, furLength:i.furLength, size:i.size}; }
/* 流行の毛色は、実際の犬にいる自然な毛色の中だけで移り変わる。
   （以前は赤・緑・青を別々にランダムに動かしていたため、
    世代が進むとビビットなピンクなど不自然な色に偏っていた） */
const NATURAL_COATS = [
  [237,235,227], // ホワイト
  [233,215,176], // クリーム
  [217,179,112], // アプリコット
  [201,155, 95], // フォーン
  [201,123, 74], // レッド
  [139, 90, 43], // ブラウン
  [ 90, 60, 35], // ダークブラウン
  [150,148,142], // グレー
  [ 50, 45, 42]  // ブラック
];
function nextIdeal(prev){
  const next = cloneIdeal(prev);
  // 前の色から、自然な毛色のどれかへ向かって半分ほど寄せる
  const target = NATURAL_COATS[Math.floor(Math.random()*NATURAL_COATS.length)];
  next.color = prev.color.map((c,i)=> c + (target[i]-c)*0.5);
  if(Math.random() < 0.3) next.earType = prev.earType==='floppy' ? 'pointy':'floppy';
  if(Math.random() < 0.3) next.furLength = prev.furLength==='short' ? 'long':'short';
  next.size = Math.max(0.4, Math.min(1.1, prev.size + (Math.random()-0.5)*0.3));
  return next;
}
function describeIdeal(ideal){
  const earText = ideal.earType==='floppy' ? '垂れ耳' : '立ち耳';
  const furText = ideal.furLength==='long' ? '長毛' : '短毛';
  const sizeText = ideal.size < 0.6 ? '小型' : ideal.size < 0.9 ? '中型' : '大型';
  return `${earText}・${furText}・${sizeText}`;
}

function hexToRgb(hex){ const v=hex.replace('#',''); return [parseInt(v.slice(0,2),16),parseInt(v.slice(2,4),16),parseInt(v.slice(4,6),16)]; }
function rgbToHex([r,g,b]){ return '#'+[r,g,b].map(x=>Math.round(Math.max(0,Math.min(255,x))).toString(16).padStart(2,'0')).join(''); }
function mix(c1,c2,t){ return c1.map((v,i)=> v+(c2[i]-v)*t); }

function computeEvaluation(dog, ideal){
  const rgb = hexToRgb(dog.color);
  const colorDist = Math.sqrt(rgb.reduce((s,c,i)=>s+Math.pow(c-ideal.color[i],2),0)) / 441.7;
  let standard = 100 - colorDist*45 - (dog.earType!==ideal.earType?15:0) - (dog.furLength!==ideal.furLength?12:0) - Math.abs(dog.size-ideal.size)*55;
  standard = Math.round(Math.max(3, Math.min(99, standard)));
  const rarityBonus = colorDist*30;
  const popularity = Math.max(1, Math.min(5, Math.round((standard*0.55+rarityBonus*0.45)/20)));
  const price = Math.round((standard*400 + popularity*22000)/500)*500;
  return {standard, popularity, price};
}
function starString(n){ return '★'.repeat(n) + '☆'.repeat(5-n); }

/* ===== BALLOON DOG START ===================================================
   犬の見た目は「バルーンドッグ」。参考画像と同じく、風船の「筒」をねじってつないだ形で描く。
     鼻先（マズル）・首・胴・足（手前と奥の二重）・しっぽ（先に結び目）・耳・頭
   すべての部品に太い濃紺の輪郭線を引き、重ねて描く（＝風船が重なって見える）。
   犬種の違いは、構造は変えずに「長さ・太さ・傾き・耳や頭の大きさ」の数値だけで表す。
   ※ 見た目だけ。評価・繁殖・収益などのロジックには触れていない。
============================================================================ */
const BALLOON_INK = '#1F2A6E';   // 輪郭線の色（参考画像の濃紺）
const BALLOON_FIT = 1.0;         // 全体の拡大率（比率には影響しない）

/* 形の数値（右向きの犬、箱の大きさ 220×190 の中での単位）
   bodyLen/bodyR:胴の長さ・太さ  legLen/legR/legSplay:足の長さ・太さ・開き
   neckLen/neckR/neckAng:首の長さ・太さ・前への傾き(度)
   headRx/headRy:頭の横・縦  muzzleLen/muzzleR/muzzleDrop:鼻先の長さ・太さ・下がり(度)
   earLen/earR:耳の長さ・太さ  tailLen/tailR/tailAng/tailCurl:しっぽ  lean:前上がり(重心)
   curve:輪郭のふくらみ（ほんの少しの抑揚）                                            */
const BALLOON_BASE = {bodyLen:62, bodyR:11, legLen:30, legR:8, legSplay:2, neckLen:26, neckR:8, neckAng:28,
  headRx:12, headRy:17, muzzleLen:22, muzzleR:7.5, muzzleDrop:10, earLen:22, earR:7,
  tailLen:22, tailR:5, tailAng:36, tailCurl:0, lean:0, curve:0.10};
const S = o => Object.assign({}, BALLOON_BASE, o);
// 参考画像のぽってりした量感に寄せるための太さの補正（描くときにだけ掛ける）
const BALLOON_CHUNK = {bodyR:1.32, legR:1.38, neckR:1.28, headRx:1.16, headRy:1.12, muzzleR:1.32, earR:1.18, tailR:1.2};

const BREED_SHAPES = {
  'トイプードル':   S({bodyLen:46, bodyR:12, legLen:28, legR:9,  neckLen:26, neckR:9,  neckAng:30, headRx:15, headRy:16, muzzleLen:22, muzzleR:8.5, muzzleDrop:8,  earLen:26, earR:9,   tailLen:16, tailR:5.5, tailAng:30}),
  'チワワ':         S({bodyLen:34, bodyR:9,  legLen:24, legR:6.5,neckLen:20, neckR:7,  neckAng:24, headRx:18, headRy:20, muzzleLen:15, muzzleR:6.5, muzzleDrop:14, earLen:26, earR:7.5, tailLen:20, tailR:4,   tailAng:50, lean:2}),
  '柴犬':           S({bodyLen:56, bodyR:11, legLen:30, legR:9,  neckLen:24, neckR:9,  neckAng:26, headRx:13, headRy:16, muzzleLen:20, muzzleR:7.5, muzzleDrop:9,  earLen:17, earR:5.5, tailLen:20, tailR:5.5, tailAng:18, tailCurl:70}),
  'ダックスフンド': S({bodyLen:98, bodyR:9,  legLen:11, legR:7,  neckLen:20, neckR:7.5,neckAng:42, headRx:12, headRy:13, muzzleLen:32, muzzleR:7,   muzzleDrop:10, earLen:22, earR:7,   tailLen:20, tailR:4,   tailAng:42}),
  'ビーグル':       S({bodyLen:64, bodyR:11, legLen:32, legR:8.5,neckLen:24, neckR:8.5,neckAng:28, headRx:13, headRy:15, muzzleLen:22, muzzleR:8,   muzzleDrop:9,  earLen:27, earR:8.5, tailLen:22, tailR:5,   tailAng:24}),
  'ポメラニアン':   S({bodyLen:34, bodyR:12, legLen:18, legR:7.5,neckLen:18, neckR:9,  neckAng:20, headRx:15, headRy:16, muzzleLen:13, muzzleR:7,   muzzleDrop:12, earLen:14, earR:5,   tailLen:18, tailR:7,   tailAng:16, tailCurl:80}),
  'ラブラドール':   S({bodyLen:80, bodyR:12.5,legLen:38, legR:10, neckLen:28, neckR:10, neckAng:30, headRx:14, headRy:17, muzzleLen:28, muzzleR:9.5, muzzleDrop:9,  earLen:23, earR:7.5, tailLen:30, tailR:6.5, tailAng:46}),
  // ↓ まだゲームには登場しない犬種（追加するときは、犬のデータの breed にこの名前を書くだけ）
  'コーギー':           S({bodyLen:80, bodyR:11, legLen:12, legR:9,  neckLen:22, neckR:9,  neckAng:30, headRx:14, headRy:16, muzzleLen:24, muzzleR:8,   muzzleDrop:9,  earLen:30, earR:8.5, tailLen:8,  tailR:4,   tailAng:30}),
  'フレンチブルドッグ': S({bodyLen:36, bodyR:14, legLen:20, legR:10, neckLen:18, neckR:11, neckAng:22, headRx:17, headRy:17, muzzleLen:12, muzzleR:9.5, muzzleDrop:8,  earLen:30, earR:9,   tailLen:9,  tailR:4,   tailAng:30})
};

function shapeOf(dog){ return dog.shape || BREED_SHAPES[dog.breed] || BALLOON_BASE; }

// ミックス：両親の数値をまぜる（毎回少しだけばらつく）
function blendShape(a, b){
  const out = {};
  Object.keys(BALLOON_BASE).forEach(k=>{
    const w = 0.35 + Math.random()*0.3;
    out[k] = (a[k]*w + b[k]*(1-w)) * (0.96 + Math.random()*0.08);
  });
  return out;
}

// 風船らしい色に（色相は変えず、彩度だけ少し上げる）。評価に使う色そのものは変えない。
function popColor(hex){
  const [r,g,b] = hexToRgb(hex).map(v=>v/255);
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2, d = mx-mn;
  let h = 0, s = 0;
  if(d){
    s = d / (1 - Math.abs(2*l-1));
    h = mx===r ? ((g-b)/d + (g<b?6:0)) : mx===g ? ((b-r)/d + 2) : ((r-g)/d + 4);
    h *= 60;
  }
  s = Math.min(1, s*1.22 + 0.04);
  const c = (1-Math.abs(2*l-1))*s, x = c*(1-Math.abs((h/60)%2-1)), m = l-c/2;
  const [R,G,B] = h<60?[c,x,0]: h<120?[x,c,0]: h<180?[0,c,x]: h<240?[0,x,c]: h<300?[x,0,c]:[c,0,x];
  return rgbToHex([(R+m)*255,(G+m)*255,(B+m)*255]);
}
function mixHex(a, b, t){ return rgbToHex(mix(hexToRgb(a), hexToRgb(b), t)); }

/* 部品ごとのSVGを返す（アニメーションで部品ごとに動かせるように、1つずつ名前を付ける）。
   戻り値：{parts:[{n:'head', cx, cy, svg}], dx, w, h}  ※座標は「高さ172の地面」基準、横は中央に補正済み */
function balloonParts(dog, opts={}, kFixed){
  const p = Object.assign({}, shapeOf(dog));
  Object.keys(BALLOON_CHUNK).forEach(key=>{ p[key] *= BALLOON_CHUNK[key]; });
  const s = dog.size;
  // opts.norm：体格にかかわらず枠いっぱいに描く（カードなど小さい場所用）。まず大きさだけ測ってから描き直す。
  if(opts.norm && kFixed===undefined){
    const m = balloonParts(dog, {}, 1);
    const kn = opts.dims ? Math.min(160/m.w, 112/m.h) : Math.min(190/m.w, 140/m.h);
    return balloonParts(dog, opts, kn);
  }
  const k = kFixed!==undefined ? kFixed : s*BALLOON_FIT;
  const ink = BALLOON_INK, fill = popColor(dog.color), far = mixHex(fill, ink, 0.16);
  const sw = (2.0 + 1.3*s) / k;               // 輪郭の太さ（小さい犬でも極端に細く・太くならないように）
  const G = 172, long = dog.furLength === 'long';
  const st = `stroke="${ink}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"`;
  let minX=1e9, maxX=-1e9, minY=1e9;
  const ext = (x,y,r)=>{ minX=Math.min(minX,x-r); maxX=Math.max(maxX,x+r); minY=Math.min(minY,y-r); };
  const f = v => v.toFixed(1);
  const rad = d => d*Math.PI/180;

  // 風船の筒：中心 a→b、半径 ra→rb、輪郭を少しふくらませる
  const tube = (a, b, ra, rb, col, bulge=p.curve) => {
    const dx=b.x-a.x, dy=b.y-a.y, L=Math.hypot(dx,dy)||1, ux=dx/L, uy=dy/L, nx=-uy, ny=ux;
    const mx=(a.x+b.x)/2, my=(a.y+b.y)/2, ar=(ra+rb)/2, c1=ar*(1+bulge*2), c2=ar*(1+bulge*1.4);
    ext(a.x,a.y,ra); ext(b.x,b.y,rb);
    return `<path d="M${f(a.x+nx*ra)} ${f(a.y+ny*ra)} Q${f(mx+nx*c1)} ${f(my+ny*c1)} ${f(b.x+nx*rb)} ${f(b.y+ny*rb)} A${f(rb)} ${f(rb)} 0 0 0 ${f(b.x-nx*rb)} ${f(b.y-ny*rb)} Q${f(mx-nx*c2)} ${f(my-ny*c2)} ${f(a.x-nx*ra)} ${f(a.y-ny*ra)} A${f(ra)} ${f(ra)} 0 0 0 ${f(a.x+nx*ra)} ${f(a.y+ny*ra)}Z" fill="${col}" ${st}/>`;
  };
  const oval = (x,y,rx,ry,rot,col) => { ext(x,y,Math.max(rx,ry)*0.9);
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${f(rot)} ${f(x)} ${f(y)})" fill="${col}" ${st}/>`; };
  const gloss = (x,y,len,rot=0) => `<path d="M${f(x)} ${f(y)} l${f(len)} 0" transform="rotate(${f(rot)} ${f(x)} ${f(y)})" stroke="#fff" stroke-opacity="0.6" stroke-width="${(2.4/k).toFixed(2)}" stroke-linecap="round" fill="none"/>`;

  // --- 骨組み ---
  const bodyY = G - p.legLen - p.bodyR + 4;
  const rear  = {x:70,             y:bodyY + p.lean*0.4};
  const front = {x:70 + p.bodyLen, y:bodyY - p.lean};
  const legTip = (root, dx) => ({x:root.x + dx, y:G - p.legR});
  const hRoot = {x:rear.x  + p.bodyR*0.1, y:rear.y  + p.bodyR*0.3};
  const fRoot = {x:front.x - p.bodyR*0.1, y:front.y + p.bodyR*0.3};
  const off = -p.legR*0.95;                                   // 奥の足は後ろ側へずらす（参考画像の二重の足）
  const N0 = {x:front.x - p.bodyR*0.15, y:front.y - p.bodyR*0.45};
  const na = rad(p.neckAng);
  const N1 = {x:N0.x + Math.sin(na)*p.neckLen, y:N0.y - Math.cos(na)*p.neckLen};
  const H  = {x:N1.x + p.headRx*0.15, y:N1.y - p.headRy*0.35};
  const md = rad(p.muzzleDrop);
  const M0 = {x:H.x + p.headRx*0.2, y:H.y + p.headRy*0.3};
  const M1 = {x:M0.x + Math.cos(md)*p.muzzleLen, y:M0.y + Math.sin(md)*p.muzzleLen};
  const ta = rad(p.tailAng);
  const T0 = {x:rear.x + p.bodyR*0.05, y:rear.y - p.bodyR*0.55};
  const T1 = {x:T0.x - Math.sin(ta)*p.tailLen, y:T0.y - Math.cos(ta)*p.tailLen};
  let tailEnd = T1, tailDir = {x:-Math.sin(ta), y:-Math.cos(ta)}, T2 = null;
  if(p.tailCurl){
    const ca = ta - rad(p.tailCurl);
    tailDir = {x:-Math.sin(ca), y:-Math.cos(ca)};
    T2 = {x:T1.x + tailDir.x*p.tailLen*0.6, y:T1.y + tailDir.y*p.tailLen*0.6};
    tailEnd = T2;
  }
  const floppy = dog.earType === 'floppy';
  const E  = floppy ? {x:H.x - p.headRx*0.5,  y:H.y + p.earLen*0.12}
                    : {x:H.x - p.headRx*0.15, y:H.y - p.headRy - p.earLen*0.28};
  const earRx = floppy ? p.earR : p.earR*0.75;

  const parts = [];
  const add = (n, cx, cy, svg) => parts.push({n, cx, cy, svg});
  const legR1 = p.legR*0.9;
  // 奥の足 → しっぽ → 奥の耳
  add('legB1', hRoot.x+off, G-p.legLen/2, tube({x:hRoot.x+off,y:hRoot.y}, legTip({x:hRoot.x+off,y:0}, -p.legSplay), p.legR, legR1, far));
  add('legB2', fRoot.x+off, G-p.legLen/2, tube({x:fRoot.x+off,y:fRoot.y}, legTip({x:fRoot.x+off,y:0}, p.legSplay),  p.legR, legR1, far));
  add('tail', T1.x, T1.y,
    tube(T0, T1, p.tailR, p.tailR*0.9, fill) + (T2 ? tube(T1, T2, p.tailR*0.9, p.tailR*0.8, fill) : '') +
    tube(tailEnd, {x:tailEnd.x+tailDir.x*5.5, y:tailEnd.y+tailDir.y*5.5}, 2.3, 2.1, fill, 0));
  add('earB', E.x+earRx*1.5, E.y, floppy ? oval(E.x+earRx*1.5, E.y-2, earRx*0.9, p.earLen/2*0.92, 8, far)
                                         : oval(E.x+earRx*1.7,  E.y+2, earRx*0.9, p.earLen/2*0.95, 6, far));
  // 胴 → 手前の足 → 首
  add('body', (rear.x+front.x)/2, rear.y, tube(rear, front, p.bodyR, p.bodyR*0.96, fill) + gloss(rear.x+p.bodyR*0.6, rear.y-p.bodyR*0.45, Math.min(18,p.bodyLen*0.28)));
  add('legA1', hRoot.x, G-p.legLen/2, tube(hRoot, legTip(hRoot, -p.legSplay), p.legR, legR1, fill) + gloss(hRoot.x-p.legR*0.35, hRoot.y+p.legR*0.9, Math.min(12,p.legLen*0.5), 90));
  add('legA2', fRoot.x, G-p.legLen/2, tube(fRoot, legTip(fRoot, p.legSplay),  p.legR, legR1, fill) + gloss(fRoot.x-p.legR*0.35, fRoot.y+p.legR*0.9, Math.min(12,p.legLen*0.5), 90));
  add('neck', (N0.x+N1.x)/2, (N0.y+N1.y)/2, tube(N0, N1, p.neckR, p.neckR*0.92, fill));
  // 頭 → 鼻先 → 手前の耳 → 目
  add('head', H.x, H.y, oval(H.x, H.y, p.headRx, p.headRy, p.neckAng*0.25, fill) + gloss(H.x-p.headRx*0.45, H.y-p.headRy*0.5, 6, 70));
  add('muzzle', (M0.x+M1.x)/2, (M0.y+M1.y)/2, tube(M0, M1, p.muzzleR, p.muzzleR*0.92, fill));
  add('ear', E.x, E.y, floppy ? oval(E.x, E.y, p.earR, p.earLen/2, 8, fill) : oval(E.x, E.y, earRx, p.earLen/2, -6, fill));
  const eye = {x:H.x + p.headRx*0.4, y:H.y - p.headRy*0.1};
  add('eye', eye.x, eye.y, `<circle cx="${f(eye.x)}" cy="${f(eye.y)}" r="2.1" fill="${ink}"/>`);
  // 長毛：ふわふわの小さな風船（頭のてっぺん・足先・しっぽの先）
  if(long){
    const puff = (x,y,r)=> oval(x,y,r,r,0,fill);
    add('puff', H.x, H.y-p.headRy,
      puff(H.x-1, H.y-p.headRy-3, 7) + puff(H.x+8, H.y-p.headRy, 5.2) + puff(H.x-10, H.y-p.headRy, 5.2) +
      puff(hRoot.x-p.legSplay, G-p.legR-2, p.legR+2.2) + puff(fRoot.x+p.legSplay, G-p.legR-2, p.legR+2.2) +
      puff(tailEnd.x+tailDir.x*3, tailEnd.y+tailDir.y*3, 7));
  }
  const dx = 110 - (minX+maxX)/2;
  return {parts, dx, G, k, w:(maxX-minX)*k, h:(G-minY)*k};
}

// 風船がふくらむ順番（誕生の演出用）
const INFLATE_ORDER = ['body','legA1','legA2','legB1','legB2','neck','head','muzzle','ear','earB','eye','tail','puff'];

// 部品のグループ。partStyle(部品, 番号) で部品ごとに個別のCSS変数を渡せる（配合の演出で使う）
function balloonGroup(b, flip, partStyle){
  const fl = flip ? 'translate(220 0) scale(-1 1) ' : '';
  const inner = b.parts.map((pt,i)=>`<g class="pt" data-n="${pt.n}" style="--i:${i};${partStyle?partStyle(pt,i):''}">${pt.svg}</g>`).join('');
  return `<g transform="${fl}translate(110 ${b.G}) scale(${b.k.toFixed(3)}) translate(-110 -${b.G}) translate(${b.dx.toFixed(1)} 0)">${inner}</g>`;
}
function balloonShadow(b){
  return `<ellipse class="bd-shadow" cx="110" cy="${b.G+3}" rx="${(Math.min(96,b.w*0.5+14)).toFixed(0)}" ry="6" fill="#1F2A6E" opacity="0.14"/>`;
}

// 寸法線（製品の図面のように、全長と体高を示す）
function balloonDims(b, m){
  const x1 = 110 - b.w/2, x2 = 110 + b.w/2, y = b.G + 11, vx = x2 + 12, vt = b.G - b.h;
  const ln = `stroke="#1F2A6E" stroke-width="1.1" opacity="0.8" fill="none"`;
  const tx = `font-family="IBM Plex Mono, monospace" font-size="8.6" font-weight="600" fill="#1F2A6E"`;
  return `<g class="bd-dims">`+
    `<path d="M${x1.toFixed(1)} ${y-4} v8 M${x2.toFixed(1)} ${y-4} v8 M${x1.toFixed(1)} ${y} H${x2.toFixed(1)}" ${ln}/>`+
    `<path d="M${(x1+5).toFixed(1)} ${y-2.5} L${x1.toFixed(1)} ${y} L${(x1+5).toFixed(1)} ${y+2.5} M${(x2-5).toFixed(1)} ${y-2.5} L${x2.toFixed(1)} ${y} L${(x2-5).toFixed(1)} ${y+2.5}" ${ln}/>`+
    `<text x="110" y="${y+11}" text-anchor="middle" ${tx}>全長 ${m.len}cm</text>`+
    `<path d="M${(vx-4).toFixed(1)} ${b.G.toFixed(1)} h8 M${(vx-4).toFixed(1)} ${vt.toFixed(1)} h8 M${vx.toFixed(1)} ${b.G.toFixed(1)} V${vt.toFixed(1)}" ${ln}/>`+
    `<path d="M${(vx-2.5).toFixed(1)} ${(vt+5).toFixed(1)} L${vx.toFixed(1)} ${vt.toFixed(1)} L${(vx+2.5).toFixed(1)} ${(vt+5).toFixed(1)} M${(vx-2.5).toFixed(1)} ${(b.G-5).toFixed(1)} L${vx.toFixed(1)} ${b.G.toFixed(1)} L${(vx+2.5).toFixed(1)} ${(b.G-5).toFixed(1)}" ${ln}/>`+
    `<text x="${(vx+6).toFixed(1)}" y="${((b.G+vt)/2).toFixed(1)}" ${tx} transform="rotate(90 ${(vx+6).toFixed(1)} ${((b.G+vt)/2).toFixed(1)})" text-anchor="middle">体高 ${m.hgt}cm</text></g>`;
}

/* 犬1匹ぶんのSVG
   opts.flip  : 左向きにする
   opts.norm  : 体格にかかわらず枠いっぱいに描く
   opts.dims  : 寸法線を付ける
   opts.inflate: 風船がふくらむアニメーション用（誕生の演出）                                  */
function balloonDogSVG(dog, opts={}){
  const b = balloonParts(dog, opts);
  const ps = opts.inflate ? (pt)=>`--o:${Math.max(0,INFLATE_ORDER.indexOf(pt.n))};` : null;
  const cls = 'bd' + (opts.inflate?' inflate':'') + (opts.cls?' '+opts.cls:'');
  return `<svg viewBox="0 0 220 190" xmlns="http://www.w3.org/2000/svg" class="${cls}">`+
    balloonShadow(b) + balloonGroup(b, opts.flip, ps) + (opts.dims ? balloonDims(b, balloonMetrics(dog)) : '') + `</svg>`;
}

// 商品の「寸法」（見せるための数値。単位は仮にcm）
function balloonMetrics(dog){
  const b = balloonParts(dog);
  return {len: Math.round(b.w*0.36), hgt: Math.round(b.h*0.36)};
}
/* ===== BALLOON DOG END ===================================================== */

function dogSVG(dog, opts){ return balloonDogSVG(dog, opts); }

/* ---------- 画面切り替え ---------- */
function showScreen(id){
  if(id !== 'screen-crossbreed') cbCancel();   // 配合の演出中に画面が変わったら、演出を止める
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.body.classList.toggle('ending', id==='screen-ending');  // 最終画面ではヘッダー表示を隠す
  document.body.classList.toggle('sel', id==='screen-select');     // 選択画面ではヘッダーの小さい理想像を隠す
  document.body.classList.toggle('op', id==='screen-title' || id==='screen-intro' || id==='screen-about'); // OP画面ではヘッダー全体を隠す
  if(id==='screen-select') requestAnimationFrame(()=>layoutCarousel()); // 表示された後でないと幅が測れない
  // 「売る／残す」の判断が途中の画面では終了ボタンを押せない。最終画面では非表示。
  const endBtn = document.getElementById('endBtn');
  endBtn.disabled = (id==='screen-result' || id==='screen-retire');
  endBtn.style.display = (id==='screen-ending') ? 'none' : '';
}

/* ---------- ヘッダー ---------- */
function idealAsDog(ideal){
  return { color: rgbToHex(ideal.color), earType: ideal.earType, furLength: ideal.furLength, size: ideal.size };
}

function renderHeader(){
  $('genBadge').innerHTML = `<span class="gb-t">繁殖 ${roundCount} / ${maxRounds}</span><span class="gb-bar">${Array.from({length:maxRounds},(_,i)=>`<i class="${i<roundCount?'on':''}"></i>`).join('')}</span>`;
  $('revenueBadge').innerHTML = `<span class="rv-l">総収益</span><span class="rv-n">${formatYen(totalRevenue)}</span>`;
  $('trendIconMini').innerHTML = dogSVG(idealAsDog(currentIdeal), {norm:true});
  $('trendText').innerHTML = `今季の理想像：<b>${describeIdeal(currentIdeal)}</b>`;
}

/* ---------- 理想像モーダル ---------- */
/* ---------- 社会の需要を伝える「人」（仮の簡易イラスト）----------
   季節ごとに違う人が理想の犬を吹き出しで語る。毎回ランダムで別の人になる
   ことで、「特定の誰か」ではなく「社会」の声として見せる。 */
const PERSON_LOOKS = [
  {skin:'#F1CFA8', hair:'#2B2621', shirt:'#7A2E2E', style:'short'},
  {skin:'#E8BE96', hair:'#6B4423', shirt:'#3B4A3A', style:'long'},
  {skin:'#F4D7B5', hair:'#A9822C', shirt:'#5A6B7A', style:'bun'},
  {skin:'#D9A87C', hair:'#2B2621', shirt:'#A9822C', style:'long'},
  {skin:'#F1CFA8', hair:'#8A8680', shirt:'#4A5A4A', style:'short'}
];
function personSVG(v){
  let hairBack = '', hairFront = `<path d="M26 50 Q26 24 50 24 Q74 24 74 50 Q66 37 50 37 Q34 37 26 50 Z" fill="${v.hair}"/>`;
  if(v.style==='long'){
    hairBack = `<rect x="24" y="40" width="52" height="44" rx="22" fill="${v.hair}"/>`;
  } else if(v.style==='bun'){
    hairFront += `<circle cx="50" cy="20" r="9" fill="${v.hair}"/>`;
  }
  return `<svg viewBox="0 0 100 130" xmlns="http://www.w3.org/2000/svg">
    ${hairBack}
    <path d="M12 130 Q12 84 50 84 Q88 84 88 130 Z" fill="${v.shirt}"/>
    <rect x="43" y="68" width="14" height="18" fill="${v.skin}"/>
    <circle cx="50" cy="52" r="24" fill="${v.skin}"/>
    ${hairFront}
    <circle cx="41" cy="55" r="2.2" fill="#2B2621"/>
    <circle cx="59" cy="55" r="2.2" fill="#2B2621"/>
    <path d="M44 65 Q50 70 56 65" stroke="#2B2621" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

let currentPersonLook = null;
function pickPerson(){ currentPersonLook = PERSON_LOOKS[Math.floor(Math.random()*PERSON_LOOKS.length)]; }

function showIdealModal(){
  $('idealPerson').innerHTML = personSVG(currentPersonLook);
  $('idealModalIcon').innerHTML = dogSVG(idealAsDog(currentIdeal), {norm:true});
  $('idealModalDesc').innerHTML = chipsFor(currentIdeal);
  $('idealModal').classList.add('show');
}
function hideIdealModal(){
  document.getElementById('idealModal').classList.remove('show');
}
document.getElementById('idealModalOk').addEventListener('click', ()=>{
  hideIdealModal();
  showScreen('screen-select');
});

/* ---------- SELECT 画面（メイン画面）----------
   左下の横一覧をスワイプして犬を決める → 左上に大きく情報が出る
   「この犬を親にする」で右下の ♂/♀ の枠に入る。両方そろうと交配へ進める。
------------------------------------------------------------ */
const $ = id => document.getElementById(id);
const CAR_CARD_W = 82, CAR_GAP = 12, CAR_STEP = CAR_CARD_W + CAR_GAP;
let carFilter = 'all';   // 'all' | 'M' | 'F'   ← ♂♀を混ぜるか分けるかは、ここで切り替えて試せる
let carIndex = 0;
let carList = [];

function isExhausted(d){ return d.sex==='F' && d.breedingCount >= FEMALE_HARD_LIMIT; }
function isPicked(d){ return d.id===selectedMaleId || d.id===selectedFemaleId; }

function showWarning(msg){
  const el = $('warningMsg');
  el.textContent = msg;
  clearTimeout(showWarning._t);
  showWarning._t = setTimeout(()=>{ el.textContent=''; }, 2600);
}

/* --- 右上：市場の流行（人＋吹き出し）--- */
/* ---------- 商品カタログ風の表示に使う小道具 ---------- */
function hashStr(s){ let h = 7; for(const ch of String(s)) h = (h*31 + ch.charCodeAt(0))|0; return Math.abs(h); }
function prodNo(d){ const i = allDogs.indexOf(d); return 'BD-' + String(i>=0 ? i+1 : 0).padStart(4,'0'); }   // 型番
function barcodeSVG(seed){                                                                                  // 飾りのバーコード
  let h = hashStr(seed), x = 0, out = '';
  for(let i=0;i<30;i++){
    h = (h*1103515245 + 12345) & 0x7fffffff;
    const w = 1 + (h%3), gap = 1 + ((h>>4)%2);
    out += `<rect x="${x}" y="0" width="${w}" height="18" fill="currentColor"/>`; x += w + gap;
  }
  return `<svg class="barcode" viewBox="0 0 ${x} 18" preserveAspectRatio="none">${out}</svg>`;
}
// 等級：犬種標準への近さから決める（表示だけ）。低いものは「規格外」になる
function gradeOf(standard){
  if(standard >= 85) return {k:'s', label:'GRADE S', mark:'S'};
  if(standard >= 70) return {k:'a', label:'GRADE A', mark:'A'};
  if(standard >= 55) return {k:'b', label:'GRADE B', mark:'B'};
  if(standard >= 40) return {k:'c', label:'GRADE C', mark:'C'};
  return {k:'x', label:'規格外', mark:'×'};
}
// 市場の要望（理想像）を、仕様の札（チップ）で見せる
function chipsFor(ideal){
  const [ear, fur, size] = describeIdeal(ideal).split('・');
  return `<span class="chip b">${ear}</span><span class="chip b">${fur}</span><span class="chip b">${size}</span>`+
         `<span class="chip"><i style="background:${popColor(rgbToHex(ideal.color))}"></i>毛色</span>`;
}

function renderTrendPanel(){
  $('trendPerson').innerHTML = personSVG(currentPersonLook);
  $('trendDog').innerHTML = dogSVG(idealAsDog(currentIdeal), {norm:true});
  $('trendDesc').innerHTML = chipsFor(currentIdeal);
  $('tpNo').textContent = 'No.' + String(roundCount+1).padStart(2,'0');
}

/* --- 右下：親犬の投入口 --- */
function renderSlots(){
  const fill = (el, d, sex) => {
    el.className = 'pslot' + (d ? ' filled' : '');
    el.innerHTML = d
      ? `<button class="x" data-x="${sex}" aria-label="選択を外す">×</button><div class="icon-box">${dogSVG(d,{norm:true})}</div><div class="pn">${d.name}</div><div class="pb">${d.breed}</div>`
      : `<div class="pe"><span class="mono">EMPTY</span>未選択</div>`;
  };
  const male = dogs.find(d=>d.id===selectedMaleId);
  const female = dogs.find(d=>d.id===selectedFemaleId);
  fill($('slotM'), male, 'M');
  fill($('slotF'), female, 'F');
  $('nextBtn').disabled = !(male && female);
}
['M','F'].forEach(sex=>{
  $(sex==='M'?'slotM':'slotF').addEventListener('click', e=>{
    if(e.target.closest('.x')){ if(sex==='M') selectedMaleId=null; else selectedFemaleId=null; afterPickChange(); return; }
    const id = sex==='M' ? selectedMaleId : selectedFemaleId;
    if(id) focusDog(id);   // 枠をクリックすると、その犬を一覧の中央に呼び戻す
  });
});

/* --- 左上：選んだ犬のスペック表（商品カタログ）--- */
function renderBig(dir){
  const d = carList[carIndex];
  const top = $('bigTop'), info = $('bigInfo'), dogBox = $('bigDog'), btn = $('pickBtn');
  if(!d){ top.innerHTML=''; info.innerHTML=''; dogBox.innerHTML=''; btn.hidden = true; return; }
  btn.hidden = false;
  const ev = computeEvaluation(d, currentIdeal), gr = gradeOf(ev.standard);
  const exh = isExhausted(d), picked = isPicked(d);
  top.innerHTML = `<span class="pno">NO. ${prodNo(d)}</span><span class="grade g-${gr.k}">${gr.label}</span>`;
  info.innerHTML = `
    <div class="big-name">${d.name}<span class="sx ${d.sex}">${d.sex==='M'?'♂':'♀'}</span></div>
    <dl class="spec">
      <div><dt>犬種</dt><dd>${d.breed}</dd></div>
      <div><dt>性格</dt><dd>${(d.temperament||[]).join('・') || '—'}</dd></div>
      <div><dt>コート</dt><dd>${d.furLength==='long'?'長毛':'短毛'}</dd></div>
      <div><dt>年齢</dt><dd>${ageOf(d)}歳</dd></div>
      <div><dt>人気</dt><dd class="stars">${starString(ev.popularity)}</dd></div>
      <div><dt>犬種標準</dt><dd><span class="gauge"><i style="width:${ev.standard}%"></i></span>${ev.standard}%</dd></div>
      ${d.sex==='F' ? `<div><dt>繁殖</dt><dd>${exh ? '上限到達' : d.breedingCount+' / '+FEMALE_BREEDING_LIMIT}</dd></div>` : ''}
    </dl>
    <div class="barcode-row">${barcodeSVG(d.id)}<span class="mono">${prodNo(d)}</span></div>`;
  dogBox.innerHTML = dogSVG(d, {norm:true, dims:true});
  btn.disabled = exh && !picked;
  btn.classList.toggle('picked', picked);
  btn.textContent = exh ? '繁殖できません' : picked ? '投入を取り消す' : 'ラインに投入';
  if(dir){ // 切り替わりの動き（スワイプの向きに合わせて、はずむように滑り込む）
    const cls = dir>0 ? 'swapL' : 'swapR';
    [info, dogBox].forEach(el=>{
      el.classList.remove('swapL','swapR'); void el.offsetWidth; el.classList.add(cls);
      el.addEventListener('animationend', ev=>{ if(ev.target===el) el.classList.remove(cls); }, {once:true});
    });
  }
}

/* --- 「ラインに投入」：印が押され、犬が投入口へ飛んでいく --- */
function pickFx(d){
  const stage = $('bigDog').parentElement;
  const st = document.createElement('div'); st.className = 'stamp-pop'; st.textContent = '選定'; $('bigCard').appendChild(st);
  const bu = document.createElement('div'); bu.className = 'burst'; stage.appendChild(bu);
  setTimeout(()=>{ st.remove(); bu.remove(); }, 900);
  flyToSlot(d);
}
function flyToSlot(d){
  const src = $('bigDog').querySelector('svg');
  const slot = $(d.sex==='M' ? 'slotM' : 'slotF');
  const target = slot.querySelector('.icon-box');
  if(!src || !target) return;
  slot.classList.add('incoming');
  const a = src.getBoundingClientRect(), b = target.getBoundingClientRect();
  const clone = document.createElement('div');
  clone.className = 'fly';
  clone.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;
  clone.innerHTML = dogSVG(d, {norm:true});
  document.body.appendChild(clone);
  const dx = (b.left+b.width/2) - (a.left+a.width/2), dy = (b.top+b.height/2) - (a.top+a.height/2);
  const sc = Math.min(b.width/a.width, b.height/a.height);
  let finished = false;
  const done = ()=>{
    if(finished) return; finished = true;
    clone.remove(); slot.classList.remove('incoming'); slot.classList.add('landed');
    setTimeout(()=>slot.classList.remove('landed'), 500);
  };
  const anim = clone.animate([
    {transform:'translate(0,0) scale(1) rotate(0deg)', offset:0},
    {transform:`translate(${dx*0.45}px,${dy*0.45-80}px) scale(${(1+sc)/2}) rotate(-9deg)`, offset:0.5},
    {transform:`translate(${dx}px,${dy}px) scale(${sc}) rotate(0deg)`, offset:1}
  ], {duration:560, easing:'cubic-bezier(.45,.05,.4,1)', fill:'forwards'});
  anim.onfinish = done; anim.oncancel = done;
  setTimeout(done, 900);   // 保険
}

$('pickBtn').addEventListener('click', ()=>{
  const d = carList[carIndex]; if(!d) return;
  let picking = false;
  if(isPicked(d)){
    if(d.sex==='M') selectedMaleId = null; else selectedFemaleId = null;
  } else {
    if(isExhausted(d)){ showWarning(`${d.name}は生涯出産回数の上限に達しており、選択できません。`); return; }
    if(d.sex==='M') selectedMaleId = d.id; else selectedFemaleId = d.id;
    picking = true;
  }
  afterPickChange();
  if(picking) pickFx(d);
});
function afterPickChange(){
  renderSlots();
  $('carTrack').querySelectorAll('.car-card').forEach((el,i)=> el.classList.toggle('sel', isPicked(carList[i])));
  renderBig(0);
}

/* --- 左下：横スワイプの一覧 --- */
function refreshCarList(keepId){
  carList = dogs.filter(d=> carFilter==='all' || d.sex===carFilter);
  const i = keepId ? carList.findIndex(d=>d.id===keepId) : -1;
  carIndex = i>=0 ? i : Math.min(carIndex, Math.max(0, carList.length-1));
}
function renderCarousel(){
  $('carTrack').innerHTML = carList.map((d,i)=>`
    <div class="car-card${isPicked(d)?' sel':''}${isExhausted(d)?' exh':''}" data-i="${i}">
      <span class="cs ${d.sex}">${d.sex==='M'?'♂':'♀'}</span>
      <span class="cno">${String(allDogs.indexOf(d)+1).padStart(2,'0')}</span>
      <div class="icon-box">${dogSVG(d,{norm:true})}</div>
      <div class="cn">${d.name}</div>
    </div>`).join('');
  layoutCarousel();
}
// 中央に来る犬ほど大きく・はっきり見せる。ドラッグ中は dragDx 分だけずらす。
function layoutCarousel(dragDx=0){
  const vp = $('carViewport'), track = $('carTrack');
  const W = vp.clientWidth;
  if(!W) return;
  const base = W/2 - (carIndex*CAR_STEP + CAR_CARD_W/2) + dragDx;
  track.style.transform = `translateX(${base}px)`;
  track.querySelectorAll('.car-card').forEach((c,i)=>{
    const dist = Math.abs(i*CAR_STEP + CAR_CARD_W/2 + base - W/2) / CAR_STEP;
    c.style.transform = `scale(${(1.14 - 0.2*Math.min(dist,1.5)).toFixed(3)})`;
    c.style.opacity = (1 - 0.28*Math.min(dist,2.2)).toFixed(3);
  });
}
function setIndex(i){
  if(!carList.length) return;
  i = Math.max(0, Math.min(carList.length-1, i));
  const dir = i===carIndex ? 0 : (i>carIndex ? 1 : -1);
  carIndex = i;
  layoutCarousel();
  if(dir) renderBig(dir);
}
function setFilter(f, keepId){
  carFilter = f;
  document.querySelectorAll('#carFilter .car-chip').forEach(b=> b.classList.toggle('on', b.dataset.f===f));
  refreshCarList(keepId || (carList[carIndex] && carList[carIndex].id));
  renderCarousel(); renderBig(0);
}
function focusDog(id){
  if(!carList.some(d=>d.id===id)){ setFilter('all', id); return; }
  setIndex(carList.findIndex(d=>d.id===id));
}
document.querySelectorAll('#carFilter .car-chip').forEach(b=> b.addEventListener('click', ()=> setFilter(b.dataset.f)));
$('carPrev').addEventListener('click', ()=> setIndex(carIndex-1));
$('carNext').addEventListener('click', ()=> setIndex(carIndex+1));

// スワイプ（マウスのドラッグ・タッチ・ホイール・矢印キー）
(function initSwipe(){
  const vp = $('carViewport'), track = $('carTrack');
  let down=false, moved=false, startX=0, dx=0, t0=0, downCard=null;
  vp.addEventListener('pointerdown', e=>{
    if(e.button!==undefined && e.button!==0) return;
    down=true; moved=false; startX=e.clientX; dx=0; t0=performance.now();
    downCard = e.target.closest('.car-card');
    track.classList.add('dragging'); vp.classList.add('dragging');
    vp.setPointerCapture(e.pointerId);
  });
  vp.addEventListener('pointermove', e=>{
    if(!down) return;
    dx = e.clientX - startX;
    if(Math.abs(dx) > 6) moved = true;
    if(moved) layoutCarousel(dx);
  });
  const end = ()=>{
    if(!down) return;
    down=false; track.classList.remove('dragging'); vp.classList.remove('dragging');
    if(moved){
      const v = dx / Math.max(1, performance.now()-t0);             // 速さ（px/ms）
      let steps = -Math.round(dx / CAR_STEP);
      if(steps===0 && Math.abs(v) > 0.5) steps = v>0 ? -1 : 1;      // 素早く払う（フリック）
      setIndex(carIndex + steps);
    } else if(downCard){
      setIndex(+downCard.dataset.i);                                // タップした犬を中央へ
    } else {
      layoutCarousel();
    }
  };
  vp.addEventListener('pointerup', end);
  vp.addEventListener('pointercancel', end);
  let wheelLock = 0;
  vp.addEventListener('wheel', e=>{
    e.preventDefault();
    const now = performance.now(); if(now < wheelLock) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if(Math.abs(d) < 8) return;
    wheelLock = now + 180;
    setIndex(carIndex + (d>0 ? 1 : -1));
  }, {passive:false});
  document.addEventListener('keydown', e=>{
    if(!$('screen-select').classList.contains('active')) return;
    if(document.querySelector('.modal-overlay.show')) return;
    if(e.key==='ArrowLeft') setIndex(carIndex-1);
    else if(e.key==='ArrowRight') setIndex(carIndex+1);
  });
  window.addEventListener('resize', ()=> layoutCarousel());
})();

// 選択画面をまるごと描き直す（ラウンドの始まりと初期化で使う）
function renderSelect(){
  refreshCarList();
  renderCarousel(); renderBig(0); renderSlots(); renderTrendPanel();
}

document.getElementById('nextBtn').addEventListener('click', ()=>{
  if(!selectedMaleId || !selectedFemaleId) return;
  renderCrossbreedScreen();
  showScreen('screen-crossbreed');
});

/* ---------- CROSSBREED 画面（配合ライン）----------
   「開始する」を押すと、親の風船が部品ごとにバラバラになって配合機へ吸い込まれ、
   機械の中でねじられ、完成したらフラッシュとともに誕生の画面へ進む。
   ※ 繁殖の計算そのものは、これまでと同じ処理（押した瞬間に済ませている）。 */
let cbTimers = [], cbRunning = false, cbPctTimer = null;
function cbCancel(){
  cbTimers.forEach(clearTimeout); cbTimers = [];
  clearInterval(cbPctTimer); cbPctTimer = null; cbRunning = false;
  const sb = document.getElementById('startBreedBtn'), sk = document.getElementById('cbSkip');
  if(sb) sb.hidden = false;
  if(sk) sk.hidden = true;
}

function renderCrossbreedScreen(){
  cbCancel();
  const male = dogs.find(d=>d.id===selectedMaleId);
  const female = dogs.find(d=>d.id===selectedFemaleId);
  const sc = 1.42, W = 900;
  const T1 = {x:8, y:74}, T2 = {x:W-8-220*sc, y:74}, mc = {x:450, y:206};   // 左の親・右の親・機械の窓の中心
  const bm = balloonParts(male, {norm:true}), bf = balloonParts(female, {norm:true});
  // 部品ごとに「機械の窓まで、どれだけ動くか」を計算して、CSS変数で渡す
  const ps = (b, T, flip) => (pt, i) => {
    const lx = 110 + b.k*(pt.cx + b.dx - 110), ly = b.G + b.k*(pt.cy - b.G);
    const X = T.x + sc*(flip ? 220 - lx : lx), Y = T.y + sc*ly, f = sc*b.k;
    const dx = (mc.x - X)/f * (flip ? -1 : 1), dy = (mc.y - Y)/f;
    const rot = (i%2 ? 1 : -1) * (120 + (i*53)%200);
    return `--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;--r:${rot}deg;--d:${(i*48)%460};`;
  };
  const parent = (b, T, flip) =>
    `<g class="cb-parent" transform="translate(${T.x} ${T.y}) scale(${sc})"><g class="cb-idle cbp">${balloonShadow(b)}${balloonGroup(b, flip, ps(b, T, flip))}</g></g>`;
  const cA = popColor(male.color), cB = popColor(female.color), cM = mixHex(cA, cB, 0.5);
  const label = (x, sex, d) => `<text x="${x}" y="376" text-anchor="middle" font-size="17" font-weight="900" fill="#1F2A6E">${sex} ${d.name}</text>`+
                              `<text x="${x}" y="393" text-anchor="middle" font-size="11" font-family="IBM Plex Mono, monospace" fill="#4A5593">${d.breed}</text>`;
  const stage = document.getElementById('cbStage');
  stage.className = 'cb-stage';
  stage.innerHTML = `
  <svg viewBox="0 0 900 400" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="hz" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="8" height="16" fill="#FFD36A"/><rect x="8" width="8" height="16" fill="#1F2A6E"/></pattern></defs>
    <rect x="0" y="344" width="900" height="10" fill="#1F2A6E"/><rect x="0" y="354" width="900" height="8" fill="url(#hz)"/>
    <path class="cb-pipe" d="M322 206 H372 M528 206 H578" stroke="#1F2A6E" stroke-width="7" stroke-dasharray="10 10" fill="none"/>
    ${parent(bm, T1, false)}${parent(bf, T2, true)}
    ${label(T1.x+110*sc, '♂', male)}${label(T2.x+110*sc, '♀', female)}
    <g class="cb-machine">
      <rect x="376" y="100" width="156" height="234" rx="8" fill="#1F2A6E"/>
      <rect x="372" y="96" width="156" height="234" rx="8" fill="#F3F6FB" stroke="#1F2A6E" stroke-width="4"/>
      <rect x="372" y="96" width="156" height="28" fill="#FFD36A" stroke="#1F2A6E" stroke-width="4"/>
      <text x="456" y="115" text-anchor="middle" font-size="12" font-weight="600" font-family="IBM Plex Mono, monospace" fill="#1F2A6E">MIXER M-07</text>
      <circle class="cb-lamp" cx="388" cy="110" r="5.5" fill="#648EDE" stroke="#1F2A6E" stroke-width="2"/>
      <circle cx="450" cy="206" r="54" fill="#D4E1FA" stroke="#1F2A6E" stroke-width="4"/>
      <g class="mixwrap"><g transform="translate(450 206)"><g class="mix">
        <rect x="-27" y="-7" width="54" height="14" rx="7" fill="${cA}" stroke="#1F2A6E" stroke-width="3"/>
        <rect x="-27" y="-7" width="54" height="14" rx="7" fill="${cB}" stroke="#1F2A6E" stroke-width="3" transform="rotate(60)"/>
        <rect x="-27" y="-7" width="54" height="14" rx="7" fill="${cM}" stroke="#1F2A6E" stroke-width="3" transform="rotate(120)"/>
      </g></g></g>
      <circle cx="450" cy="206" r="54" fill="none" stroke="#1F2A6E" stroke-width="4"/>
      <rect x="398" y="276" width="104" height="14" fill="#E3EAF5" stroke="#1F2A6E" stroke-width="3"/>
      <rect class="cb-gauge-fill" x="398" y="276" width="0" height="14" fill="#FFD36A" stroke="#1F2A6E" stroke-width="0"/>
      <rect x="398" y="276" width="104" height="14" fill="none" stroke="#1F2A6E" stroke-width="3"/>
      <text id="cbPct" x="450" y="314" text-anchor="middle" font-size="15" font-weight="600" font-family="IBM Plex Mono, monospace" fill="#1F2A6E">0%</text>
      <rect x="360" y="330" width="180" height="14" fill="#1F2A6E"/>
    </g>
  </svg><div class="cb-flash" id="cbFlash"></div>`;
  document.getElementById('cbSkip').hidden = true;
  document.getElementById('startBreedBtn').hidden = false;
}

function runCrossbreed(){
  if(cbRunning) return;
  cbRunning = true;
  document.getElementById('startBreedBtn').hidden = true;
  document.getElementById('cbSkip').hidden = false;
  document.getElementById('endBtn').disabled = true;
  // --- 繁殖の計算（これまでと同じ処理）---
  const male = dogs.find(d=>d.id===selectedMaleId);
  const female = dogs.find(d=>d.id===selectedFemaleId);
  lastChild = breed(male, female);
  lastParents = {male, female};
  roundCount++;
  lastChild.round = roundCount;
  allDogs.push(lastChild);
  renderHeader();
  female.breedingCount++;
  // 引退イベントは、ちょうど上限回数(3回)に達した瞬間だけ表示する。
  // ここで「繁殖犬として残す」を選んだ場合、4回目の繁殖も可能になるが、
  // 4回目以降は自動的に選択不可になる（FEMALE_HARD_LIMITで判定）ため、
  // このイベントを再度表示する必要はない。
  retirePending = (female.breedingCount === FEMALE_BREEDING_LIMIT) ? female : null;
  renderResultScreen();   // 誕生の画面の中身は先に用意しておく（画面が表示された時点で演出が始まる）
  // --- 演出 ---
  document.getElementById('cbStage').classList.add('run');
  cbTimers.push(setTimeout(()=>{
    let p = 0;
    cbPctTimer = setInterval(()=>{ p = Math.min(100, p+4); const el = document.getElementById('cbPct'); if(el) el.textContent = p+'%'; if(p>=100) clearInterval(cbPctTimer); }, 55);
  }, 1050));
  cbTimers.push(setTimeout(()=>{ const f = document.getElementById('cbFlash'); if(f) f.classList.add('go'); }, 2480));
  cbTimers.push(setTimeout(finishCrossbreed, 2800));
}
function finishCrossbreed(){ if(!cbRunning) return; showScreen('screen-result'); }
document.getElementById('startBreedBtn').addEventListener('click', runCrossbreed);
document.getElementById('cbSkip').addEventListener('click', finishCrossbreed);

/* ---------- 繁殖ロジック ----------
   親の特徴＋ランダム性で子犬の見た目を決定する。
   ・毛色：両親の色をランダムな比率でブレンド（10%で突然変異）
   ・耳の形／毛の長さ：どちらかの親から遺伝（10%で突然変異）
   ・サイズ：両親の平均±ランダムなブレ
   ・犬種：両親が同じ犬種なら純血種、違えばミックスとして命名
   評価（犬種標準・人気・価格）はここでは計算しない。表示のたびに
   「今季の理想像」と比較して計算し直す（流行が変われば同じ犬でも
   評価が変わる）ため。
------------------------------------------------------------ */
function breed(parentA, parentB){
  const rand = Math.random;
  const t = rand();
  let colorRgb = mix(hexToRgb(parentA.color), hexToRgb(parentB.color), t);
  let colorMut = false;
  if(rand()<0.1){
    // 突然変異は明るさだけを変える（色相は変えない）。
    // 以前は赤・緑・青を別々に動かしていたため、不自然な色の子犬が生まれていた
    colorMut = true;
    const factor = 0.75 + rand()*0.5; // 0.75〜1.25倍（比率が保たれるので色相は変わらない）
    colorRgb = colorRgb.map(c=>Math.min(255, c*factor));
  }
  const color = rgbToHex(colorRgb);
  const earFromA = rand()<0.5;
  let earType = earFromA ? parentA.earType : parentB.earType, earMut = false;
  if(rand()<0.1){ earMut = true; earType = earType==='floppy'?'pointy':'floppy'; }
  const furFromA = rand()<0.5;
  let furLength = furFromA ? parentA.furLength : parentB.furLength, furMut = false;
  if(rand()<0.1){ furMut = true; furLength = furLength==='short'?'long':'short'; }
  let size = (parentA.size+parentB.size)/2 + (rand()-0.5)*0.15;
  size = Math.max(0.4, Math.min(1.1, size));
  const sex = rand()<0.5 ? 'M':'F';
  // 性格：両親から1つずつ受け継ぐ（同じ場合は1つ）
  const pick = arr => arr && arr.length ? arr[Math.floor(rand()*arr.length)] : null;
  const temperament = [...new Set([pick(parentA.temperament), pick(parentB.temperament)].filter(Boolean))];
  childCounter++;
  const breedLabel = (parentA.breed===parentB.breed) ? parentA.breed : `ミックス（${parentA.breed} × ${parentB.breed}）`;
  return { id:'child'+childCounter, name:'子犬 #'+childCounter, breed:breedLabel, sex, color, earType, furLength, size, breedingCount:0, temperament, age:BASE_AGE,
    shape: blendShape(shapeOf(parentA), shapeOf(parentB)),
    // 誰から何を受け継いだか（誕生の画面で見せるための記録。A=父、B=母）
    inherit: { t, colorMut, earFrom: earFromA?'A':'B', earMut, furFrom: furFromA?'A':'B', furMut, sizeA: parentA.size, sizeB: parentB.size } };
}

/* ---------- RESULT 画面（出荷検品：子犬の誕生）----------
   ポンプで風船が部品ごとにふくらみ、ぽんとはねて、値札と検品印がつく。
   左のスペック表には「誰から何を受け継いだか」を出す。                     */
const PUMP_SVG = `<svg viewBox="0 0 100 170" xmlns="http://www.w3.org/2000/svg">
  <path d="M72 120 C104 120 118 96 150 98" fill="none" stroke="#1F2A6E" stroke-width="9" stroke-linecap="round"/>
  <path d="M72 120 C104 120 118 96 150 98" fill="none" stroke="#FFD36A" stroke-width="4" stroke-linecap="round"/>
  <g class="handle"><rect x="46" y="6" width="8" height="70" fill="#1F2A6E"/><rect x="20" y="2" width="60" height="13" rx="6" fill="#FFD36A" stroke="#1F2A6E" stroke-width="3"/></g>
  <g class="pump-body"><rect x="30" y="64" width="40" height="84" fill="#F3F6FB" stroke="#1F2A6E" stroke-width="4"/><rect x="30" y="104" width="40" height="24" fill="#648EDE" stroke="#1F2A6E" stroke-width="4"/></g>
  <rect x="12" y="148" width="76" height="14" fill="#1F2A6E"/></svg>`;

function renderResultScreen(){
  const c = lastChild, ev = computeEvaluation(c, currentIdeal), gr = gradeOf(ev.standard), inh = c.inherit || {};
  const p = lastParents || {};
  const colA = p.male ? popColor(p.male.color) : '#cccccc', colB = p.female ? popColor(p.female.color) : '#cccccc';
  const t = inh.t ?? 0.5;
  const chip = (from, mut) => mut ? '<span class="chip x">突然変異</span>' : from==='A' ? '<span class="chip b">父より</span>' : '<span class="chip p">母より</span>';
  let r = 0; const R = () => `style="--r:${r++}"`;   // 表示がひとつずつ出てくる順番
  $('resultTitle').textContent = `${c.name} が生まれた`;
  $('infoPanel').innerHTML = `
    <div class="rs-head"><span class="pno">NO. ${prodNo(c)}</span><span class="grade g-${gr.k}">${gr.label}</span></div>
    <div class="rs-name">${c.name}<span class="sx ${c.sex}">${c.sex==='M'?'♂':'♀'}</span></div>
    <div class="rs-parents">${p.male?'♂ '+p.male.name:''} × ${p.female?'♀ '+p.female.name:''}　／　${c.breed}</div>
    <div class="rs-sub">INHERITANCE ／ 受け継いだ特徴</div>
    <table class="inh">
      <tr ${R()}><th>毛色</th><td><span class="sw" style="background:${colA}"></span><span class="mixbar"><i style="width:${((1-t)*100).toFixed(0)}%;background:${colA}"></i><i style="width:${(t*100).toFixed(0)}%;background:${colB}"></i></span><span class="sw" style="background:${colB}"></span> → <span class="sw" style="background:${popColor(c.color)}"></span> ${inh.colorMut ? '<span class="chip x">突然変異</span>' : ''}</td></tr>
      <tr ${R()}><th>耳</th><td>${chip(inh.earFrom, inh.earMut)} ${c.earType==='floppy'?'垂れ耳':'立ち耳'}</td></tr>
      <tr ${R()}><th>コート</th><td>${chip(inh.furFrom, inh.furMut)} ${c.furLength==='long'?'長毛':'短毛'}</td></tr>
      <tr ${R()}><th>体格</th><td>${(inh.sizeA ?? 0).toFixed(2)} × ${(inh.sizeB ?? 0).toFixed(2)} → <b>${c.size.toFixed(2)}</b></td></tr>
      <tr ${R()}><th>性格</th><td>${(c.temperament||[]).join('・') || '—'}</td></tr>
    </table>
    <div class="rs-sub">EVALUATION ／ 評価</div>
    <dl class="spec">
      <div ${R()}><dt>犬種標準</dt><dd><span class="gauge"><i style="width:${ev.standard}%"></i></span>${ev.standard}%</dd></div>
      <div ${R()}><dt>需要</dt><dd class="stars">${starString(ev.popularity)}</dd></div>
      <div ${R()}><dt>想定価格</dt><dd class="mono">${formatYen(ev.price)}</dd></div>
    </dl>`;
  $('pupIcon').innerHTML = dogSVG(c, {norm:true, inflate:true});
  $('pump').innerHTML = PUMP_SVG;
  $('resTag').innerHTML = `<div class="tag-card"><div class="t-l">PRICE</div><div class="t-p">${formatYen(ev.price)}</div><div class="t-s">標準 ${ev.standard}%</div></div>`;
  const st = $('resStamp');
  st.className = 'res-stamp' + (gr.k==='x' ? ' x' : '');
  st.innerHTML = gr.k==='x' ? '規格外<small>NON-STANDARD</small>' : `検品済 ${gr.mark}<small>INSPECTED</small>`;
  // 紙吹雪（ポップな配色の小さな風船と紙片）
  const cols = ['#648EDE','#FFD36A','#E8618C','#1F2A6E','#FFFFFF'];
  $('confetti').innerHTML = Array.from({length:36}, (_,i)=>{
    const a = -Math.PI*(0.08 + Math.random()*0.84), dist = 130 + Math.random()*210;
    return `<i class="${i%3===0?'o':''}" style="--x:${(Math.cos(a)*dist).toFixed(0)}px;--y:${(Math.sin(a)*dist - 30).toFixed(0)}px;--r:${(Math.random()*540-270).toFixed(0)}deg;--c:${cols[i%cols.length]};--dl:${(Math.random()*180)|0}"></i>`;
  }).join('');
  // 売り方ごとの受取額を計算してボタンに表示する
  lastOffers = {
    shop: roundYen(ev.price * SHOP_RATE),
    self: roundYen(ev.price * selfSellRate(ev.popularity))
  };
  document.getElementById('shopBtn').textContent = `ペットショップへ売る（${formatYen(lastOffers.shop)}）`;
  document.getElementById('selfSellBtn').textContent = `自分で売る（${formatYen(lastOffers.self)}）`;
}

let lastOffers = {shop:0, self:0};

function afterResultAction(keepChild, earned){
  if(keepChild){
    dogs.push(lastChild);
  } else {
    outcomes[lastChild.id] = {status:'sold', amount: earned || 0};
  }
  totalRevenue += (earned || 0);
  renderHeader();
  if(retirePending){
    renderRetireScreen();
    showScreen('screen-retire');
  } else {
    advanceGeneration();
  }
}
document.getElementById('keepBtn').addEventListener('click', ()=> afterResultAction(true, 0));
document.getElementById('shopBtn').addEventListener('click', ()=> afterResultAction(false, lastOffers.shop));
document.getElementById('selfSellBtn').addEventListener('click', ()=> afterResultAction(false, lastOffers.self));

/* ---------- RETIRE 画面 ---------- */
function renderRetireScreen(){
  const f = retirePending;
  document.getElementById('retireIcon').innerHTML = dogSVG(f, {norm:true});
  document.getElementById('retireLabel').textContent = `♀ ${f.name}（${f.breed}） ${BASE_AGE+f.breedingCount}歳`;
  retireSellAmount = roundYen(computeEvaluation(f, currentIdeal).price * RETIRED_SELL_RATE);
  document.getElementById('retireAdoptBtn').textContent = '里親に出す（無償）';
  document.getElementById('retireSellBtn').textContent = `自分で売る（${formatYen(retireSellAmount)}）`;
}
let retireSellAmount = 0;

function finishRetire(remove, earned){
  if(remove){
    dogs = dogs.filter(d=>d.id!==retirePending.id);
    outcomes[retirePending.id] = (earned > 0)
      ? {status:'sold', amount: earned}
      : {status:'adopted', amount: 0};
  }
  totalRevenue += (earned || 0);
  retirePending = null;
  advanceGeneration(); // 内部でヘッダー（総収益）も更新される
}
document.getElementById('retireKeepBtn').addEventListener('click', ()=> finishRetire(false, 0));
document.getElementById('retireAdoptBtn').addEventListener('click', ()=> finishRetire(true, 0));
document.getElementById('retireSellBtn').addEventListener('click', ()=> finishRetire(true, retireSellAmount));

/* ---------- 世代を進める ---------- */
function advanceGeneration(){
  // 繁殖回数が上限に達していたら、次の選択画面には進まず終了の確認を出す
  if(roundCount >= maxRounds){
    showLimitPrompt();
    return;
  }
  previousIdeal = cloneIdeal(currentIdeal);
  currentIdeal = nextIdeal(currentIdeal);
  selectedMaleId = null; selectedFemaleId = null;
  renderHeader();
  pickPerson(); carIndex = 0;
  renderSelect();
  showScreen('screen-select');
  showIdealModal();
}

/* ---------- 体験の終了 ---------- */
function showEndModal({title, desc, primaryLabel, onPrimary, secondaryLabel, onSecondary}){
  document.getElementById('endModalTitle').textContent = title;
  document.getElementById('endModalDesc').textContent = desc;
  const p = document.getElementById('endModalPrimary');
  const s = document.getElementById('endModalSecondary');
  p.textContent = primaryLabel;
  p.onclick = ()=>{ hideEndModal(); onPrimary(); };
  if(secondaryLabel){
    s.style.display = '';
    s.textContent = secondaryLabel;
    s.onclick = ()=>{ hideEndModal(); onSecondary(); };
  } else {
    s.style.display = 'none';
  }
  document.getElementById('endModal').classList.add('show');
}
function hideEndModal(){ document.getElementById('endModal').classList.remove('show'); }

// 上限（5回／10回）に達したとき
function showLimitPrompt(){
  if(maxRounds >= ROUNDS_ABSOLUTE_MAX){
    showEndModal({
      title: `${roundCount}回の繁殖が終わりました`,
      desc: '体験を終了します。',
      primaryLabel: '結果を見る',
      onPrimary: showEnding
    });
  } else {
    showEndModal({
      title: `${roundCount}回の繁殖が終わりました`,
      desc: '体験を終了します。',
      primaryLabel: '体験を終了する',
      onPrimary: showEnding,
      secondaryLabel: `もう少し続ける（+${ROUNDS_EXTEND}回）`,
      onSecondary: ()=>{
        maxRounds = Math.min(ROUNDS_ABSOLUTE_MAX, maxRounds + ROUNDS_EXTEND);
        advanceGeneration();
      }
    });
  }
}

// 常時表示の「体験を終了する」ボタン
document.getElementById('endBtn').addEventListener('click', ()=>{
  showEndModal({
    title: '体験を終了しますか？',
    desc: '',
    primaryLabel: '終了する',
    onPrimary: showEnding,
    secondaryLabel: '続ける',
    onSecondary: ()=>{}
  });
});

/* ---------- 最終画面（記録簿）----------
   総収益を大きく見せたうえで、関わった犬すべての行方を
   同じ淡々としたトーンで並べる。
------------------------------------------------------------ */
function statusOf(d){
  const o = outcomes[d.id];
  if(o && o.status==='sold')    return {key:'sold',    label: `販売済み ${formatYen(o.amount)}`};
  if(o && o.status==='adopted') return {key:'adopted', label: '里親'};
  if(d.sex==='F' && d.breedingCount >= FEMALE_HARD_LIMIT) return {key:'retired', label:'引退'};
  return {key:'active', label:'現役'};
}

function showEnding(){
  const rows = allDogs.map(d=>({d, st: statusOf(d)}));
  const count = k => rows.filter(r=>r.st.key===k).length;

  document.getElementById('endSub').textContent = `${roundCount}回の繁殖の成果`;
  document.getElementById('endRevenue').textContent = formatYen(totalRevenue);
  document.getElementById('endCounts').innerHTML = `
    <div>関わった犬<br><b>${rows.length}匹</b></div>
    <div>現役<br><b>${count('active')}匹</b></div>
    <div>販売済み<br><b>${count('sold')}匹</b></div>
    <div>引退<br><b>${count('retired')}匹</b></div>
    <div>里親<br><b>${count('adopted')}匹</b></div>
  `;
  document.getElementById('ledgerList').innerHTML = rows.map(({d, st})=>`
    <div class="ledger-row">
      <div class="ledger-icon">${dogSVG(d,{norm:true})}</div>
      <div class="ledger-no">${prodNo(d)}</div>
      <div class="ledger-name">${d.name}（${d.breed}）<span>${d.sex==='M'?'♂':'♀'}・${d.round ? d.round+'回目の繁殖' : '初期'}</span></div>
      <div class="ledger-tag ${st.key}">${st.label}</div>
    </div>
  `).join('');
  showScreen('screen-ending');
}
document.getElementById('restartBtn').addEventListener('click', ()=> location.reload());

/* ---------- OP（タイトル → 説明 → ゲーム開始）---------- */
function renderTitleDogs(){
  const seen = new Set(), picks = [];
  dogs.forEach(d=>{ if(!seen.has(d.breed)){ seen.add(d.breed); picks.push(d); } });   // 犬種ごとに1匹ずつ
  const item = d => `<div class="belt-item"><div class="bi-no mono">NO. ${prodNo(d)}</div>${dogSVG(d,{norm:true})}<div class="bi-name">${d.breed}</div></div>`;
  const html = picks.map(item).join('');
  document.getElementById('opDogs').innerHTML = html + html;   // 切れ目なく流れるように2回ぶん並べる
}
/* ---------- 作品について（キャプション＋作者の意図）----------
   教授への見せ方を比べるため、URLの末尾（#の後）で表示案を切り替える。
     （なし）  … 作品について を表示しない（現在の形）
     #before … A案：体験の前（タイトル → 作品について → 説明 → ゲーム）
     #after  … B案：体験の後（最終画面に「作品について」ボタンを出す）
     #link   … C案：タイトル画面の隅に「作品について」リンクを置く
   ※ 下の文面は仮のもの。作者本人の言葉に差し替えること。 */
const ABOUT_PARAGRAPHS = [
  '「かわいい」「珍しい」という需要から、新しい犬種名を持つミックス犬が生まれていることに、違和感がありました。',
  '調べるうちに、純血種もまた、人間が見た目や血統を選び続けてきた結果の姿だと気づきました。',
  '犬の価値は、見た目・血統・人気・価格という、人間が決めた基準によって決められています。',
  'この作品では、あなた自身がブリーダーとしてその基準に従い、犬を選び、価値をつけていきます。',
  'その選択は、本当に犬にとっての理想だったのでしょうか。'
];
const VERSION_LABELS = {
  before: '表示案A：体験の前に組み込む',
  after:  '表示案B：体験の後に組み込む',
  link:   '表示案C：タイトルの隅にリンク'
};
const aboutVersion = (()=>{ const v = location.hash.replace('#',''); return VERSION_LABELS[v] ? v : ''; })();
window.addEventListener('hashchange', ()=> location.reload()); // 同じタブで案を切り替えたとき用

function showAbout(nextLabel, nextAction){
  document.getElementById('aboutText').innerHTML = ABOUT_PARAGRAPHS.map(t=>`<p>${t}</p>`).join('');
  const btn = document.getElementById('aboutNextBtn');
  btn.textContent = nextLabel;
  btn.onclick = nextAction;
  showScreen('screen-about');
}

document.getElementById('titleStartBtn').addEventListener('click', ()=>{
  if(aboutVersion==='before') showAbout('次へ', ()=> showScreen('screen-intro'));
  else showScreen('screen-intro');
});
document.getElementById('aboutLink').addEventListener('click', e=>{
  e.preventDefault();
  showAbout('戻る', ()=> showScreen('screen-title'));
});
document.getElementById('aboutAfterBtn').addEventListener('click', ()=>{
  showAbout('最初に戻る', ()=> location.reload());
});
document.getElementById('introStartBtn').addEventListener('click', ()=>{
  showScreen('screen-select');
  showIdealModal(); // 選択画面に触る前に、まず今季の理想像を見せる
});

/* ---------- 初期化 ---------- */
renderHeader();
pickPerson();
renderSelect();
renderTitleDogs();
showScreen('screen-title');
if(aboutVersion){
  const lab = document.getElementById('verLabel');
  lab.textContent = VERSION_LABELS[aboutVersion];
  lab.hidden = false;
}
document.getElementById('aboutLink').hidden = (aboutVersion !== 'link');
document.getElementById('aboutAfterBtn').hidden = (aboutVersion !== 'after');
// B案では、最終画面のボタンは「次へ」だけ（結果 → 作品について → 最初に戻る、と選ばずに進む）
document.getElementById('restartBtn').hidden = (aboutVersion === 'after');