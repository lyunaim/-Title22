'use strict';
/* 9절 구조 변화 실험 — AI가 노동을 대체하면(임금비중 τ↓) 줄어든 인건비가 어디로 가는지에 따라 소득 분배가 어떻게 달라지는가.
   계산은 worker.js → model_features.py의 tech_shift()가 맡고, 이 파일은 입력·표시만 담당한다.
   app.js·features.js·lab.js의 전역(call, info, sectors, secIdx, el, card, moneyCard, fmtM, fmtP, won, signed, smallButton …)을 이어서 쓴다.
   금액 단위: 백만원(2023년 경상가격, 생산자가격) / 비율: % / 화면의 큰 금액은 조원(1조원 = 1,000,000백만원)으로도 적는다.
   프리셋의 대상 업종과 τ·φ는 설명을 위한 가정이며 실제 AI 도입 통계가 아니다. */

/* ---------------------------------------------------------------- 프리셋 */
const TECH_BUYER_NAME = '기타 IT서비스';
const TECH_MAX = 12;
const TECH_PRESETS = [
  { id: 'ai9', title: 'AI 노출 서비스업 9개', tau: 20, phi: 50, imp: 0,
    names: ['법무 및 회계서비스', '광고', '금융투자기관', '기타 금융중개기관', '금융 및 보험 보조서비스', '생명보험', '비생명보험', '소프트웨어 개발 공급', '시장조사 및 경영지원서비스'],
    story: '문서·분석·상담 같은 인지 노동의 비중이 큰 법무·회계, 광고, 금융·보험, 소프트웨어, 경영지원 업종 9개를 AI 노출 업종으로 가정하고, 임금비중이 20% 줄어 그 절감분의 절반을 IT 서비스 구입에 쓰는 경우입니다. 업종 선정과 τ·φ는 모두 가정입니다.' },
  { id: 'fin', title: '금융·보험업만', tau: 20, phi: 50, imp: 0,
    names: ['금융투자기관', '기타 금융중개기관', '금융 및 보험 보조서비스', '생명보험', '비생명보험'],
    story: '금융·보험 5개 업종만 대상으로 한 경우입니다. 같은 τ·φ에서 대상 범위만 좁혀, 업종별로 소득 이동의 크기가 어떻게 다른지 비교하는 데 씁니다.' },
  { id: 'pro', title: '전문·사무 서비스만', tau: 20, phi: 50, imp: 0,
    names: ['법무 및 회계서비스', '광고', '소프트웨어 개발 공급', '시장조사 및 경영지원서비스'],
    story: '법무·회계, 광고, 소프트웨어 개발, 경영지원 4개 업종만 대상으로 한 경우입니다.' },
];

/* ---------------------------------------------------------------- 상태 */
const techState = { targets: [] };            // 입력 상태 (화면 입력란과 동기화)
let techResult = null, techRun = null, techSeq = 0;   // techRun: 마지막 실행의 입력 스냅샷
const TECH_IDS = ['t-q', 't-sector', 't-add', 't-bq', 't-buyer', 't-tau', 't-phi', 't-imp', 't-run'];

const techFind = name => sectors.find(s => s.n === name);       // 프리셋은 이름이 정확히 같은 산업만 쓴다(다른 분류 수준에서 엉뚱한 산업이 잡히지 않게)
const jo = v => n2.format(Math.abs(v) / 1e6);                   // 백만원 → 조원 숫자
const joS = v => signed(v, x => n2.format(x / 1e6)) + '조원';    // 부호 있는 조원

const baseApplyInfoTech = window.applyInfo;
window.applyInfo = function (inf) {
  baseApplyInfoTech(inf);
  onInfoTech();
};

function onInfoTech() {
  techState.targets = [];
  techResult = null; techRun = null; techSeq++;
  $('t-results').hidden = true; $('t-story').hidden = true;
  for (const id of TECH_IDS) $(id).disabled = false;
  $('t-q').value = ''; $('t-bq').value = '';
  fillSectorSelect($('t-sector'), '', s => !s.zero);
  fillSectorSelect($('t-buyer'), '', () => true);
  const b = techFind(TECH_BUYER_NAME) || sectors.find(s => !s.zero && /IT서비스|정보서비스/.test(s.n));
  if (b) $('t-buyer').value = b.c;
  setTKappa(null, 0.6);
  renderTechPresets();
  renderTechTargets();
  $('t-status').textContent = info.label + ' 표(' + info.n + '개 산업)가 준비됐습니다. 프리셋을 고르거나 대상 산업을 추가하세요.';
}

function techInvalidate() {
  techResult = null; techRun = null; techSeq++;
  $('t-results').hidden = true;
}

/* ---------------------------------------------------------------- 9-1 설정 */
function renderTechPresets() {
  $('t-presets').replaceChildren(...TECH_PRESETS.map(p => {
    const b = el('button', p.title, 'ghost'); b.type = 'button';
    b.onclick = () => applyTechPreset(p);
    return b;
  }));
}

function applyTechPreset(p) {
  const found = p.names.map(nm => techFind(nm)).filter(s => s && !s.zero);
  const miss = p.names.filter(nm => !techFind(nm));
  $('t-story').hidden = false;
  if (!found.length) {
    $('t-story').textContent = '현재 분류 수준(' + info.label + ')에는 이 프리셋의 산업이 없습니다. 기본부문 표로 전환하거나 대상 산업을 직접 고르세요.';
    return;
  }
  techState.targets = found.map(s => ({ code: s.c, name: s.n }));
  $('t-tau').value = p.tau; $('t-phi').value = p.phi; $('t-imp').value = p.imp;
  const b = techFind(TECH_BUYER_NAME);
  if (b) { $('t-bq').value = ''; fillSectorSelect($('t-buyer'), '', () => true); $('t-buyer').value = b.c; }
  $('t-story').textContent = p.title + ' — ' + p.story + (miss.length ? ' (이 분류 수준에 없어 빠진 산업: ' + miss.join(', ') + ')' : '');
  techInvalidate(); renderTechTargets();
  $('t-status').textContent = '프리셋을 채웠습니다. 값을 확인하고 \'실험 실행\'을 누르세요.';
}

function renderTechTargets() {
  $('t-targets').replaceChildren(...techState.targets.map((t, i) => {
    const li = el('li', t.code + ' ' + t.name);
    const b = el('button', '제거'); b.type = 'button'; b.setAttribute('aria-label', t.name + ' 대상에서 제거');
    b.onclick = () => { techState.targets.splice(i, 1); techInvalidate(); renderTechTargets(); };
    li.append(b); return li;
  }));
  updateTechPreview();
}

function techInputs() {
  const tau = Number.parseFloat($('t-tau').value), phi = Number.parseFloat($('t-phi').value), imp = Number.parseFloat($('t-imp').value);
  return { tau, phi, imp, buyer: $('t-buyer').value };
}
function techInputError(v) {
  if (!techState.targets.length) return '대상 산업을 한 개 이상 추가하세요.';
  if (!(v.tau > 0 && v.tau <= 100)) return '임금비중 감소율 τ는 0 초과 100 이하여야 합니다.';
  if (!(v.phi >= 0 && v.phi <= 100)) return 'IT 구입 비율 φ는 0 이상 100 이하여야 합니다.';
  if (!(v.imp >= 0 && v.imp <= 100)) return '수입 비중은 0 이상 100 이하여야 합니다.';
  if (!v.buyer || !secIdx.get(v.buyer)) return 'IT 서비스 구입처 산업을 고르세요.';
  return '';
}
function updateTechPreview() {
  if (!info) { $('t-preview').textContent = ''; return; }
  const v = techInputs(), err = techInputError(v);
  if (err) { $('t-preview').textContent = err; return; }
  const b = secIdx.get(v.buyer);
  $('t-preview').textContent = '대상 ' + techState.targets.length + '개 산업의 임금비중을 ' + n2.format(v.tau) + '% 줄이고, 줄어든 인건비의 ' + n2.format(v.phi) + '%로 「' + b.n + '」 서비스를 사며' +
    (v.imp > 0 ? '(그중 ' + n2.format(v.imp) + '%는 수입)' : '') + ', 나머지 ' + n2.format(100 - v.phi) + '%는 영업잉여가 됩니다.';
}

function techKappa() { return $('t-k-on').checked ? Number.parseFloat($('t-k').value) : null; }
function setTKappa(k, fallback) {
  const can = !!(info && info.closure && info.closure.ok);
  $('t-k-on').disabled = !can; $('t-k').disabled = !can;
  const on = can && k != null;
  $('t-k-on').checked = on;
  if (k != null && Number.isFinite(Number(k))) $('t-k').value = k; else if (fallback != null) $('t-k').value = fallback;
  $('t-k-box').hidden = !on;
}

$('t-q').oninput = () => fillSectorSelect($('t-sector'), $('t-q').value, s => !s.zero);
$('t-bq').oninput = () => { fillSectorSelect($('t-buyer'), $('t-bq').value, () => true); techInvalidate(); updateTechPreview(); };
$('t-add').onclick = () => {
  const s = secIdx.get($('t-sector').value);
  if (!s) { $('t-status').textContent = '추가할 산업을 고르세요.'; return; }
  if (techState.targets.some(t => t.code === s.c)) return;
  if (techState.targets.length >= TECH_MAX) { $('t-status').textContent = '대상 산업은 최대 ' + TECH_MAX + '개까지입니다.'; return; }
  techState.targets.push({ code: s.c, name: s.n });
  techInvalidate(); renderTechTargets();
};
for (const id of ['t-tau', 't-phi', 't-imp', 't-k']) $(id).oninput = () => { techInvalidate(); updateTechPreview(); };
$('t-buyer').onchange = () => { techInvalidate(); updateTechPreview(); };
$('t-k-on').onchange = () => { $('t-k-box').hidden = !$('t-k-on').checked; techInvalidate(); };
$('t-form').onsubmit = e => { e.preventDefault(); runTech(); };

/* ---------------------------------------------------------------- 실행 */
async function runTech() {
  const v = techInputs(), err = techInputError(v);
  if (err) { $('t-status').textContent = err; return; }
  const kappa = techKappa();
  if (kappa != null && !(kappa >= 0 && kappa <= 1)) { $('t-status').textContent = '소비성향 κ는 0 이상 1 이하의 숫자로 입력하세요.'; return; }
  const payload = { codes: techState.targets.map(t => t.code), tau: v.tau, phi: v.phi, imp: v.imp, buyer: v.buyer, kappa };
  const mine = info, seq = ++techSeq;
  $('t-run').disabled = true;
  $('t-status').textContent = '계산 중…';
  try {
    const r = await call('tech', payload);
    if (info !== mine || seq !== techSeq) return;
    techResult = r;
    techRun = { payload, targets: techState.targets.map(t => ({ code: t.code, name: t.name })) };
    renderTech(r);
    $('t-status').textContent = '계산 완료. 아래 결과는 현재 입력에 대응합니다.';
  } catch (e) {
    techResult = null; techRun = null; $('t-results').hidden = true;
    $('t-status').textContent = '계산 실패: ' + e.message;
  } finally { $('t-run').disabled = false; }
}

/* ---------------------------------------------------------------- 결과 표시 */
const laborShare = m => (m.va ? m.wage / m.va * 100 : null);

function techNarrative(r) {
  const out = [], b = r.buyer, d = r.delta, dc = r.decomp;
  const saving = r.targets.reduce((s, t) => s + t.saving, 0);
  out.push('대상 ' + r.targets.length + '개 산업(2023년 피용자보수 ' + jo(r.targetWage) + '조원, 전체 피용자보수의 ' + n1.format(r.targetWage / r.totalWage * 100) + '%)에서 임금비중이 ' + n2.format(r.tau) +
    '% 줄어 인건비 ' + jo(saving) + '조원이 절감됩니다. 이 가운데 ' + n2.format(r.phi) + '%는 「' + b.n + '」 서비스 구입에 쓰이고' + (r.imp > 0 ? '(그중 ' + n2.format(r.imp) + '%는 수입)' : '') + ', 나머지는 영업잉여가 됩니다.');
  const ls0 = laborShare(r.base), ls1 = laborShare(r.scn);
  out.push('최종수요가 그대로일 때 피용자보수는 ' + joS(d.wage) + ', 영업잉여는 ' + joS(d.op) + ' 바뀝니다. 부가가치에서 피용자보수가 차지하는 비중은 ' + fmtP(ls0) + '%에서 ' + fmtP(ls1) + '%로 ' +
    signed(ls1 - ls0, x => n2.format(x)) + '%p 움직입니다.');
  out.push('피용자보수 변화의 구성: 대상 산업의 직접 절감 ' + joS(dc.direct) + ', 구입처 생산 확대 등 산출 변화를 거친 효과 ' + joS(dc.viaOutput) + '(합 ' + joS(dc.net) + ').' +
    ' 구입처 「' + b.n + '」의 생산은 ' + joS(b.delta) + (b.pct != null ? '(' + signed(b.pct, x => n1.format(x)) + '%)' : '') + ' 바뀝니다.');
  out.push('수입은 ' + joS(d.imports) + ' 바뀌고 부가가치는 ' + joS(d.va) + ' 바뀝니다. 최종수요가 고정이므로 부가가치 변화와 수입 변화는 크기가 같고 부호가 반대입니다(소비 환류를 켜지 않았을 때).');
  if (r.typeII) {
    out.push('소비 환류(κ = ' + n2.format(r.kappa) + ')까지 넣으면 피용자보수 변화는 ' + joS(r.typeII.delta.wage) + '로, 환류 몫은 ' + joS(dc.feedback) + '입니다. 가계 소비는 ' + joS(r.typeII.induced) + ' 바뀝니다.');
  }
  const p0 = r.sensPhi.find(x => x.phi === 0), p1 = r.sensPhi.find(x => x.phi === 100);
  if (p0 && p1) out.push('사용처 가정에 따른 차이: 절감분을 전부 영업잉여로 두면(φ=0%) 피용자보수는 ' + joS(p0.wage) + ', 전부 IT 구입에 쓰면(φ=100%) ' + joS(p1.wage) + ' 바뀝니다. 같은 기술 변화라도 사용처 가정에 따라 임금 손실이 ' + jo(p1.wage - p0.wage) + '조원만큼 달라집니다.');
  const i0 = r.sensImp.find(x => x.imp === 0), i1 = r.sensImp.find(x => x.imp === 100);
  if (i0 && i1 && r.phi > 0) out.push('IT 구입이 전부 국내에서 이뤄지면(수입 0%) 구입처 생산은 ' + joS(i0.buyer) + ', 전부 수입이면(100%) ' + joS(i1.buyer) + ' 바뀌고 수입은 ' + joS(i0.imports) + '에서 ' + joS(i1.imports) + '로 달라집니다.');
  return out;
}

function renderTech(r) {
  $('t-results').hidden = false;
  const b = r.buyer, d = r.delta, hasK = !!r.typeII;
  const ls0 = laborShare(r.base), ls1 = laborShare(r.scn);
  $('t-cards').replaceChildren(
    moneyCard('피용자보수 변화', d.wage),
    moneyCard('영업잉여 변화', d.op),
    moneyCard('구입처 「' + b.n + '」 생산 변화', b.delta),
    moneyCard('수입 변화', d.imports),
    moneyCard('총산출 변화', d.output),
    card('피용자보수 ÷ 부가가치', fmtP(ls1) + '%', '', '기준 ' + fmtP(ls0) + '% → ' + signed(ls1 - ls0, x => n2.format(x)) + '%p'));
  if (hasK) {
    $('t-cards').append(moneyCard('피용자보수 변화 (소비 환류 포함, κ = ' + n2.format(r.kappa) + ')', r.typeII.delta.wage));
  }
  renderWarnings($('t-warn'), r.warnings);
  $('t-narr').replaceChildren(...techNarrative(r).map(t => el('li', t)));

  // 9-2 분해 막대
  const comps = [['대상 산업의 직접 절감', r.decomp.direct, false], ['산출 변화를 거친 효과 (구입처 생산 확대 등)', r.decomp.viaOutput, false], ['피용자보수 순변화 (환류 없음)', r.decomp.net, true]];
  if (hasK) { comps.push(['소비 환류', r.decomp.feedback, false], ['피용자보수 순변화 (소비 환류 포함)', r.decomp.net2, true]); }
  const max = Math.max(...comps.map(c => Math.abs(c[1])), 1);
  $('t-decomp').replaceChildren(...comps.map(([label, v, tot]) => {
    const row = el('div', null, 'bar' + (tot ? ' total' : '')), top = el('div', null, 'bar-top');
    top.append(el('span', (tot ? '= ' : '') + label), el('b', signed(v, fmtM) + ' 백만원 (' + joS(v) + ')', v < 0 ? 'neg' : ''));
    const t = el('div', null, 'track'), f = el('div', null, 'fill' + (v < 0 ? ' neg' : ''));
    f.style.width = Math.abs(v) / max * 100 + '%'; t.append(f); row.append(top, t); return row;
  }));

  // 9-3 항목별
  document.querySelectorAll('.t-k2, #t-parts-h2').forEach(x => { x.hidden = !hasK; });
  $('t-parts').replaceChildren(...r.vaNames.map((nm, i) => {
    const tr = el('tr');
    tr.append(el('td', nm), el('td', fmtM(r.base.parts[i]), 'num'), el('td', signed(d.parts[i], fmtM), 'num'));
    if (hasK) tr.append(el('td', signed(r.typeII.delta.parts[i], fmtM), 'num'));
    return tr;
  }));
  const tot = el('tr', null, 'goal-row');
  tot.append(el('td', '부가가치 합계'), el('td', fmtM(r.base.va), 'num'), el('td', signed(d.va, fmtM), 'num'));
  if (hasK) tot.append(el('td', signed(r.typeII.delta.va, fmtM), 'num'));
  const imp = el('tr');
  imp.append(el('td', '수입 (참고)'), el('td', fmtM(r.base.imports), 'num'), el('td', signed(d.imports, fmtM), 'num'));
  if (hasK) imp.append(el('td', signed(r.typeII.delta.imports, fmtM), 'num'));
  $('t-parts').append(tot, imp);

  // 9-4 누가 잃고 얻는가
  const rowOf = x => {
    const tr = el('tr');
    tr.append(el('td', x.c), el('td', (x.target ? '◆ ' : '') + x.n), el('td', signed(x.dwage, fmtM), 'num'),
      el('td', x.wage0 ? signed(x.dwage / x.wage0 * 100, n2.format.bind(n2)) : '–', 'num'), el('td', signed(x.dop, fmtM), 'num'), el('td', signed(x.dx, fmtM), 'num'));
    return tr;
  };
  const emptyRow = msg => { const tr = el('tr'), td = el('td', msg); td.colSpan = 6; tr.append(td); return tr; };
  $('t-losers').replaceChildren(...(r.losers.length ? r.losers.map(rowOf) : [emptyRow('줄어드는 산업이 없습니다.')]));
  $('t-gainers').replaceChildren(...(r.gainers.length ? r.gainers.map(rowOf) : [emptyRow('느는 산업이 없습니다.')]));

  // 9-5 민감도
  const sensRow = (key, x) => {
    const tr = el('tr', null, x.cur ? 'cur' : '');
    tr.append(el('td', n2.format(x[key]) + (x.cur ? ' ◀ 현재' : ''), 'num'), el('td', signed(x.wage, fmtM), 'num'));
    const k2 = el('td', hasK && x.wage2 != null ? signed(x.wage2, fmtM) : '–', 'num t-k2'); k2.hidden = !hasK;
    tr.append(k2, el('td', signed(x.op, fmtM), 'num'), el('td', signed(x.buyer, fmtM), 'num'), el('td', signed(x.imports, fmtM), 'num'));
    return tr;
  };
  $('t-sphi').replaceChildren(...r.sensPhi.map(x => sensRow('phi', x)));
  $('t-simp').replaceChildren(...r.sensImp.map(x => sensRow('imp', x)));
  $('t-sphi-cap').textContent = 'IT 구입 비율 φ를 바꿀 때(수입 비중은 ' + n2.format(r.imp) + '%로 유지) — 백만원';
  $('t-simp-cap').textContent = 'IT 구입 중 수입 비중을 바꿀 때(φ는 ' + n2.format(r.phi) + '%로 유지) — 백만원';

  $('t-check').textContent = '검산: 열 합(투입계수 + 수입계수 + 부가가치율)의 변화 최대 ' + r.check.balance.toExponential(2) + ' (0이면 비용 중립) · 새 계수에서 연립방정식 (I − Ad′)x′ = f의 잔차 최대 ' +
    r.check.resid.toExponential(2) + ' 백만원. 환류를 켠 결과의 소비는 환류 계산이 끝난 뒤의 값이며, 부가가치 변화 + 수입 변화 = 환류 소비(최종수요가 고정이므로)를 만족합니다.';
}

/* ---------------------------------------------------------------- CSV */
$('t-download').onclick = () => {
  if (!techResult) return;
  const r = techResult, hasK = !!r.typeII;
  const head = ['항목', '기준_백만원', '변화(환류없음)_백만원'].concat(hasK ? ['변화(소비환류포함)_백만원'] : []);
  const rows = r.vaNames.map((nm, i) => [nm, r.base.parts[i], r.delta.parts[i]].concat(hasK ? [r.typeII.delta.parts[i]] : []));
  rows.push(['부가가치 합계', r.base.va, r.delta.va].concat(hasK ? [r.typeII.delta.va] : []));
  rows.push(['수입', r.base.imports, r.delta.imports].concat(hasK ? [r.typeII.delta.imports] : []));
  rows.push(['총산출', r.base.output, r.delta.output].concat(hasK ? [r.typeII.delta.output] : []));
  rows.push([]);
  rows.push(['[입력]', 'τ_%=' + r.tau, 'φ_%=' + r.phi, 'IT구입처=' + r.buyer.n + ' · 수입비중_%=' + r.imp + (hasK ? ' · κ=' + r.kappa : '')]);
  rows.push([]);
  rows.push(['[φ 민감도] φ_%', '피용자보수변화', '영업잉여변화', '구입처생산변화', '수입변화'].concat(hasK ? ['피용자보수변화(환류포함)'] : []));
  for (const x of r.sensPhi) rows.push([x.phi, x.wage, x.op, x.buyer, x.imports].concat(hasK ? [x.wage2] : []));
  rows.push([]);
  rows.push(['[수입비중 민감도] %', '피용자보수변화', '영업잉여변화', '구입처생산변화', '수입변화'].concat(hasK ? ['피용자보수변화(환류포함)'] : []));
  for (const x of r.sensImp) rows.push([x.imp, x.wage, x.op, x.buyer, x.imports].concat(hasK ? [x.wage2] : []));
  rows.push([]);
  rows.push(['[대상 산업]', '코드', '기준총산출_백만원', '임금비중_%', '임금비중(변경후)_%', '절감액_백만원']);
  for (const t of r.targets) rows.push([t.n, t.c, t.x, t.wageShare, t.wageShare2, t.saving]);
  const width = Math.max(...rows.map(x => x.length));
  downloadCsv('io-2023-' + active + '-structure-change.csv', Array.from({ length: width }, (_, i) => (i === 0 ? '9절 구조 변화 실험' : '')), rows.map(x => x.concat(Array(width - x.length).fill(''))));
};
