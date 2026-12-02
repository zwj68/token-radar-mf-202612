// Empirical Token Launch Radar Engine (radar-7-conformal) — zero network/deps.
// Shared identically by main.ts (Node 22+) and offline browser dashboard (app.js).
(function(root,factory){
const api=factory();
if(typeof module==='object'&&module.exports)module.exports=api;
root.TokenRadarModel=api;
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
'use strict';
const{log:ln,exp,max,min,abs,sqrt,round,floor,ceil,cos,PI}=Math;
const MODEL_VERSION='radar-7-conformal',DAY_MS=86400000,EB_VAL_K=64,EB_ODD_K=32;
const VER_RE=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/,WRAP_RE=/\b(wrapped|staked|staking)\b/i;
const INFRA=new Set(['Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking','Restaked BTC']);
const EXCH_RE=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const GENERIC=new Set('defi protocol finance swap vault yield pool staking liquid bridge chain labs network capital markets market money trade perps exchange wrapped staked coin token dollar global core prime basis onchain'.split(' '));
const L2_GAS=new Set('arbitrum base optimism polygon bsc avalanche linea scroll ink sonic mantle unichain berachain katana blast mode stacks hemi'.split(' ').concat(['zksync era','plume mainnet']));
const FAST_GAS=new Set('solana sui aptos stellar ton tron hyperevm plasma monad starknet sei near flare arc'.split(' ').concat(['hyperliquid l1']));

const clamp=(x,lo,hi)=>min(hi,max(lo,x)),r2=(n)=>round(n*100)/100,r4=(n)=>round(n*1e4)/1e4,r6=(n)=>round(n*1e6)/1e6;
const dot=(w,x)=>w.reduce((s,wi,i)=>s+wi*x[i],0),hasTok=(p)=>p.mcap_usd!==null||p.gecko_id!==null||p.symbol!==null,catOf=(p)=>p.category||'Other';
const fmtN=(n)=>n.toLocaleString('en-US'),sig=(z)=>1/(1+exp(-clamp(z,-20,20)));
const ageDays=(a,l)=>{if(!l)return null;const tA=Date.parse(`${a}T00:00:00Z`),tB=Date.parse(`${l}T00:00:00Z`);return isFinite(tA)&&isFinite(tB)?max(0,floor((tA-tB)/DAY_MS)):null;};
const ageYears=(a,l)=>{const d=ageDays(a,l);return d===null?null:d/365.25;};
const addDays=(a,d)=>{const t=Date.parse(`${a}T00:00:00Z`);return isFinite(t)?new Date(t+d*DAY_MS).toISOString().slice(0,10):`+${d}d`;};
const slugHashNoise=(p)=>{let h=2166136261;for(let i=0;i<p.slug.length;i++)h=Math.imul(h^p.slug.charCodeAt(i),16777619);return((h>>>0)%2001)/1000-1;};
const fnvHex=(s)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return(h>>>0).toString(16).padStart(8,'0');};
const exclRule=(p)=>p.category==='CEX'||EXCH_RE.test(p.name)?'Exchange custody':p.category==='Bridge'||p.category==='Canonical Bridge'?'Bridge':INFRA.has(p.category)?'Liquid staking / restaking':VER_RE.test(p.name)?'Versioned release':WRAP_RE.test(p.name)?'Wrapped / staked':null;
const median=(a)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const confQ=(xs,q)=>{const s=[...xs].sort((a,b)=>a-b),n=s.length;return s[q<0.5?max(0,floor(q*(n+1))-1):min(n-1,ceil(q*(n+1))-1)];};
const zDiag=(ls)=>ls.map((l,i)=>ls.map((_,j)=>(i===j?l:0))),quadForm=(x,inv)=>x.reduce((s,xi,i)=>s+xi*x.reduce((t,xj,j)=>t+inv[i][j]*xj,0),0);

function mulberry32(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}

function invertSolve(A,b){
  const k=b.length,M=A.map((r,i)=>[...r,...A.map((_,j)=>(i===j?1:0)),b[i]]);
  for(let i=0;i<k;i++){
    let piv=i;for(let r=i+1;r<k;r++)if(abs(M[r][i])>abs(M[piv][i]))piv=r;
    [M[i],M[piv]]=[M[piv],M[i]];const d=abs(M[i][i])<1e-12?1e-12:M[i][i];
    for(let j=0;j<=2*k;j++)M[i][j]/=d;
    for(let r=0;r<k;r++)if(r!==i){const f=M[r][i];for(let j=0;j<=2*k;j++)M[r][j]-=f*M[i][j];}
  }
  return{w:M.map((r)=>r[2*k]),inv:M.map((r)=>r.slice(k,2*k))};
}

function fitRidge(X,y,lams){
  const k=lams.length,A=zDiag(lams),b=new Array(k).fill(0);
  for(let n=0;n<X.length;n++)for(let i=0;i<k;i++){b[i]+=X[n][i]*y[n];for(let j=0;j<k;j++)A[i][j]+=X[n][i]*X[n][j];}
  return invertSolve(A,b);
}

function fitLogReg(X,y,lams){
  const k=X[0].length;let w=new Array(k).fill(0),inv=zDiag(lams.map(()=>1));
  for(let it=0;it<28;it++){
    const g=new Array(k).fill(0),H=zDiag(lams);
    for(let n=0;n<X.length;n++){const pi=sig(dot(w,X[n])),wt=pi*(1-pi)+1e-6;for(let i=0;i<k;i++){g[i]+=(pi-y[n])*X[n][i];for(let j=0;j<k;j++)H[i][j]+=wt*X[n][i]*X[n][j];}}
    for(let i=0;i<k;i++)g[i]+=lams[i]*w[i];
    const sol=invertSolve(H,g);inv=sol.inv;for(let i=0;i<k;i++)w[i]-=sol.w[i];
  }
  return{w,inv};
}

function cholesky(A){
  const k=A.length,L=Array.from({length:k},()=>new Array(k).fill(0));
  for(let i=0;i<k;i++)for(let j=0;j<=i;j++){let s=A[i][j];for(let p=0;p<j;p++)s-=L[i][p]*L[j][p];L[i][j]=i===j?sqrt(max(1e-12,s)):s/max(1e-12,L[j][j]);}
  return L;
}

// Partition all 758 snapshot protocols into mutually exclusive conserved buckets.
function partitionSnapshot758(snapshot){
  const bySlug=new Map(),rootToks=new Map(),seen=new Set();
  snapshot.protocols.forEach((p)=>{
    bySlug.set(p.slug,p);
    if(hasTok(p)){const w0=p.slug.split('-')[0]||'';if(w0.length>=4&&!GENERIC.has(w0)){if(!rootToks.has(w0))rootToks.set(w0,[]);rootToks.get(w0).push(p.slug);}}
  });
  const watchlist=[],subProtocol=[],early=[],excluded=[],cleanLive=[],exclLive=[];
  snapshot.watchlist.forEach((s)=>{const p=bySlug.get(s);if(p){watchlist.push(p);seen.add(s);}});
  snapshot.protocols.forEach((p)=>{
    if(seen.has(p.slug))return;seen.add(p.slug);const r=exclRule(p);
    if(hasTok(p)){(r===null?cleanLive:exclLive).push(p);return;}
    if(r!==null)excluded.push({p,reason:r});else if(p.tvl_usd>=snapshot.floor_usd)subProtocol.push(p);else early.push(p);
  });
  const sum=watchlist.length+subProtocol.length+early.length+excluded.length+cleanLive.length+exclLive.length;
  if(sum!==snapshot.protocols.length)throw new Error(`partitionSnapshot758 error: ${sum}`);
  const byTvl=(a,b)=>a.tvl_usd-b.tvl_usd||(a.slug<b.slug?-1:1);
  return{total:snapshot.protocols.length,watchlist,subProtocol,early,excluded,cleanLive,exclLive,mcapComps:cleanLive.filter((p)=>p.mcap_usd>0&&p.tvl_usd>0).sort(byTvl),cleanPeers:[...watchlist,...subProtocol,...early,...cleanLive].sort(byTvl),rootToks};
}

const hasSibling=(p,rt)=>{const w0=p.slug.split('-')[0]||'',l=rt.get(w0);return!hasTok(p)&&w0.length>=4&&!GENERIC.has(w0)&&!!l&&l.some((s)=>s!==p.slug);};

const VAL_TERMS=[
  {key:'ln_tvl',label:'+ Size curve, ln TVL',lam:0.5,fn:(p)=>ln(max(1,p.tvl_usd)/1e8)},
  {key:'eb_cat',label:'+ Category effect (EB k=64)',lam:0,eb:1},
  {key:'flow_7d',label:'+ 7-day TVL growth',lam:4.0,fn:(p)=>Math.tanh((p.change_7d??0)/25)},
  {key:'ln_age',label:'+ Age, years listed',lam:4.0,fn:(p,a)=>ln(1+(ageYears(a,p.listed_at)??1.5))},
  {key:'ln_chains',label:'+ Chain count, ln',lam:4.0,fn:(p)=>ln(1+max(1,p.chains.length))},
  {key:'noise_ctrl',label:'+ Control: hash noise',lam:4.0,fn:(p)=>slugHashNoise(p)}
];

const ODD_TERMS=[
  {key:'ln_age',label:'+ Years listed, ln',lam:2.0,fn:(p,a,ov)=>ln(1+(ov!==undefined?ov:(ageYears(a,p.listed_at)??1.5)))},
  {key:'unlisted',label:'+ Unlisted age flag',lam:4.0,wfSkip:1,fn:(p,a,ov)=>(ov!==undefined?0:(p.listed_at?0:1))},
  {key:'eb_cat',label:'+ Category token share',lam:4.0,catLogit:1},
  {key:'ln_tvl',label:'+ Size curve, ln TVL',lam:2.0,fn:(p)=>ln(max(1,p.tvl_usd)/1e8)},
  {key:'flow_7d',label:'+ 7-day TVL growth',lam:1.5,fn:(p)=>clamp(p.change_7d??0,-60,120)/100},
  {key:'ln_chains',label:'+ Chain count, ln',lam:4.0,fn:(p)=>ln(1+max(1,p.chains.length))-1.0},
  {key:'noise_ctrl',label:'+ Control: hash noise',lam:4.0,fn:(p)=>slugHashNoise(p)}
];

const activeValDefs=(keys)=>VAL_TERMS.filter((t)=>!t.eb&&keys.includes(t.key));

// Stage 1: Ridge on ln(MCap) + EB category shrinkage + leverage-adjusted LOO conformal quantiles.
function fitValueModel(train,asOf,keys){
  const defs=activeValDefs(keys),lams=[0,...defs.map((t)=>t.lam)],X=train.map((p)=>[1,...defs.map((t)=>t.fn(p,asOf))]),y=train.map((p)=>ln(p.mcap_usd)),{w,inv}=fitRidge(X,y,lams),catAdj={};
  if(keys.includes('eb_cat')){const bc={};train.forEach((p,i)=>(bc[catOf(p)]=bc[catOf(p)]||[]).push(clamp(y[i]-dot(w,X[i]),-2.5,2.5)));Object.entries(bc).forEach(([c,a])=>{catAdj[c]=a.reduce((s,v)=>s+v,0)/(a.length+EB_VAL_K);});}
  const stdRes=train.map((p,i)=>{const h=clamp(quadForm(X[i],inv),0,0.85),yhat=dot(w,X[i])+(catAdj[catOf(p)]||0);return((y[i]-yhat)/max(0.15,1-h))/sqrt(1+h);});
  return{w,inv,catAdj,qs:{q10:confQ(stdRes,0.1),q25:confQ(stdRes,0.25),q75:confQ(stdRes,0.75),q90:confQ(stdRes,0.9)},termKeys:[...keys]};
}

function scoreValue(p,asOf,mod){
  const defs=activeValDefs(mod.termKeys),feats=defs.map((t)=>t.fn(p,asOf)),x=[1,...feats],adj=mod.catAdj[catOf(p)]||0;
  const sc=sqrt(1+max(0,quadForm(x,mod.inv))),lp=dot(mod.w,x)+adj,factors={base:r4(mod.w[0]),eb_cat:r4(adj)};
  defs.forEach((t,i)=>{factors[t.key]=r4(mod.w[i+1]*feats[i]);});
  const expV=(q)=>max(1,round(exp(lp+q*sc)));
  return{p10:expV(mod.qs.q10),p25:expV(mod.qs.q25),p50:expV(0),p75:expV(mod.qs.q75),p90:expV(mod.qs.q90),cat_adj:r6(adj),factors};
}

function oddVec(p,a,keys,catRates,gRate,ov){
  const gl=ln(gRate/(1-gRate)),v=[1];
  ODD_TERMS.forEach((t)=>{if(!keys.includes(t.key))return;if(t.catLogit){const r=clamp(catRates[catOf(p)]??gRate,0.02,0.98);v.push(ln(r/(1-r))-gl);}else v.push(t.fn(p,a,ov));});
  return v;
}

// Stage 2: Ridge logistic survival model across 442 clean peers.
function fitOddsModel(train,asOf,keys){
  const y=train.map((p)=>(hasTok(p)?1:0)),gRate=clamp(y.reduce((a,b)=>a+b,0)/max(1,y.length),0.02,0.98),bc={};
  train.forEach((p,i)=>(bc[catOf(p)]=bc[catOf(p)]||[]).push(y[i]));
  const catRates={};Object.entries(bc).forEach(([c,a])=>{catRates[c]=clamp((a.reduce((s,v)=>s+v,0)+EB_ODD_K*gRate)/(a.length+EB_ODD_K),0.02,0.98);});
  const{w,inv}=fitLogReg(train.map((p)=>oddVec(p,asOf,keys,catRates,gRate)),y,[0,...ODD_TERMS.filter((t)=>keys.includes(t.key)).map((t)=>t.lam)]);
  return{w,inv,catRates,globalRate:gRate,termKeys:[...keys]};
}

// Conditional 2-year forward launch hazard given protocol records no token yet.
function scoreOdds(p,asOf,mod,wOv){
  const w=wOv||mod.w,ay=ageYears(asOf,p.listed_at),baseAge=ay===null?1.5:ay;
  const ev=(ov)=>sig(dot(w,oddVec(p,asOf,mod.termKeys,mod.catRates,mod.globalRate,ov)));
  const st=ev(baseAge),st2=ev(baseAge+2.0);
  return{peer_now:r6(ev()),h2y:r6(clamp(max(0,st2-st)/max(0.05,1-st),0.08,0.90))};
}

function evalValPair(comps,oldC,newC,asOf,keys,isFlat){
  const run=(tr,te)=>{
    if(isFlat){const m=median(tr.map((p)=>p.mcap_usd/p.tvl_usd));return te.map((p)=>{const pr=p.tvl_usd*m;return{in50:false,in80:false,miss:max(p.mcap_usd/pr,pr/p.mcap_usd)};});}
    const mod=fitValueModel(tr,asOf,keys);
    return te.map((p)=>{const pr=scoreValue(p,asOf,mod);return{in50:pr.p25<=p.mcap_usd&&p.mcap_usd<=pr.p75,in80:pr.p10<=p.mcap_usd&&p.mcap_usd<=pr.p90,miss:max(p.mcap_usd/pr.p50,pr.p50/p.mcap_usd)};});
  };
  const loo=comps.map((p,i)=>run(comps.slice(0,i).concat(comps.slice(i+1)),[p])[0]),wf=run(oldC,newC);
  const stat=(a)=>({miss:r2(median(a.map((x)=>x.miss))),p3x:r4(a.filter((x)=>x.miss<=3).length/a.length),cov50:r4(a.filter((x)=>x.in50).length/a.length),cov80:r4(a.filter((x)=>x.in80).length/a.length)});
  return{loo:stat(loo),wf:stat(wf)};
}

function evalOddPair(cleanPeers,oldP,newP,asOf,keys){
  const run=(tr,te,ks)=>{const mod=fitOddsModel(tr,asOf,ks);return te.map((p)=>({y:hasTok(p)?1:0,p:sig(dot(mod.w,oddVec(p,asOf,ks,mod.catRates,mod.globalRate))),ay:ageYears(asOf,p.listed_at)}));};
  let cv10=[];for(let f=0;f<10;f++){const tr=[],te=[];cleanPeers.forEach((p,i)=>(i%10===f?te:tr).push(p));cv10=cv10.concat(run(tr,te,keys));}
  const wf=run(oldP,newP,keys.filter((k)=>!ODD_TERMS.find((t)=>t.key===k&&t.wfSkip)));
  const stat=(a)=>({brier:r4(a.reduce((s,x)=>s+(x.y-x.p)**2,0)/a.length),acc:r4(a.filter((x)=>(x.p>=0.5)===(x.y===1)).length/a.length)});
  return{cv10:stat(cv10),wf:stat(wf),oosRows:cv10};
}

function ablateTwoHoldouts(mcapComps,cleanPeers,asOf){
  const split=(a)=>{const d=a.filter((p)=>p.listed_at).sort((x,y)=>(x.listed_at<y.listed_at?-1:1)),c=floor(d.length*0.6);return[d.slice(0,c),d.slice(c)];};
  const[oldC,newC]=split(mcapComps),[oldP,newP]=split(cleanPeers);
  const vRows=[{step:'Flat median multiple',decision:'BASELINE',...evalValPair(mcapComps,oldC,newC,asOf,[],true)},{step:'Intercept only',decision:'BASE',...evalValPair(mcapComps,oldC,newC,asOf,[],false)}];
  let vKept=[],vPrev=vRows[1];
  VAL_TERMS.forEach((t)=>{
    const cand=[...vKept,t.key],nxt=evalValPair(mcapComps,oldC,newC,asOf,cand,false);
    const keep=t.key!=='noise_ctrl'&&nxt.loo.miss<vPrev.loo.miss-0.005&&nxt.wf.miss<vPrev.wf.miss-0.005;
    vRows.push({step:t.label,decision:t.key==='noise_ctrl'?'REJECTED':keep?'KEPT':'NOT KEPT',...nxt});
    if(keep){vKept=cand;vPrev={step:t.label,...nxt};}
  });
  const oBase=evalOddPair(cleanPeers,oldP,newP,asOf,[]),oRows=[{step:'Base rate of peers',decision:'BASE',cv10:oBase.cv10,wf:oBase.wf}];
  let oKept=[],oPrev=oBase,oOos=oBase.oosRows;
  ODD_TERMS.forEach((t)=>{
    const cand=[...oKept,t.key],nxt=evalOddPair(cleanPeers,oldP,newP,asOf,cand);
    const keep=t.key!=='noise_ctrl'&&nxt.cv10.brier<oPrev.cv10.brier-1e-4&&(t.wfSkip?true:nxt.wf.brier<oPrev.wf.brier-1e-4);
    oRows.push({step:t.label,decision:t.key==='noise_ctrl'?'REJECTED':keep?'KEPT':'NOT KEPT',cv10:nxt.cv10,wf:nxt.wf});
    if(keep){oKept=cand;oPrev=nxt;oOos=nxt.oosRows;}
  });
  const sO=[...oOos].sort((a,b)=>a.p-b.p),qBins=[];
  for(let b=0;b<5;b++){const sl=sO.slice(floor(b*sO.length/5),floor((b+1)*sO.length/5));qBins.push({bin:`Q${b+1}`,n:sl.length,pred:r4(sl.reduce((s,x)=>s+x.p,0)/sl.length),obs:r4(sl.reduce((s,x)=>s+x.y,0)/sl.length)});}
  const ageBins=[[0,0.5,'<0.5y'],[0.5,1,'0.5-1y'],[1,2,'1-2y'],[2,3,'2-3y'],[3,20,'3y+']].map(([lo,hi,lbl])=>{const sl=oOos.filter((x)=>x.ay!==null&&x.ay>=lo&&x.ay<hi);return{label:lbl,n:sl.length,pred:sl.length?r4(sl.reduce((s,x)=>s+x.p,0)/sl.length):0,obs:sl.length?r4(sl.reduce((s,x)=>s+x.y,0)/sl.length):0};});
  return{valueRetained:vKept,oddsRetained:oKept,valueAblation:vRows,oddsAblation:oRows,intervalCheck:{loo:vPrev.loo,wf:vPrev.wf,flat_loo:vRows[0].loo,flat_wf:vRows[0].wf,n_comps:mcapComps.length,n_old:oldC.length,n_new:newC.length},oddsCheck:{base:oRows[0],final:{cv10:oPrev.cv10,wf:oPrev.wf},n_peers:cleanPeers.length,n_old:oldP.length,n_new:newP.length,qBins,ageBins}};
}

// 200 deterministic bootstrap refits + Stage 2 Hessian draws -> P10-P90 rank ranges.
function bootstrapStability(mcapComps,preItems,valMod,oddMod,asOf,nBoot=200){
  const rng=mulberry32(0x72616437),defs=activeValDefs(valMod.termKeys),lams=[0,...defs.map((t)=>t.lam)],k2=oddMod.w.length,L2=cholesky(oddMod.inv);
  const w1Base=[],w1Slope=[],rankMat=preItems.map(()=>[]),norm=()=>sqrt(-2*ln(max(1e-12,rng())))*cos(2*PI*rng());
  for(let b=0;b<nBoot;b++){
    const samp=Array.from({length:mcapComps.length},()=>mcapComps[floor(rng()*mcapComps.length)]);
    const X=samp.map((p)=>[1,...defs.map((t)=>t.fn(p,asOf))]),y=samp.map((p)=>ln(p.mcap_usd)),{w}=fitRidge(X,y,lams),catAdj={},bc={};
    samp.forEach((p,i)=>(bc[catOf(p)]=bc[catOf(p)]||[]).push(clamp(y[i]-dot(w,X[i]),-2.5,2.5)));
    Object.entries(bc).forEach(([c,a])=>{catAdj[c]=a.reduce((s,v)=>s+v,0)/(a.length+EB_VAL_K);});
    w1Base.push(w[0]);if(w.length>1)w1Slope.push(w[1]);
    const z=Array.from({length:k2},norm),w2b=oddMod.w.map((wi,i)=>wi+L2[i].reduce((s,lij,j)=>s+lij*z[j],0));
    preItems.map((it,idx)=>({idx,v:exp(dot(w,[1,...defs.map((t)=>t.fn(it.p,asOf))])+(catAdj[catOf(it.p)]||0))*scoreOdds(it.p,asOf,oddMod,w2b).h2y*it.famFactor})).sort((a,b2)=>b2.v-a.v).forEach((o,r)=>rankMat[o.idx].push(r+1));
  }
  const se=(a)=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/a.length);};
  return{n_boot:nBoot,base_se:r4(se(w1Base)),slope_se:r4(se(w1Slope)),rankRanges:rankMat.map((rs)=>({r10:round(confQ(rs,0.1)),r90:round(confQ(rs,0.9))}))};
}

function execChainOf(chains){
  const list=chains&&chains.length?chains:['Ethereum'];let best=list[0],gas=999;
  for(const ch of list){const c=ch.toLowerCase(),g=c==='ethereum'?7.5:c==='bitcoin'||c==='rootstock'?3.5:L2_GAS.has(c)?0.15:FAST_GAS.has(c)?0.03:0.8;if(g<gas){gas=g;best=ch;}}
  return{execChain:best,gasTx:gas,n:list.length};
}

const CAT_PROFILES=[
  [['perpetual','derivative','prediction'],'active',0.25,0,(n,c,ch)=>`Post $${fmtN(c)} USDC margin on ${n} (${ch}) & trade liquid pairs.`],
  [['dex','liquidity'],'active',0.25,0,(n,c,ch)=>`Provide $${fmtN(c)} LP in ${n}'s deep pool on ${ch}.`],
  [['lend','cdp','collateral'],'semi',0.15,0.03,(n,c,ch)=>`Supply $${fmtN(c)} USDC on ${n} (${ch}); borrow <=20% LTV.`],
  [['curator','allocator','rwa','basis','stable','yield','farm'],'passive',0.15,0.03,(n,c,ch)=>`Deposit $${fmtN(c)} into ${n}'s main vault on ${ch}.`]
];
const catProfile=(p,cap,ch)=>{const c=(p.category||'').toLowerCase(),h=CAT_PROFILES.find(([ks])=>ks.some((k)=>c.includes(k)));return h?{cadence:h[1],eqW:h[2],nativeYield:h[3],act:h[4](p.name,cap,ch)}:{cadence:'semi',eqW:0.15,nativeYield:0.015,act:`Deposit $${fmtN(cap)} USDC into ${p.name}'s core pool on ${ch}.`};};
const DEFAULT_SCENARIO={ticket:'5000',dropShare:0.07,tbillApr:0.045,horizonWks:12};

function buildCostedFarmPlan(row,impVal,odds2y,asOf,scen){
  const sc={...DEFAULT_SCENARIO,...(scen||{})},ch=execChainOf(row.chains),baseDate=asOf||'2026-11-14';
  const cap=sc.ticket==='plan'?clamp(round((row.tvl_usd*0.00015)/500)*500,1000,15000):Number(sc.ticket)||5000;
  const wks=sc.horizonWks,days=wks*7,{cadence,eqW,nativeYield,act}=catProfile(row,cap,ch.execChain);
  const maintTx=cadence==='active'?wks:cadence==='semi'?ceil(wks/2):max(3,wks>>2),gasTot=r2((3+maintTx)*ch.gasTx),carrySpread=max(0,sc.tbillApr-nativeYield);
  const opp=r2(cap*carrySpread*(days/365)),totCost=r2(gasTot+opp),maintHrs=r2(maintTx*(cadence==='active'?0.15:0.1)),hrs=r2(0.6+maintHrs);
  const pool=round(impVal*sc.dropShare),farmers=round(clamp((row.tvl_usd/1e6)**0.42*1400,1200,120000)),prorata=pool*(cap/(row.tvl_usd+cap)),actSlice=min(prorata*2,(pool*eqW)/farmers);
  const outflowRisk=row.change_7d!==null&&row.change_7d<=-20,flowRisk=outflowRisk?clamp(1+(row.change_7d+15)/65,0.25,1):1;
  const gross=r2((prorata*(1-eqW)+actSlice)*flowRisk),netEv=r2(gross-totCost),perHr=r2(netEv/hrs),verdict=netEv<=0?'SKIP':outflowRisk?'CAUTION':perHr>=22&&netEv>=32?'FARM':'THIN';
  const d0=addDays(baseDate,0),dMid=addDays(baseDate,days>>1),dEnd=addDays(baseDate,days),gS=`~$${ch.gasTx.toFixed(2)} gas`;
  const flowTxt=row.change_7d!==null&&row.change_7d>=10?`+${row.change_7d.toFixed(1)}% inflow`:outflowRisk?`caution: ${row.change_7d.toFixed(1)}% 7d outflow`:row.change_7d!==null?`${row.change_7d.toFixed(1)}% 7d flow`:'no 7d flow';
  const steps=[
    `[${d0}] Prep wallet: $${fmtN(cap)} + $${gasTot.toFixed(2)} gas on ${ch.execChain}${ch.n>1?` (cheapest/${ch.n})`:''}. Cost: ${gS}. Time: 0.15h.`,
    `[${d0}] ${act} Cost: $${fmtN(cap)} capital + ${gS}. Time: 0.30h.`,
    `[${d0}..${dEnd}] Log ${maintTx} ${cadence==='active'?'weekly':'biweekly'} txs over ${wks}w (${flowTxt}). Cost: ~$${r2(maintTx*ch.gasTx).toFixed(2)} gas. Time: ${maintHrs}h.`,
    `[${dMid}] Stop rule: abort if TVL <$${round(row.tvl_usd*0.7/1e6)}M or 7d <-25%. Cost: $0.00. Time: 0.05h.`,
    `[${dEnd}] Hold ${days}d; ${(sc.dropShare*100).toFixed(1)}% pool $${(pool/1e6).toFixed(2)}M (${(cap/row.tvl_usd*100).toFixed(4)}% TVL) = $${gross.toFixed(2)} - $${totCost.toFixed(2)} = $${netEv.toFixed(2)} (${hrs}h = $${perHr.toFixed(2)}/hr). Cost: $${opp.toFixed(2)} carry. Time: ${days}d.`,
    `[${dEnd}+] Claim on verified portal (${verdict}); revoke approvals on ${ch.execChain}. Cost: ${gS}. Time: 0.10h.`
  ].map((s)=>(s.length>600?`${s.slice(0,596)}...`:s));
  return{exec_chain:ch.execChain,capital_usd:cap,total_gas_usd:gasTot,opp_cost_usd:opp,total_cost_usd:totCost,active_hours:hrs,est_farmers:farmers,drop_slice_usd:gross,net_ev_usd:netEv,net_per_hr:perHr,verdict,carry_pct:r2(carrySpread*100),steps};
}

function buildRadar(snapshot){
  const part=partitionSnapshot758(snapshot),abl=ablateTwoHoldouts(part.mcapComps,part.cleanPeers,snapshot.as_of);
  const valMod=fitValueModel(part.mcapComps,snapshot.as_of,abl.valueRetained),oddMod=fitOddsModel(part.cleanPeers,snapshot.as_of,abl.oddsRetained),cb={};
  part.cleanPeers.forEach((p)=>{const c=catOf(p),b=cb[c]||(cb[c]={t:0,k:0,m:[]});b.t++;if(hasTok(p))b.k++;if(p.mcap_usd>0&&p.tvl_usd>0)b.m.push(p.mcap_usd/p.tvl_usd);});
  const catStats=Object.entries(cb).map(([c,b])=>({category:c,total:b.t,token_rate:r4(b.k/b.t),eb_token_rate:r4(oddMod.catRates[c]??oddMod.globalRate),mcap_comps:b.m.length,median_mult:b.m.length?r4(median(b.m)):null,eb_mult:r4(exp(valMod.catAdj[c]||0))})).sort((a,b)=>b.total-a.total||(a.category<b.category?-1:1));
  const bySlug=(a,b)=>(a.slug<b.slug?-1:1);
  const preRaw=[...part.watchlist.map((p)=>[p,'watchlist']),...part.subProtocol.map((p)=>[p,'sub_protocol']),...part.early.map((p)=>[p,'early'])].map(([p,tier])=>{
    const sib=hasSibling(p,part.rootToks),famFactor=sib?0.35:tier==='sub_protocol'?0.55:1.0,val=scoreValue(p,snapshot.as_of,valMod),odd=scoreOdds(p,snapshot.as_of,oddMod),mult=odd.h2y*famFactor,sV=(v)=>max(1,round(v*mult));
    return{p,tier,sib,famFactor,age:ageDays(snapshot.as_of,p.listed_at),val,odd,imp:sV(val.p50),p10:sV(val.p10),p25:sV(val.p25),p75:sV(val.p75),p90:sV(val.p90)};
  }).sort((a,b)=>b.imp-a.imp||bySlug(a.p,b.p));
  const boot=bootstrapStability(part.mcapComps,preRaw,valMod,oddMod,snapshot.as_of,200);
  const board=preRaw.map((s,idx)=>{
    const pl=buildCostedFarmPlan({name:s.p.name,category:catOf(s.p),chains:s.p.chains,tvl_usd:s.p.tvl_usd,change_7d:s.p.change_7d,age_days:s.age},s.imp,s.odd.h2y,snapshot.as_of,DEFAULT_SCENARIO);
    return{rank:idx+1,rank_p10:boot.rankRanges[idx].r10,rank_p90:boot.rankRanges[idx].r90,...s.p,category:catOf(s.p),token_status:'records_no_token',tier:s.tier,age_days:s.age,has_live_sibling:s.sib,fam_factor:s.famFactor,if_launches_usd:s.val.p50,if_p10:s.val.p10,if_p25:s.val.p25,if_p75:s.val.p75,if_p90:s.val.p90,implied_value_usd:s.imp,imp_p10:s.p10,imp_p25:s.p25,imp_p75:s.p75,imp_p90:s.p90,odds_2y:s.odd.h2y,peer_rate_now:s.odd.peer_now,cat_comp_adj:s.val.cat_adj,exec_chain:pl.exec_chain,drop_slice_usd:pl.drop_slice_usd,farm_cost_usd:pl.total_cost_usd,farm_net_ev_usd:pl.net_ev_usd,farm_per_hr:pl.net_per_hr,farm_verdict:pl.verdict,farm_steps:pl.steps};
  });
  const liveRows=part.mcapComps.slice().sort((a,b)=>b.mcap_usd-a.mcap_usd||bySlug(a,b)).map((p)=>({slug:p.slug,name:p.name,category:catOf(p),chains:p.chains,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,symbol:p.symbol,listed_at:p.listed_at,mcap_tvl:r4(p.mcap_usd/p.tvl_usd),model_mcap_usd:scoreValue(p,snapshot.as_of,valMod).p50}));
  const exclRows=part.excluded.slice().sort((a,b)=>b.p.tvl_usd-a.p.tvl_usd||bySlug(a.p,b.p)).map((e)=>({slug:e.p.slug,name:e.p.name,category:catOf(e.p),chains:e.p.chains,tvl_usd:e.p.tvl_usd,reason:e.reason}));
  const pRow=(bucket,arr,rule,color)=>({bucket,count:arr.length,tvl_usd:arr.reduce((s,x)=>s+(x.tvl_usd??x.p.tvl_usd),0),rule,color}),isBr=(e)=>e.reason==='Bridge'||e.reason.startsWith('Liquid');
  const ledger=[pRow('Ranked · watchlist',part.watchlist,'Floor >=$50M, clean, 40/40 covered','#10b981'),pRow('Ranked · off-list >=$50M',part.subProtocol,'Parent-linked off watchlist (x0.55)','#38bdf8'),pRow('Ranked · early <$50M',part.early,'Early targets below floor','#f59e0b'),pRow('Live · priced clean comps',part.mcapComps,'Clean MCap > 0 for Stage 1 fit','#818cf8'),pRow('Live · token no usable cap',part.cleanLive.filter((p)=>!(p.mcap_usd>0)),'Clean token recorded, no MCap','#64748b'),pRow('Excluded · bridge / LST',part.excluded.filter(isBr),'Pre-token infra excluded','#475569'),pRow('Excluded · CEX / ver / wrap',part.excluded.filter((e)=>!isBr(e)),'Custody, versioned, wrapped','#334155'),pRow('Live · excl infra/CEX/ver',part.exclLive,'Trading tokens outside clean comps','#1e293b')];
  return{board,radar:{as_of:snapshot.as_of,total_protocols:part.total,watchlist_size:part.watchlist.length,sub_protocol_size:part.subProtocol.length,early_size:part.early.length,board_size:board.length,excluded_size:part.excluded.length,live_comps_size:part.mcapComps.length,live_total_all:part.cleanLive.length+part.exclLive.length,seal:fnvHex(board.map((r)=>`${r.rank}:${r.slug}:${r.implied_value_usd}`).join('|')),ledger,scenario_default:DEFAULT_SCENARIO,model:{version:MODEL_VERSION,value_terms:valMod.termKeys,odds_terms:oddMod.termKeys,w1:valMod.w,inv1:valMod.inv,qs1:valMod.qs,cat_adj:valMod.catAdj,w2:oddMod.w,inv2:oddMod.inv,cat_rates:oddMod.catRates,global_rate:oddMod.globalRate,boot:{n_boot:boot.n_boot,base_se:boot.base_se,slope_se:boot.slope_se}},ablation:{value:abl.valueAblation,odds:abl.oddsAblation},interval_check:abl.intervalCheck,odds_check:abl.oddsCheck,cat_stats:catStats,rows:board.map(({farm_steps:_,mcap_usd:_m,gecko_id:_g,symbol:_s,token_status:_t,...r})=>r),live:liveRows,excluded:exclRows}};
}

function verifyBoardParity(radarData){
  const m=radarData.model,valMod={w:m.w1,inv:m.inv1,qs:m.qs1,catAdj:m.cat_adj,termKeys:m.value_terms},oddMod={w:m.w2,inv:m.inv2,catRates:m.cat_rates,globalRate:m.global_rate,termKeys:m.odds_terms};
  let mismatches=0,prevImp=Infinity,monoOk=true;
  radarData.rows.forEach((r,i)=>{
    const v=scoreValue(r,radarData.as_of,valMod),o=scoreOdds(r,radarData.as_of,oddMod),imp=max(1,round(v.p50*o.h2y*r.fam_factor)),pl=buildCostedFarmPlan(r,imp,o.h2y,radarData.as_of,radarData.scenario_default);
    if(imp!==r.implied_value_usd||o.h2y!==r.odds_2y||pl.net_per_hr!==r.farm_per_hr)mismatches++;
    if(r.rank!==i+1||r.implied_value_usd>prevImp)monoOk=false;prevImp=r.implied_value_usd;
  });
  const ledgerSum=radarData.ledger.reduce((s,b)=>s+b.count,0),seal=fnvHex(radarData.rows.map((r)=>`${r.rank}:${r.slug}:${r.implied_value_usd}`).join('|'));
  return{total:radarData.rows.length,mismatches,monoOk,sealOk:seal===radarData.seal,seal,ledgerSum,conserved758:ledgerSum===radarData.total_protocols};
}

return{MODEL_VERSION,DEFAULT_SCENARIO,partitionSnapshot758,ablateTwoHoldouts,fitValueModel,fitOddsModel,scoreValue,scoreOdds,bootstrapStability,buildCostedFarmPlan,buildRadar,verifyBoardParity};
});
