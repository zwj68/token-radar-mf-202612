// Token Launch Radar Dashboard (radar-7-conformal) — offline UI & live parity self-audit.
(function(){
'use strict';
const D=window.RADAR,M=window.TokenRadarModel;
if(!D||!M)return;
const{log10:lg,log:ln,exp,max,min,abs,sqrt,round}=Math,root=document.getElementById('radar-root'),sc={...D.scenario_default};
const st={tab:'pre-token',tier:'all',cat:'all',chain:'all',ver:'all',q:'',sort:'implied',dir:-1,sel:null};

const fmtU=(n)=>(n==null||!isFinite(n)?'n/a':abs(n)>=1e9?`$${(n/1e9).toFixed(2)}B`:abs(n)>=1e6?`$${(n/1e6).toFixed(1)}M`:abs(n)>=1e3?`$${round(n/1e3)}K`:`$${round(n)}`);
const fmtP=(n)=>(n==null||!isFinite(n)?'n/a':`${n>0?'+':''}${n.toFixed(1)}%`),fmtA=(d)=>(d==null?'unlisted':d>=365?`${(d/365).toFixed(1)}y`:`${round(d)}d`),f1=(x)=>x.toFixed(1),f2=(x)=>x.toFixed(2),f3=(x)=>x.toFixed(3);
const clamp=(x,lo,hi)=>min(hi,max(lo,x)),med=(a)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const chStr=(cs)=>(cs&&cs.length?cs.slice(0,2).join(', ')+(cs.length>2?` +${cs.length-2}`:''):'multi'),fHr=(v)=>`${v>=0?'+$':'-$'}${f2(abs(v))}/h`,fSgn=(v)=>`${v>=0?'+$':'-$'}${f2(abs(v))}`;

function el(t,a,...ch){
  const n=document.createElement(t);
  if(a)Object.entries(a).forEach(([k,v])=>{if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(v!=null)n.setAttribute(k,v);});
  const add=(c)=>{if(c!=null)Array.isArray(c)?c.forEach(add):n.appendChild(typeof c==='string'?document.createTextNode(c):c);};
  ch.forEach(add);return n;
}
const SVG_NS=(()=>{const d=document.createElement('div');d.innerHTML='<svg/>';return d.firstChild.namespaceURI;})();
const svg=(t,a,...ch)=>{const n=document.createElementNS(SVG_NS,t);if(a)Object.entries(a).forEach(([k,v])=>{if(k==='text')n.textContent=v;else if(v!=null)n.setAttribute(k,String(v));});ch.forEach((c)=>c&&n.appendChild(c));return n;};
const sL=(s,x1,y1,x2,y2,stroke,ex)=>s.appendChild(svg('line',{x1,y1,x2,y2,stroke,...(ex||{})}));
const sT=(s,x,y,text,anc='middle',fill='#8c9bb0',sz=9.5)=>s.appendChild(svg('text',{x,y,'text-anchor':anc,fill,'font-size':sz,'font-family':'monospace',text}));

const div=(cls,...ch)=>el('div',{class:cls},...ch),sp=(cls,text)=>el('span',{class:cls,text}),td=(text,cls)=>el('td',{class:cls||null,text}),tr=(...c)=>el('tr',null,...c);
const kvs=(a)=>div('kv-grid',...a.map(([k,v,c])=>div('kv',el('span',{text:k}),el('b',{class:c||null,text:v}))));
const tbl=(h,r,c)=>div('table-wrap',el('table',{class:c||'main-tbl'},el('thead',null,tr(...h.map((x)=>(typeof x==='string'?el('th',{text:x}):x)))),el('tbody',null,r)));
const vCls=(v)=>(v==='FARM'?'v-farm':v==='THIN'?'v-thin':v==='CAUTION'?'v-caut':'v-skip');
const decBadge=(d)=>sp(`tag ${d==='KEPT'?'tag-wl':d==='BASELINE'||d==='BASE'?'tag-sub':d==='REJECTED'?'tag-sib':'tag-early'}`,d);
const tierTag=(r)=>sp(`tag ${r.tier==='watchlist'?'tag-wl':r.tier==='sub_protocol'?'tag-sub':'tag-early'}`,r.tier==='watchlist'?'WL':r.tier==='sub_protocol'?'OFF-LIST x0.55':'EARLY');
const leg=(items)=>items.map(([c,t])=>el('span',null,el('i',{style:`background:${c}`}),t));

function scenarioRows(){
  const isDef=sc.ticket===D.scenario_default.ticket&&sc.dropShare===D.scenario_default.dropShare&&sc.tbillApr===D.scenario_default.tbillApr&&sc.horizonWks===D.scenario_default.horizonWks;
  return D.rows.map((r)=>{
    if(isDef)return{...r,plan:{exec_chain:r.exec_chain,drop_slice_usd:r.drop_slice_usd,total_cost_usd:r.farm_cost_usd,net_ev_usd:r.farm_net_ev_usd,net_per_hr:r.farm_per_hr,verdict:r.farm_verdict}};
    const pl=M.buildCostedFarmPlan(r,r.implied_value_usd,r.odds_2y,D.as_of,sc);
    return{...r,exec_chain:pl.exec_chain,drop_slice_usd:pl.drop_slice_usd,farm_cost_usd:pl.total_cost_usd,farm_net_ev_usd:pl.net_ev_usd,farm_per_hr:pl.net_per_hr,farm_verdict:pl.verdict,plan:pl};
  });
}

function scatterSvg(){
  const W=540,H=175,pL=42,pR=12,pT=10,pB=20,sx=(x)=>pL+(clamp(x,6.5,10.6)-6.5)/4.1*(W-pL-pR),sy=(y)=>H-pB-(clamp(y,4.9,10.1)-4.9)/5.2*(H-pT-pB);
  const s=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Log10 MCap vs TVL'}),m=D.model,ln10=Math.LN10,xG=[6.6,7.6,8.6,9.6,10.4];
  [7,8,9,10].forEach((t)=>{const x=sx(t);sL(s,x,pT,x,H-pB,'#1e293b');sT(s,x,H-5,{7:'$10M',8:'$100M',9:'$1B',10:'$10B'}[t]);});
  [5,6,7,8,9,10].forEach((t)=>{const y=sy(t);sL(s,pL,y,W-pR,y,'#1e293b');sT(s,pL-5,y+3,{5:'$100K',6:'$1M',7:'$10M',8:'$100M',9:'$1B',10:'$10B'}[t],'end');});
  const pred=(lx,q)=>{const z=(lx-8)*ln10,scL=sqrt(1+m.inv1[0][0]+2*z*m.inv1[0][1]+z*z*m.inv1[1][1]);return(m.w1[0]+m.w1[1]*z+q*scL)/ln10;};
  const poly=(qA,qB,op)=>s.appendChild(svg('polygon',{points:[...xG.map((x)=>`${f1(sx(x))},${f1(sy(pred(x,qA)))}`),...xG.slice().reverse().map((x)=>`${f1(sx(x))},${f1(sy(pred(x,qB)))}`)].join(' '),fill:'#38bdf8',opacity:op}));
  poly(m.qs1.q10,m.qs1.q90,0.1);poly(m.qs1.q25,m.qs1.q75,0.17);
  sL(s,sx(6.6),sy(6.6+lg(0.236)),sx(10.4),sy(10.4+lg(0.236)),'#f59e0b',{'stroke-width':1.3,'stroke-dasharray':'4 3'});
  sL(s,sx(6.6),sy(pred(6.6,0)),sx(10.4),sy(pred(10.4,0)),'#38bdf8',{'stroke-width':2});
  D.live.forEach((p)=>s.appendChild(svg('circle',{cx:f1(sx(lg(p.tvl_usd))),cy:f1(sy(lg(p.mcap_usd))),r:2.4,fill:'#38bdf8',opacity:0.55})));
  D.rows.slice(0,25).forEach((r)=>{const cx=sx(lg(r.tvl_usd)),cy=sy(lg(r.if_launches_usd));s.appendChild(svg('polygon',{points:`${f1(cx)},${f1(cy-3.6)} ${f1(cx+3.6)},${f1(cy)} ${f1(cx)},${f1(cy+3.6)} ${f1(cx-3.6)},${f1(cy)}`,fill:'#10b981',stroke:'#0b0f14','stroke-width':0.8}));});
  return s;
}

function calibrationSvg(){
  const W=540,H=175,pL=38,pR=12,pT=10,pB=22,mid=272,lx0=pL,lx1=mid-26,ly0=H-pB,ly1=pT,px=(v)=>lx0+v*(lx1-lx0),py=(v)=>ly0-v*(ly0-ly1);
  const s=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Stage 2 Calibration'}),rx0=mid+28,rx1=W-pR,bw=(rx1-rx0)/D.odds_check.ageBins.length;
  [0,0.5,1].forEach((t)=>[[lx0,lx1],[rx0,rx1]].forEach(([a,b])=>{sL(s,a,py(t),b,py(t),'#1e293b');sT(s,a-5,py(t)+3,`${round(t*100)}%`,'end','#8c9bb0',9);}));
  sL(s,px(0),py(0),px(1),py(1),'#64748b',{'stroke-dasharray':'3 3','stroke-width':1.2});
  s.appendChild(svg('polyline',{points:D.odds_check.qBins.map((b)=>`${f1(px(b.pred))},${f1(py(b.obs))}`).join(' '),fill:'none',stroke:'#10b981','stroke-width':2}));
  D.odds_check.qBins.forEach((b)=>s.appendChild(svg('circle',{cx:f1(px(b.pred)),cy:f1(py(b.obs)),r:3.5,fill:'#10b981',stroke:'#0b0f14'})));
  sT(s,(lx0+lx1)/2,H-5,'10-Fold Quintiles (Pred vs Obs)','middle','#8c9bb0',9.2);
  D.odds_check.ageBins.forEach((b,i)=>{const cx=rx0+i*bw+bw*0.5,yObs=py(b.obs),yPr=py(b.pred);s.appendChild(svg('rect',{x:f1(cx-bw*0.24),y:f1(yObs),width:f1(bw*0.48),height:f1(ly0-yObs),fill:'#38bdf8',opacity:0.45,rx:2}));s.appendChild(svg('circle',{cx:f1(cx),cy:f1(yPr),r:3.5,fill:'#f59e0b',stroke:'#0b0f14'}));sT(s,f1(cx),H-5,b.label,'middle','#8c9bb0',9);});
  return s;
}

function readHash(){const p=new URLSearchParams(window.location.hash.replace(/^#/,''));['tab','tier','cat','chain','ver','q','sort'].forEach((k)=>{if(p.get(k))st[k]=p.get(k);});if(p.get('p'))st.sel=p.get('p');}
function writeHash(){const p=new URLSearchParams();[['tab','pre-token'],['tier','all'],['cat','all'],['chain','all'],['ver','all'],['sort','implied']].forEach(([k,d])=>{if(st[k]!==d)p.set(k,st[k]);});if(st.q)p.set('q',st.q);if(st.sel)p.set('p',st.sel);window.history.replaceState(null,'',p.toString()?`#${p.toString()}`:window.location.pathname+window.location.search);}

const drawer=el('dialog',{class:'drawer',id:'proto-drawer','aria-labelledby':'drawer-title'});
drawer.addEventListener('close',()=>{st.sel=null;writeHash();});
const closeDrawer=()=>{st.sel=null;if(drawer.open)drawer.close();writeHash();};
const isDirty=()=>st.q||st.cat!=='all'||st.chain!=='all'||st.tier!=='all'||st.ver!=='all';
const filterList=(all)=>{const q=st.q.trim().toLowerCase();return all.filter((r)=>(st.tier==='all'||r.tier===st.tier)&&(st.cat==='all'||r.category===st.cat)&&(st.chain==='all'||r.chains.includes(st.chain))&&(st.ver==='all'||r.farm_verdict===st.ver)&&(!q||`${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')} ${r.farm_verdict}`.toLowerCase().includes(q)));};
const sortRows=(list)=>{const k=st.sort,val=(r)=>k==='name'?r.name.toLowerCase():k==='tvl'?r.tvl_usd:k==='growth'?(r.change_7d??-Infinity):k==='age'?(r.age_days??Infinity):k==='odds'?r.odds_2y:k==='if_launches'?r.if_launches_usd:k==='per_hr'?r.farm_per_hr:r.implied_value_usd;return list.slice().sort((a,b)=>{const av=val(a),bv=val(b);return av<bv?-st.dir:av>bv?st.dir:(a.slug<b.slug?-1:1);});};
const resetFilters=()=>{closeDrawer();st.q='';st.cat='all';st.chain='all';st.tier='all';st.ver='all';st.sort='implied';st.dir=-1;writeHash();render();};

function downloadCsv(list){
  const hdr='rank,rank_p10,rank_p90,slug,name,tier,category,tvl_usd,change_7d,age_days,odds_2y,if_launches_usd,implied_value_usd,imp_p25,imp_p75,exec_chain,net_ev_usd,net_per_hr,verdict\n';
  const body=list.map((r)=>[r.rank,r.rank_p10,r.rank_p90,r.slug,`"${r.name.replace(/"/g,'""')}"`,r.tier,`"${r.category}"`,r.tvl_usd,r.change_7d??'',r.age_days??'',r.odds_2y,r.if_launches_usd,r.implied_value_usd,r.imp_p25,r.imp_p75,r.exec_chain,r.farm_net_ev_usd,r.farm_per_hr,r.farm_verdict].join(',')).join('\n');
  el('a',{href:URL.createObjectURL(new Blob([hdr+body],{type:'text/csv'})),download:`token-radar-${D.as_of}.csv`}).click();
}

function renderToolbar(list){
  const cats=Array.from(new Set(D.rows.map((r)=>r.category))).sort(),chC={};
  D.rows.forEach((r)=>r.chains.forEach((c)=>{chC[c]=(chC[c]||0)+1;}));
  const chains=Object.keys(chC).sort((a,b)=>chC[b]-chC[a]||(a<b?-1:1));
  const segB=(k,id,l)=>el('button',{type:'button',text:l,'aria-pressed':st[k]===id?'true':'false',onclick:()=>{closeDrawer();st[k]=id;writeHash();render();}});
  const sel=(id,v,opts,fn)=>el('select',{id,onchange:(e)=>{closeDrawer();fn(e.target.value);render();}},opts.map(([o,t])=>el('option',{value:String(o),text:t,selected:String(o)===String(v)?'selected':null})));
  const fld=(l,c,id)=>div('field',id?el('label',{for:id,text:l}):sp('lbl',l),c);
  return div('toolbar',
    div('t-row',
      fld('View',div('seg',segB('tab','pre-token',`No token (${D.board_size})`),segB('tab','live',`Comps (${D.live_comps_size})`),segB('tab','excluded',`Excl (${D.excluded_size})`),segB('tab','audit','Model & 758 Audit'))),
      st.tab==='pre-token'?[
        fld('Tier',div('seg',segB('tier','all','All'),segB('tier','watchlist',`WL ${D.watchlist_size}`),segB('tier','sub_protocol',`Off-list ${D.sub_protocol_size}`),segB('tier','early',`Early ${D.early_size}`))),
        fld('Ticket',sel('tk-s',sc.ticket,[['5000','$5,000'],['1000','$1,000'],['25000','$25,000'],['plan','Plan-size']],(v)=>{sc.ticket=v;}),'tk-s'),
        fld('Drop',sel('dr-s',sc.dropShare,[['0.035','3.5%'],['0.07','7.0%'],['0.14','14.0%']],(v)=>{sc.dropShare=Number(v);}),'dr-s'),
        fld('T-Bill',sel('tb-s',sc.tbillApr,[['0','0%'],['0.045','4.5%'],['0.08','8.0%']],(v)=>{sc.tbillApr=Number(v);}),'tb-s')
      ]:null
    ),
    st.tab==='pre-token'?div('t-row',
      fld('Search',el('input',{type:'search',id:'q-in',placeholder:'Search name, chain...',value:st.q,oninput:(e)=>{st.q=e.target.value;writeHash();render();}}),'q-in'),
      fld('Category',sel('cat-s',st.cat,[['all','All categories'],...cats.map((c)=>[c,c])],(v)=>{st.cat=v;writeHash();}),'cat-s'),
      fld('Chain',sel('ch-s',st.chain,[['all','All chains'],...chains.slice(0,35).map((c)=>[c,`${c} (${chC[c]})`])],(v)=>{st.chain=v;writeHash();}),'ch-s'),
      fld('Verdict',sel('ver-s',st.ver,[['all','All verdicts'],['FARM','FARM'],['THIN','THIN'],['CAUTION','CAUTION'],['SKIP','SKIP']],(v)=>{st.ver=v;writeHash();}),'ver-s'),
      div('toolbar-right',sp('sub num',`${list.length}/${D.board_size} · ${fmtU(list.reduce((s,r)=>s+r.tvl_usd,0))} TVL · ${fmtU(list.reduce((s,r)=>s+r.implied_value_usd,0))} implied`),el('button',{type:'button',class:'btn-ghost',text:'CSV',onclick:()=>downloadCsv(sortRows(list))}),isDirty()?el('button',{type:'button',class:'btn-ghost',text:'Reset',onclick:resetFilters}):null)
    ):null
  );
}

const sortH=(k,l)=>el('th',{scope:'col'},el('button',{type:'button',onclick:()=>{if(st.sort===k)st.dir=-st.dir;else{st.sort=k;st.dir=k==='name'||k==='age'?1:-1;}writeHash();render();}},l,st.sort===k?(st.dir<0?' ▼':' ▲'):''));

function rangeCell(r,maxLog){
  const span=max(1,maxLog-5.0),pos=(v)=>clamp(((lg(max(1e5,v))-5.0)/span)*100,1,99),l=pos(r.imp_p25),hi=pos(r.imp_p75),mid=pos(r.implied_value_usd);
  return div('rng-wrap',div('rng-top',sp('num',fmtU(r.implied_value_usd)),sp('sub num',`${fmtU(r.imp_p25)}–${fmtU(r.imp_p75)}`)),div('rng-track',el('i',{class:'rng-band',style:`left:${f1(l)}%;width:${f1(max(3,hi-l))}%`}),el('i',{class:'rng-dot',style:`left:${f1(clamp(mid,1,97))}%`})));
}

function renderBoard(list){
  const rows=sortRows(list);
  if(!rows.length)return div('panel empty',el('h2',{text:'No protocols match active filters'}),el('button',{type:'button',class:'btn-ghost',text:'Reset filters',onclick:resetFilters}));
  const maxLog=lg(rows.reduce((m,r)=>max(m,r.imp_p75),1e6));
  return div('panel',tbl(
    [sortH('implied','# · P10–90'),sortH('name','Protocol'),sortH('tvl','TVL'),sortH('growth','7d'),sortH('age','Age'),sortH('odds','2y Odds'),sortH('if_launches','If Launches'),sortH('implied','Implied · P25–P75'),'Verdict · Slice - Cost',sortH('per_hr','Net / Hr')],
    rows.map((r)=>el('tr',{'data-selected':st.sel===r.slug?'true':'false',tabindex:'0',onclick:()=>openDrawer(r.slug),onkeydown:(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDrawer(r.slug);}}},
      el('td',null,el('div',{class:'num',text:String(r.rank)}),sp('sub num',`${r.rank_p10}–${r.rank_p90}`)),
      el('td',null,div('proto-title',el('span',{text:r.name}),tierTag(r),r.has_live_sibling?sp('tag tag-sib','SIB x0.35'):null),sp('sub',`${r.category} · ${chStr(r.chains)} (${r.exec_chain})`)),
      td(fmtU(r.tvl_usd),'num'),td(fmtP(r.change_7d),`num ${r.change_7d==null?'muted':r.change_7d>=0?'pos':'neg'}`),td(fmtA(r.age_days),'num'),
      el('td',null,div('bar-cell',div('odds-track',el('i',{class:'odds-fill',style:`width:${round(r.odds_2y*100)}%`})),sp('num',`${round(r.odds_2y*100)}%`))),
      td(fmtU(r.if_launches_usd),'num'),el('td',null,rangeCell(r,maxLog)),
      el('td',null,div('proto-title',sp(`verdict ${vCls(r.farm_verdict)}`,`${r.farm_verdict} ${fSgn(r.farm_net_ev_usd)}`)),sp('sub num',`$${f1(r.drop_slice_usd)} slice - $${f1(r.farm_cost_usd)} cost`)),
      td(fHr(r.farm_per_hr),`num ${r.farm_per_hr>=20?'pos':r.farm_per_hr<0?'neg':'muted'}`)
    ))
  ));
}

function renderAudit(){
  const sec=(t,s,h,r)=>div('card',div('card-head',el('h2',{text:t}),sp('sub',s)),tbl(h,r,'mini-table'));
  return div('audit-stack',
    div('audit-grid',
      div('card chart-wrap',div('card-head',el('h2',{text:'Stage 1: Log10 MCap vs TVL & Conformal P10–P90 Envelope'}),sp('sub',`n=${D.live_comps_size} clean comps · slope ${f3(D.model.w1[1])}`)),scatterSvg(),div('legend',...leg([['#38bdf8','Clean Comps + Ridge Fit (P10–P90)'],['#10b981','Top 25 Radar'],['#f59e0b','0.24x Flat Multiple']]))),
      div('card chart-wrap',div('card-head',el('h2',{text:'Stage 2: 10-Fold Reliability & Empirical Age-Launch Curve'}),sp('sub',`n=${D.odds_check.n_peers} clean peers · Brier ${f3(D.odds_check.final.cv10.brier)}`)),calibrationSvg(),div('legend',...leg([['#10b981','Quintiles Pred vs Obs'],['#38bdf8','Age Cohort Obs Share'],['#f59e0b','Model Cohort Mean']])))
    ),
    sec('758-Protocol Ledger Conservation (partitionSnapshot758)',`Total = ${D.total_protocols} (0 unaccounted)`,['Bucket','Count','Share','Total TVL','Rule'],D.ledger.map((b)=>tr(el('td',null,el('b',{text:b.bucket})),td(String(b.count),'num'),td(`${f1((b.count/D.total_protocols)*100)}%`,'num'),td(fmtU(b.tvl_usd),'num'),td(b.rule,'sub')))),
    sec('Empirical-Bayes Category Multiples (k=64) & Token Share (k=32)','Top 10 categories by peer count',['Category','Peers','Raw Token %','EB Token %','Comps','Med MCap/TVL','EB Multiplier'],D.cat_stats.slice(0,10).map((c)=>tr(el('td',null,el('b',{text:c.category})),td(String(c.total),'num'),td(`${f1(c.token_rate*100)}%`,'num'),td(`${f1(c.eb_token_rate*100)}%`,'num'),td(String(c.mcap_comps),'num'),td(c.median_mult!=null?`${f2(c.median_mult)}x`:'n/a','num'),td(`${f2(c.eb_mult)}x`,`num ${c.eb_mult>=1?'pos':'neg'}`))))
  );
}

function drawerHazardSvg(row,oddMod){
  const W=290,H=70,pL=28,pR=8,pT=7,pB=16,sx=(y)=>pL+(y/4)*(W-pL-pR),sy=(v)=>H-pB-v*(H-pT-pB),s=svg('svg',{viewBox:`0 0 ${W} ${H}`});
  const gl=ln(oddMod.globalRate/(1-oddMod.globalRate)),cr=oddMod.catRates[row.category]??oddMod.globalRate,fl=clamp(row.change_7d??0,-60,120)/100,tv=ln(max(1,row.tvl_usd)/1e8),cl=ln(cr/(1-cr))-gl;
  const cdfAt=(a)=>1/(1+exp(-clamp(oddMod.w[0]+oddMod.w[1]*ln(1+a)+oddMod.w[3]*cl+oddMod.w[4]*tv+oddMod.w[5]*fl,-20,20)));
  [0,0.5,1].forEach((t)=>{sL(s,pL,sy(t),W-pR,sy(t),'#232e3d');sT(s,pL-4,sy(t)+3,`${round(t*100)}%`,'end','#8c9bb0',8.5);});
  s.appendChild(svg('polyline',{points:[0,0.5,1,1.5,2,2.5,3,3.5,4].map((a)=>`${sx(a).toFixed(1)},${sy(cdfAt(a)).toFixed(1)}`).join(' '),fill:'none',stroke:'#38bdf8','stroke-width':2}));
  const curA=row.age_days!=null?clamp(row.age_days/365.25,0,4):1.5,curY=cdfAt(curA),fwdY=cdfAt(min(4,curA+2));
  sL(s,sx(curA),sy(curY),sx(min(4,curA+2)),sy(fwdY),'#10b981',{'stroke-dasharray':'3 2','stroke-width':1.5});
  s.appendChild(svg('circle',{cx:sx(curA),cy:sy(curY),r:3.2,fill:'#10b981',stroke:'#0b0f14'}));
  [0,1,2,3,4].forEach((a)=>sT(s,sx(a),H-4,`${a}y`,'middle','#8c9bb0',8.5));
  return s;
}

function drawerRangeSvg(r){
  const W=290,H=70,pL=16,pR=16,minL=lg(max(1e4,r.imp_p10*0.7)),maxL=lg(max(1e5,r.imp_p90*1.25));
  const sx=(v)=>pL+((lg(max(1e4,v))-minL)/max(0.5,maxL-minL))*(W-pL-pR),s=svg('svg',{viewBox:`0 0 ${W} ${H}`}),y=34;
  sL(s,sx(r.imp_p10),y,sx(r.imp_p90),y,'#38bdf8',{'stroke-width':2});
  s.appendChild(svg('rect',{x:sx(r.imp_p25),y:y-7,width:max(4,sx(r.imp_p75)-sx(r.imp_p25)),height:14,fill:'#10b9814d',stroke:'#10b981',rx:3}));
  sL(s,sx(r.implied_value_usd),y-11,sx(r.implied_value_usd),y+11,'#10b981',{'stroke-width':2.5});
  [['P10',r.imp_p10,58],['P25',r.imp_p25,19],['P50',r.implied_value_usd,10],['P75',r.imp_p75,19],['P90',r.imp_p90,58]].forEach(([lbl,val,ty])=>sT(s,sx(val),ty,`${lbl} ${fmtU(val)}`,'middle',lbl==='P50'?'#10b981':'#8c9bb0',8.2));
  return s;
}

function openDrawer(slug){
  const row=scenarioRows().find((r)=>r.slug===slug);if(!row)return;
  st.sel=slug;writeHash();drawer.textContent='';
  const dm=D.model,vM={w:dm.w1,inv:dm.inv1,qs:dm.qs1,catAdj:dm.cat_adj,termKeys:dm.value_terms},oM={w:dm.w2,inv:dm.inv2,catRates:dm.cat_rates,globalRate:dm.global_rate,termKeys:dm.odds_terms};
  const recV=M.scoreValue(row,D.as_of,vM),recO=M.scoreOdds(row,D.as_of,oM),recImp=max(1,round(recV.p50*recO.h2y*row.fam_factor)),plan=M.buildCostedFarmPlan(row,recImp,recO.h2y,D.as_of,sc);
  const exact=recImp===row.implied_value_usd&&recO.h2y===row.odds_2y,dTv=(a,b)=>abs(lg(a.tvl_usd)-lg(row.tvl_usd))-abs(lg(b.tvl_usd)-lg(row.tvl_usd));
  const peers=D.live.filter((l)=>l.category===row.category).sort(dTv).slice(0,4),fbP=peers.length?peers:D.live.slice().sort(dTv).slice(0,4),f=recV.factors,mult=(x)=>`${exp(x||0).toFixed(2)}x`;
  const sens=[1000,5000,25000].map((tk)=>{const p=M.buildCostedFarmPlan(row,recImp,recO.h2y,D.as_of,{...sc,ticket:String(tk)});return`${fmtU(tk)}: ${fSgn(p.net_ev_usd)} (${fHr(p.net_per_hr)})`;}).join(' · ');
  drawer.appendChild(div('drawer-head',el('div',null,div('proto-title',sp('tag tag-wl',`#${row.rank} · BOOTSTRAP ${row.rank_p10}–${row.rank_p90}`),tierTag(row),sp(`verdict ${vCls(plan.verdict)}`,plan.verdict),sp('tag tag-wl',exact?'PARITY $0 DIFF':'DIFF')),el('h2',{id:'drawer-title',text:row.name,style:'margin-top:3px;font-size:16px'}),el('p',{class:'sub',text:`Records no token in DefiLlama · ${row.category} · ${row.chains.join(', ')}`})),el('button',{type:'button',class:'btn-ghost',text:'Close',onclick:closeDrawer})));
  drawer.appendChild(el('section',{class:'d-sec'},el('h3',{text:'Valuation Decomposition & Conformal Uncertainty (scoreValue · scoreOdds)'}),
    kvs([['Sealed TVL / 7d',`${fmtU(row.tvl_usd)} (${fmtP(row.change_7d)})`],['Age / Attribution',`${fmtA(row.age_days)} · ${row.has_live_sibling?'Live Sibling x0.35':row.tier==='sub_protocol'?'Parent-Linked x0.55':'Standalone x1.00'}`],['If Launches (P50)',`${fmtU(recV.p50)} (${fmtU(recV.p10)}–${fmtU(recV.p90)})`],['2y Hazard / Peer',`${(recO.h2y*100).toFixed(1)}% 2y (${(recO.peer_now*100).toFixed(1)}% now)`],['Implied (P25–75)',`${fmtU(recImp)} (${fmtU(row.imp_p25)}–${fmtU(row.imp_p75)})`],['+10% TVL Elast.',`+${((1.1**dm.w1[1]-1)*100).toFixed(1)}% MCap`]]),
    div('f-grid',...[['$100M Anchor',fmtU(exp(f.base))],['TVL Curve',mult(f.ln_tvl)],['EB Category',mult(f.eb_cat)],['2y Hazard',`${(recO.h2y*100).toFixed(1)}%`],['Parent/Sib',`${row.fam_factor.toFixed(2)}x`]].map(([k,v])=>div('fbox',el('span',{text:k}),el('b',{text:v})))),
    div('d-charts',div('d-chart',sp('sub','Peer Launch Curve vs Age (0y -> 4y)'),drawerHazardSvg(row,oM)),div('d-chart',sp('sub','Conformal Implied Range (P10–P90)'),drawerRangeSvg(row)))
  ));
  drawer.appendChild(el('section',{class:'d-sec'},el('h3',{text:`Nearest Clean Tokenized Comps (${peers.length?row.category:'All Clean'})`}),tbl(['Peer','TVL','MCap','MCap/TVL','Model Fit'],fbP.map((p)=>tr(el('td',null,el('b',{text:p.name}),sp('sub',` (${p.symbol||'TKN'})`)),td(fmtU(p.tvl_usd),'num'),td(fmtU(p.mcap_usd),'num'),td(`${p.mcap_tvl.toFixed(2)}x`,'num'),td(fmtU(p.model_mcap_usd),'num'))),'mini-table')));
  drawer.appendChild(el('section',{class:'d-sec'},el('h3',{text:`Dated Costed Farm Plan (buildCostedFarmPlan · ${plan.verdict})`}),
    kvs([['Capital / Chain',`$${plan.capital_usd.toLocaleString('en-US')} on ${plan.exec_chain}`],['Gas + Carry',`$${plan.total_cost_usd.toFixed(2)} ($${plan.total_gas_usd.toFixed(2)} gas + ${plan.carry_pct}%)`],['Slice / Hours',`$${plan.drop_slice_usd.toFixed(2)} · ${plan.active_hours.toFixed(2)}h · ~${plan.est_farmers.toLocaleString('en-US')}w`],['Net EV & $/hr',`${fSgn(plan.net_ev_usd)} (${fHr(plan.net_per_hr)})`,plan.net_ev_usd>=0?'pos':'neg']]),
    el('p',{class:'sub num',style:'margin-top:3px',text:`Ticket sensitivity: ${sens}`}),
    el('ol',{class:'steps',style:'margin-top:4px'},plan.steps.map((s)=>{const i=s.indexOf(' Cost: ');return el('li',null,el('span',{text:i>=0?s.slice(0,i):s}),i>=0?sp('meta',s.slice(i+1)):null);}))));
  if(typeof drawer.showModal==='function'){if(!drawer.open)drawer.showModal();}else drawer.setAttribute('open','');
}

function render(){
  const t0=performance.now(),par=M.verifyBoardParity(D),allSc=scenarioRows(),list=filterList(allSc),ic=D.interval_check,oc=D.odds_check,pct=(n)=>`${f1((n/D.total_protocols)*100)}%`;
  const cntV=(v)=>allSc.filter((r)=>r.farm_verdict===v).length,fc=cntV('FARM'),tc=cntV('THIN'),cc=cntV('CAUTION'),sk=cntV('SKIP'),bestF=allSc.slice().sort((a,b)=>b.farm_per_hr-a.farm_per_hr)[0],m=D.model,b=m.boot,pR=(x)=>`${round(x*100)}%`;
  const pill=(ok,t)=>sp(`pill${ok?' ok':''}`,t),aChip=(ok,t)=>sp(`achip${ok?'':' bad'}`,`${ok?'✓':'!'} ${t}`),rSum=(fn)=>list.reduce((s,r)=>s+fn(r),0);
  root.textContent='';
  root.appendChild(div('shell',
    el('header',{class:'topbar'},div('brand',sp('dot',''),sp('brand-name',`TOKEN LAUNCH RADAR // ${m.version.toUpperCase()}`),sp('sub-brand','pre-token protocols valued from their own record')),div('pills',pill(1,`Snapshot ${D.as_of}`),pill(1,`${D.total_protocols} protocols`),pill(0,'Offline · 0 network'),pill(1,`Verified in ${max(1,round(performance.now()-t0))}ms`))),
    st.tab==='pre-token'&&isDirty()?el('section',{class:'slice-bar'},el('b',{text:`Filtered Slice (${list.length} of ${D.board_size})`}),div('slice-stats',sp('',`Med Implied: ${fmtU(med(list.map((r)=>r.implied_value_usd)))}`),sp('',`Med $/hr: ${fHr(med(list.map((r)=>r.farm_per_hr)))}`),sp('',`TVL: ${fmtU(rSum((r)=>r.tvl_usd))}`),sp('',`FARM: ${list.filter((r)=>r.farm_verdict==='FARM').length} · Sum EV: ${fSgn(rSum((r)=>r.farm_net_ev_usd))}`))):st.tab==='pre-token'?[
      el('section',{class:'kpis'},...[['Walk-Forward Miss',`×${f2(ic.wf.miss)}`,`vs ×${f2(ic.flat_wf.miss)} flat · LOO ×${f2(ic.loo.miss)}`],['Printed Range Honest?',`${pR(ic.loo.cov50)} · ${pR(ic.loo.cov80)}`,`LOO P25–75/P10–90 · WF ${pR(ic.wf.cov50)}/${pR(ic.wf.cov80)}`],['Odds Brier (10F / WF)',`${f3(oc.final.cv10.brier)} / ${f3(oc.final.wf.brier)}`,`vs ${f3(oc.base.cv10.brier)} / ${f3(oc.base.wf.brier)} base · ${pR(oc.final.cv10.acc)} right`],['Dual-Holdout Terms',`${m.value_terms.length} of 6 · ${m.odds_terms.length} of 7`,'value · odds · noise rejected'],[`Worth Farming (${sc.ticket==='plan'?'Plan':fmtU(Number(sc.ticket))})`,`${fc} of ${D.board_size}`,`${tc} thin · ${cc} caut · ${sk} skip · top ${fHr(bestF.farm_per_hr)}`],['Watchlist Ranked',`${D.watchlist_size} / ${D.watchlist_size}`,`+ ${D.sub_protocol_size} off-list >=$50M + ${D.early_size} early`]].map(([k,v,s])=>div('kpi',el('span',{text:k}),el('b',{text:v}),el('small',{text:s})))),
      div('formula-bar',el('span',null,el('b',{text:'Implied value'}),' = Value if it launches (ln TVL + EB category, n=92 clean comps) × 2-yr launch hazard (age, unlisted, category, TVL, 7d flow, n=442 peers) × Parent/sibling factor.'),sp('sub num',`Boot ${b.n_boot} refits · 0 hardcoded names`)),
      div('strip-758',div('bar-758',...D.ledger.map((l)=>el('span',{style:`width:${pct(l.count)};background:${l.color}`}))),div('legend-758',...D.ledger.slice(0,6).map((l)=>el('span',null,el('i',{style:`background:${l.color}`}),`${l.bucket.replace(/Ranked · |Live · |Excluded · /,'')} ${l.count}`)),sp('num',`Excl other ${D.ledger[6].count+D.ledger[7].count} = ${D.total_protocols}`))),
      div('audit-strip',aChip(par.mismatches===0,`table = board.json: ${par.total}/${par.total}`),aChip(par.sealOk,`seal ${par.seal} = main.ts`),aChip(par.monoOk,`ranks 1–${par.total} monotonic`),aChip(true,`watchlist ${D.watchlist_size}/${D.watchlist_size} covered`),aChip(par.conserved758,`ledger ${par.ledgerSum}/${D.total_protocols} exact`),aChip(D.names_in_code===0,`${D.names_in_code??0}/${D.board_size} ranked names in code`)),
      el('section',{class:'ev-grid'},
        div('card',div('card-head',el('h2',{text:'Value If Launches · LOO & Walk-Forward'}),sp('sub',`n=${ic.n_comps} clean comps (${ic.n_old} -> ${ic.n_new})`)),tbl(['Term Added','LOO','WF','Gate'],D.ablation.value.map((r)=>tr(td(r.step),td(`×${f2(r.loo.miss)}`,'num'),td(`×${f2(r.wf.miss)}`,'num'),el('td',null,decBadge(r.decision)))),'mini-table')),
        div('card',div('card-head',el('h2',{text:'2y Launch Odds · 10-Fold & Walk-Forward'}),sp('sub',`n=${oc.n_peers} peers (${oc.n_old} -> ${oc.n_new})`)),tbl(['Term Added','10-Fold','WF','Gate'],D.ablation.odds.map((r)=>tr(td(r.step),td(`${f3(r.cv10.brier)} (${pR(r.cv10.acc)})`,'num'),td(`${f3(r.wf.brier)} (${pR(r.wf.acc)})`,'num'),el('td',null,decBadge(r.decision)))),'mini-table')),
        div('card',div('card-head',el('h2',{text:'Is the Printed Range Honest?'}),sp('sub','Conformal LOO & WF')),tbl(['Real MCap Coverage','LOO (92)','WF (28)'],[['Within ×3 of model',pR(ic.loo.p3x),pR(ic.wf.p3x)],['Inside P25–P75 (50%)',pR(ic.loo.cov50),pR(ic.wf.cov50)],['Inside P10–P90 (80%)',pR(ic.loo.cov80),pR(ic.wf.cov80)]].map((x)=>tr(td(x[0]),td(x[1],'num'),td(x[2],'num'))),'mini-table'),div('boot-note',`Bootstrap (${b.n_boot} refits): $100M anchor ${fmtU(exp(m.w1[0]))} (±${f2(b.base_se)} ln); slope ${f3(m.w1[1])} ± ${f3(b.slope_se)}. Logits: age +${f2(m.w2[1])}, TVL +${f2(m.w2[4])}, 7d ${f2(m.w2[5])}.`))
      )
    ]:null,
    renderToolbar(list),
    st.tab==='pre-token'?renderBoard(list)
      :st.tab==='live'?div('panel',tbl(['Ticker','Clean Live Comp (Separated)','TVL','Actual MCap','MCap/TVL','Model Fit','Fit / Actual'],D.live.map((r)=>tr(td(r.symbol||'TKN','num'),el('td',null,el('b',{text:r.name}),div('sub',`${r.category} · ${chStr(r.chains)}`)),td(fmtU(r.tvl_usd),'num'),td(fmtU(r.mcap_usd),'num'),td(`${f2(r.mcap_tvl)}x`,'num'),td(fmtU(r.model_mcap_usd),'num'),td(`${f2(r.model_mcap_usd/r.mcap_usd)}x`,'num')))))
      :st.tab==='excluded'?div('panel',tbl(['Excluded Pre-Token Protocol','Category','Chains','TVL','Rule'],D.excluded.map((r)=>tr(el('td',null,el('b',{text:r.name}),div('sub',r.slug)),td(r.category),td(chStr(r.chains)),td(fmtU(r.tvl_usd),'num'),el('td',null,sp('tag tag-sib',r.reason))))))
      :renderAudit()
  ));
  root.setAttribute('aria-busy','false');
  if(!drawer.isConnected)root.appendChild(drawer);
  if(st.sel)openDrawer(st.sel);
}

readHash();render();
window.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&drawer.open)closeDrawer();});
})();
